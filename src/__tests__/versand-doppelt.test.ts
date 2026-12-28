/**
 * Audit Fund 10 (0.6.5): Dieselbe Produktmail geht nie zweimal raus. Echte Warteschlange, echte Sitzung und echtes
 * worker-mailer gegen einen nachgebauten Mailserver, der an jeder Stelle hängen, abbrechen oder ablehnen kann.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSession, type Mailer } from "../engine/transport";
import { scheduleMail } from "../queue/api";
import { kvApprovalKey } from "../queue/approval";
import { runQueue, type RunDeps } from "../queue/run";
import { isRetryable, storesOf, type QueueEntry } from "../queue/store";
import { productMailHash, type ProductMail } from "../templates/product";
import { registerTriggers } from "../templates/registry";
import { DEFAULT_TEMPLATE_SETTINGS } from "../templates/types";
import { BRAND } from "./fixtures";
import { fakeCtx, KEY, withProcessEnv } from "./helpers";
import { server, type Step } from "./smtp-server";

vi.mock("cloudflare:sockets", () => import("./smtp-server"));

const MAIL: ProductMail = { id: "pm_doppelt01", titel: "Tipps", ausloeser: "commerce.purchase", tage: 0, aktiv: true, du: { betreff: "Deine Tipps", vorschau: "", bloecke: [{ type: "text", content: [{ text: "Hallo" }] }] } };
const NOW = new Date("2026-12-17T10:00:00Z");
const CFG = { host: "smtp.example.org", port: 465, user: "u@example.org", pass: "geheim", from: "u@example.org", fromName: "", replyTo: "" };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

let restore: () => void;
beforeEach(() => {
	server.reset();
	restore = withProcessEnv({ EMDASH_ENCRYPTION_KEY: KEY });
	registerTriggers([{ id: "commerce.purchase", plugin: "commerce", titel: "Nach dem Kauf", variablen: [{ name: "kunde.vorname", beschreibung: "Vorname", beispiel: "Kim" }] }]);
});
afterEach(() => restore());

/** Eine geplante Mail und drei Läufe wie im Betrieb: sofort, nach 16 Minuten, nach 3 Stunden */
async function threeRuns(connect?: () => Promise<Mailer>, betweenRuns = () => {}) {
	const f = fakeCtx({ role: 50 });
	const stores = storesOf(f.ctx.storage as unknown as Record<string, unknown>);
	await f.ctx.kv.set(kvApprovalKey(MAIL.id), { art: "info", hash: await productMailHash(MAIL), by: "admin@example.com", at: NOW.toISOString() });
	await scheduleMail({ productId: "p1", mail: MAIL, customerId: "c1", to: "kundin@example.org", vars: { kunde: { vorname: "Kim" } }, produkt: { titel: "Kurs A" }, sendAt: NOW }, { stores, kv: f.ctx.kv, log: f.ctx.log, now: NOW });
	const entries: QueueEntry[] = [];
	const results = [];
	for (const minutes of [0, 16, 180]) {
		const deps: RunDeps = {
			stores, kv: f.ctx.kv, log: f.ctx.log, content: null, secret: KEY,
			brand: async () => BRAND,
			settings: async () => ({ ...DEFAULT_TEMPLATE_SETTINGS }),
			sender: async () => {
				const session = createSession(CFG, { deadlineMs: 60, connect });
				return (m) => session.send(m);
			},
			now: () => new Date(NOW.getTime() + minutes * 60_000),
		};
		results.push(await runQueue(deps));
		await wait(150); // was nach der Zeitgrenze noch weiterläuft
		entries.push(structuredClone((await stores.queue.get(`p1:${MAIL.id}:c1`))!));
		betweenRuns();
	}
	return { entries, results, log: JSON.stringify(f.lines) };
}

describe("nach der Übergabe nie automatisch wiederholen", () => {
	const late = async () => (await wait(110), "250 angenommen");
	it.each<[string, (typeof server.replies)["Inhalt"]]>([
		["Bestätigung kommt zu spät", late],
		["Bestätigung kommt nie", "hängt"],
		["Verbindung bricht vor der Bestätigung ab", "zu"],
		["unverständliche Antwort", "??"],
	])("%s: eine Mail, Status „Prüfen“", async (_, reply) => {
		server.replies.Inhalt = reply;
		const { entries, results } = await threeRuns();
		expect(server.mails).toHaveLength(1);
		expect(results[0]).toMatchObject({ pruefen: 1, wiederholung: 0, fehlgeschlagen: 0, uebersprungen: 0 });
		expect(entries[0]).toMatchObject({ status: "pruefen", attempts: 1, note: expect.stringContaining("prüfen, ob die Mail ankam"), purgeAt: expect.any(String) });
		expect(entries[2]).toEqual(entries[0]);
		expect(isRetryable(entries[2]!)).toBe(false);
	});

	it("ausdrücklich abgelehnt: „fehlgeschlagen“ ohne Wiederholung; nach einer Korrektur am Absender von Hand möglich", async () => {
		server.replies.Inhalt = "554 5.2.252 SendAsDenied; not allowed to send as";
		const { entries } = await threeRuns();
		expect(server.mails).toHaveLength(1);
		expect(entries[2]).toMatchObject({ status: "fehlgeschlagen", error: "sender", attempts: 1 });
		expect(isRetryable(entries[2]!)).toBe(true);
	});

	it("H1 aus der Prüfung: Verbindung ohne Auskunft über die Übergabe gilt als unklar", async () => {
		const sent: string[] = [];
		const { entries } = await threeRuns(async () => ({ send: async (o) => (sent.push(...o.to), void (await wait(120))), close: async () => {} }));
		expect(sent).toEqual(["kundin@example.org"]);
		expect(entries[2]!.status).toBe("pruefen");
	});
});

describe("vorübergehend abgelehnt (4xx nach dem Inhalt): nicht angenommen, also wiederholen", () => {
	it.each(["451 4.3.0 Störung, später noch einmal", "452 4.3.1 Speicher voll", "421 4.3.2 Server wird neu gestartet", "450-4.7.1 zu viele Mails\r\n450 4.7.1 später"])("%s: zweimal, dann angenommen: genau eine Mail kommt an", async (reply) => {
		server.replies.Inhalt = reply;
		let runs = 0;
		const { entries, results } = await threeRuns(undefined, () => {
			if (++runs === 2) server.replies = {};
		});
		expect(entries.map((e) => [e.status, e.attempts])).toEqual([["geplant", 1], ["geplant", 2], ["versendet", 3]]);
		expect(results.map((r) => [r.wiederholung, r.versendet])).toEqual([[1, 0], [1, 0], [0, 1]]);
		expect(server.accepted).toBe(1);
		expect(server.mails).toHaveLength(3);
	});

	it("dauerhaft: nach drei Versuchen „fehlgeschlagen“ mit verständlichem Hinweis", async () => {
		server.replies.Inhalt = "451 4.3.0 Störung";
		const { entries, results } = await threeRuns();
		expect(entries.map((e) => [e.status, e.attempts])).toEqual([["geplant", 1], ["geplant", 2], ["fehlgeschlagen", 3]]);
		expect(entries[2]!.note).toBe("Der Mailserver nimmt die Mail gerade nicht an. Bitte später noch einmal versuchen.");
		expect(results[2]).toMatchObject({ fehlgeschlagen: 1, pruefen: 0 });
		expect(server.accepted).toBe(0);
	});

	it.each<[string, (typeof server.replies)["Inhalt"], string]>([
		["554 5.7.1 Inhalt abgelehnt", "554 5.7.1 Inhalt abgelehnt", "fehlgeschlagen"],
		["552 zu groß", "552 5.3.4 zu groß", "fehlgeschlagen"],
		["Zeitüberschreitung", "hängt", "pruefen"],
		["Absage kommt erst nach der Zeitgrenze", async () => (await wait(110), "451 4.3.0 Störung"), "pruefen"],
	])("Gegenprobe %s: ein Versuch", async (_, reply, status) => {
		server.replies.Inhalt = reply;
		const { entries } = await threeRuns();
		expect(server.mails).toHaveLength(1);
		expect(entries[2]).toMatchObject({ status, attempts: 1 });
	});
});

describe("sicher vor der Übergabe: wiederholen, und trotzdem nur eine Mail", () => {
	const slow = (reply: string) => async () => (await wait(110), reply);
	it.each<[string, Step, (typeof server.replies)["Inhalt"], string]>([
		["Server antwortet nicht", "verbinden", "hängt", "connection"],
		["Server antwortet erst nach der Zeitgrenze", "verbinden", slow("220 bereit"), "connection"],
		...["421 4.3.2 Server wird neu gestartet", "450 4.7.1 zu viele Verbindungen", "451 4.3.0 Störung"].flatMap((reply): [string, Step, string, string][] => [
			[`Begrüßung ${reply}`, "verbinden", reply, "connection"],
			[`EHLO ${reply}`, "EHLO", reply, "connection"],
			[`Anmeldung ${reply}`, "AUTH", reply, "auth"],
			[`Absender ${reply}`, "MAIL", reply, "sender"],
			[`Empfänger ${reply}`, "RCPT", reply, "recipient"],
			[`DATA ${reply}`, "DATA", reply, "message"],
		]),
		["Anmeldung abgelehnt", "AUTH", "535 5.7.8 falsch", "auth"],
		["Absender antwortet zu spät", "MAIL", slow("250 ok"), "connection"],
		["Empfänger vorübergehend abgelehnt", "RCPT", "451 4.7.1 später noch einmal", "recipient"],
		["Empfänger antwortet zu spät", "RCPT", slow("250 ok"), "connection"],
		["Abbruch vor dem Inhalt", "DATA", "zu", "connection"],
		["Freigabe zum Senden kommt zu spät", "DATA", slow("354 los"), "connection"],
	])("%s", async (_, step, reply, kind) => {
		server.replies[step] = reply;
		let sentBefore = -1;
		const { entries, results } = await threeRuns(undefined, () => {
			if (sentBefore < 0) sentBefore = server.mails.length;
			server.replies = {}; // ab dem zweiten Lauf ist der Server gesund
		});
		expect(sentBefore).toBe(0);
		expect(entries[0]).toMatchObject({ status: "geplant", attempts: 1, error: kind });
		expect(results[1]).toMatchObject({ versendet: 1 });
		expect(entries[2]).toMatchObject({ status: "versendet", attempts: 2 });
		expect(server.mails).toHaveLength(1);
	});

	it("dauerhaft keine Verbindung: nach drei Versuchen „fehlgeschlagen“", async () => {
		server.replies.verbinden = "zu";
		const { entries } = await threeRuns();
		expect(entries.map((e) => e.status)).toEqual(["geplant", "geplant", "fehlgeschlagen"]);
		expect(server.mails).toHaveLength(0);
	});

	it("unbekannter Fehler: nie automatisch wiederholen, auch vor der Übergabe", async () => {
		const { entries } = await threeRuns(async () => Promise.reject(new Error("etwas ganz anderes")));
		expect(entries[2]).toMatchObject({ status: "fehlgeschlagen", error: "unknown", attempts: 1 });
	});
});

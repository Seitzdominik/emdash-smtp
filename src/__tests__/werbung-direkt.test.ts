/** Reine Werbung direkt über sendTemplate und der Abmeldelink für andere Plugins (ab 0.8.0) */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const site = vi.hoisted(() => ({ url: "https://shop.example" as string | undefined }));
vi.mock("emdash", () => ({ getSiteSettings: async () => ({ title: "Muster-Shop", url: site.url }), getPluginSetting: async () => undefined }));

import { createHash } from "node:crypto";
import { createSession, type Mailer } from "../engine/transport";
import { adParts, unsubscribeToken, verifyUnsubscribeToken, type OptOutEntry } from "../queue/optout";
import { recordOptout } from "../queue/optout-list";
import { setForeignStores, type Collection, type QueueStores } from "../queue/store";
import { optoutHash, sendTemplate, unsubscribeLink, unsubscribeNotice, type AdTemplateSendInput, type TemplateSendInput } from "../server";
import { setForeignStats } from "../stats";
import { BRAND, ORDER, SETTINGS, VARS } from "./fixtures";
import { KEY, memoryCollection, withProcessEnv } from "./helpers";

const TO = "kim@example.org";
const ORIGIN = "https://shop.example";
const AD = { ...BRAND, origin: ORIGIN };
type Sent = { to: string[]; cc?: string[]; subject: string; text: string; html: string; headers?: Record<string, string> };

let optout: ReturnType<typeof memoryCollection<Record<string, unknown>>>;
let stats: ReturnType<typeof memoryCollection<Record<string, unknown>>>;
let sent: Sent[];
let log: unknown[];
let fail: Error | null;
let onSend: (() => Promise<void>) | null;
let restore: () => void;

const logger = { info: (...a: unknown[]) => void log.push(a), warn: (...a: unknown[]) => void log.push(a) };
const session = () =>
	createSession(
		{ host: "smtp.example", port: 465, user: "u", pass: "p", from: "a@shop.example", fromName: "", replyTo: "" },
		{
			log: logger,
			connect: async () =>
				({
					send: async (m: Sent) => {
						if (fail) throw fail;
						sent.push(m);
						await onSend?.();
					},
					close: async () => {},
				}) as unknown as Mailer,
		},
	);
const opts = (more: object = {}) => ({ session: session(), manifest: ORDER, brand: AD, settings: SETTINGS, log: logger, ...more });
const ad = (more: object = {}, o: object = {}) => sendTemplate(ORDER.id, { to: TO, vars: VARS, werbung: true, ...more } as AdTemplateSendInput, opts(o));
const counted = async () => (await stats.query({})).items.map((i) => ({ sent: i.data.sent, failed: i.data.failed }));

beforeEach(() => {
	restore = withProcessEnv({ EMDASH_ENCRYPTION_KEY: KEY });
	optout = memoryCollection<Record<string, unknown>>();
	stats = memoryCollection<Record<string, unknown>>();
	sent = [];
	log = [];
	fail = null;
	onSend = null;
	site.url = ORIGIN;
	setForeignStores({ optout: optout as unknown as Collection<OptOutEntry> } as QueueStores);
	setForeignStats(stats as never);
});
afterEach(() => {
	setForeignStores(null);
	setForeignStats(null);
	restore();
});

describe("sendTemplate mit werbung: true", () => {
	it("verschickt mit Abmeldelink in HTML, Text und Kopfzeilen, der Link gehört zur Adresse", async () => {
		const r = await ad();
		expect(r).toMatchObject({ status: "versendet", templateId: ORDER.id, templateVersion: "standard", usedFallback: false });
		expect(sent).toHaveLength(1);
		const m = sent[0]!;
		const url = (await unsubscribeLink(TO))!;
		expect(m.to).toEqual([TO]);
		expect(m.headers).toEqual({ "List-Unsubscribe": `<${url}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });
		const notice = unsubscribeNotice("du");
		expect(m.html).toContain(`href="${url}"`);
		expect(m.html).toContain(notice.text);
		expect(m.text).toContain(`${notice.text}\n${notice.linkText}: ${url}`);
		expect(await verifyUnsubscribeToken(new URL(url).searchParams.get("t"))).toBe(await optoutHash(TO));
		expect(await counted()).toEqual([{ sent: 1, failed: 0 }]);
	});

	it("contentSha256 passt zur verschickten Mail", async () => {
		const r = await ad();
		const { subject, text, html } = sent[0]!;
		expect(r).toMatchObject({ contentSha256: createHash("sha256").update(`${subject}\n\n${text}\n\n${html}`).digest("hex") });
	});

	it("Sie-Form: Hinweis in Sie-Form", async () => {
		await ad({}, { settings: { ...SETTINGS, anrede: "sie" } });
		expect(sent[0]!.text).toContain(unsubscribeNotice("sie").text);
		expect(sent[0]!.text).not.toContain(unsubscribeNotice("du").text);
	});

	it("Widerspruch: nichts gesendet, eigenes Ergebnis, nicht gezählt", async () => {
		const at = new Date("2026-12-30T10:00:00.000Z");
		await recordOptout(optout as unknown as Collection<OptOutEntry>, await optoutHash(TO), "seite", at);
		expect(await ad({ to: " Kim@Example.org " })).toEqual({ status: "widersprochen", templateId: ORDER.id, optout: { at: at.toISOString(), source: "seite" } });
		expect(sent).toEqual([]);
		expect(await counted()).toEqual([]);
	});

	it("Widerspruch während des Renderns zählt noch", async () => {
		const brand = { ...AD };
		const hash = await optoutHash(TO);
		// Das Layout liest die Farben; genau dann geht der Widerspruch ein
		Object.defineProperty(brand, "colors", { get: () => (optout.rows.set(hash, { at: "2026-12-30T10:00:00.000Z", source: "one-click" }), AD.colors) });
		expect(await ad({}, { brand })).toMatchObject({ status: "widersprochen" });
		expect(sent).toEqual([]);
	});

	describe("mehrere Mails gleichzeitig über eine Sitzung", () => {
		/**
		 * Die erste Mail läuft allein los. Erst während sie gesendet wird, kommen die anderen dazu. `change` läuft, sobald
		 * beide gerendert und geprüft sind und in der Sitzung warten. So steht fest, welche Mail die erste ist.
		 */
		const firstThenOthers = async (change: () => void) => {
			const s = session();
			let inQueue = 0;
			let allInQueue = () => {};
			const waiting = new Promise<void>((done) => (allInQueue = done));
			const counting: typeof s = {
				...s,
				send: (...args) => {
					const run = s.send(...args);
					if (++inQueue === 3) allInQueue();
					return run;
				},
			};
			const one = (to: string) => ad({ to }, { session: counting });
			let others: Promise<PromiseSettledResult<unknown>[]> | undefined;
			onSend = async () => {
				onSend = null;
				others = Promise.allSettled([one(TO), one("ali@example.org")]);
				await waiting;
				change();
			};
			const first = await Promise.allSettled([one("max@example.org")]);
			return [...first, ...(await others!)];
		};
		const to = () => sent.map((m) => m.to[0]);

		it("zählt ein Widerspruch, bis die Mail an der Reihe ist; die anderen gehen raus", async () => {
			const hash = await optoutHash(TO);
			const r = await firstThenOthers(() => void optout.rows.set(hash, { at: "2026-12-30T10:00:00.000Z", source: "seite" }));
			expect(r).toMatchObject(["versendet", "widersprochen", "versendet"].map((status) => ({ status: "fulfilled", value: { status } })));
			expect(r[1]).toMatchObject({ value: { optout: { at: "2026-12-30T10:00:00.000Z", source: "seite" } } });
			expect(to()).toEqual(["max@example.org", "ali@example.org"]);
			expect(r[2]).toMatchObject({ value: { reused: true } });
			expect(await counted()).toEqual([{ sent: 2, failed: 0 }]);
		});

		it("ist die Liste dann nicht mehr lesbar, geht keine weitere raus", async () => {
			const r = await firstThenOthers(() => setForeignStores({ optout: { get: async () => { throw new Error("D1 weg"); } } } as unknown as QueueStores));
			expect(to()).toEqual(["max@example.org"]);
			expect(r).toHaveLength(3);
			for (const x of r.slice(1)) expect(x).toMatchObject({ status: "rejected", reason: { name: "SmtpError", kind: "unknown", handover: "before" } });
		});
	});

	it("Liste nicht lesbar: nichts gesendet, sicher nicht angekommen", async () => {
		setForeignStores({ optout: { get: async () => { throw new Error("D1 weg"); } } } as unknown as QueueStores);
		await expect(ad()).rejects.toMatchObject({ name: "SmtpError", kind: "unknown", handover: "before" });
		expect(sent).toEqual([]);
		expect(await counted()).toEqual([{ sent: 0, failed: 1 }]);
	});

	it.each([null, "", "kein-url", "https://", "https://a b.example"])("Website-Adresse %j: nichts gesendet", async (origin) => {
		await expect(ad({}, { brand: { ...AD, origin } })).rejects.toMatchObject({ kind: "config", handover: "before" });
		expect(sent).toEqual([]);
	});

	it("ohne Schlüssel: nichts gesendet", async () => {
		const back = withProcessEnv({ EMDASH_ENCRYPTION_KEY: undefined });
		await expect(ad()).rejects.toMatchObject({ kind: "config", handover: "before" });
		back();
		expect(sent).toEqual([]);
	});

	it.each([
		["zwei Adressen", { to: [TO, "max@example.org"] }],
		["Liste mit einer Adresse", { to: [TO] }],
		["zwei Adressen in einem Text", { to: `${TO}, max@example.org` }],
		["keine Adresse", { to: "" }],
		["cc", { cc: "max@example.org" }],
		["cc als Liste", { cc: ["max@example.org"] }],
		["Fallback", { fallback: { subject: "S", text: "T" } }],
	])("falscher Aufruf (%s): Fehler, nichts gesendet", async (_name, more) => {
		await expect(ad(more)).rejects.toMatchObject({ kind: "template", handover: "before" });
		expect(sent).toEqual([]);
	});

	it("Vorlage passt nicht: Fehler statt Mail ohne Abmeldelink", async () => {
		await expect(ad({ vars: {} })).rejects.toMatchObject({ kind: "template", handover: "before" });
		expect(sent).toEqual([]);
	});

	it("lehnt der Mailserver ab, kommt der Fehler wie bisher", async () => {
		fail = new Error("Invalid RCPT TO: <kim@example.org> 550 unknown");
		await expect(ad()).rejects.toMatchObject({ kind: "recipient" });
		expect(await counted()).toEqual([{ sent: 0, failed: 1 }]);
	});

	it("weder Adresse noch Prüfwert, Token oder Werte im Log und im Zähler", async () => {
		await ad();
		await recordOptout(optout as unknown as Collection<OptOutEntry>, await optoutHash(TO), "seite");
		await ad();
		await ad({ cc: "max@example.org" }).catch(() => {});
		const all = JSON.stringify([log, (await stats.query({})).items]);
		expect(log.length).toBeGreaterThan(0);
		for (const s of ["@example.org", await optoutHash(TO), await unsubscribeToken(TO), "unsubscribe?t="]) expect(all).not.toContain(s);
	});
});

describe("ohne werbung ändert sich nichts", () => {
	const send = (more: Partial<TemplateSendInput> = {}) => sendTemplate(ORDER.id, { to: TO, vars: VARS, ...more }, opts());

	it.each([{}, { werbung: false as const }])("keine Kopfzeilen, kein Abmeldelink, Ergebnis ohne neue Felder (%j)", async (more) => {
		const r = await send(more);
		expect(Object.keys(r).sort()).toEqual(["anrede", "connectMs", "layoutVersion", "manifestVersion", "reused", "sendMs", "templateId", "templateVersion", "usedFallback"]);
		const m = sent[0]!;
		expect(m.headers).toBeUndefined();
		expect(m.html + m.text).not.toContain("unsubscribe");
		expect(m.html + m.text).not.toContain(unsubscribeNotice("du").linkText);
	});

	it("geht auch nach einem Widerspruch, an mehrere, in Kopie und mit Fallback raus; die Liste wird nicht gelesen", async () => {
		setForeignStores({ optout: { get: async () => { throw new Error("darf nicht gelesen werden"); } } } as unknown as QueueStores);
		await send({ to: [TO, "max@example.org"], cc: "team@example.org" });
		expect(sent[0]).toMatchObject({ to: [TO, "max@example.org"], cc: ["team@example.org"] });
		expect(await send({ vars: {}, fallback: { subject: "S", text: "T" } })).toMatchObject({ usedFallback: true, templateVersion: "fallback" });
	});
});

describe("unsubscribeLink und unsubscribeNotice", () => {
	it("gibt den Link zur Adresse zurück, Schreibweise egal, ohne die Adresse im Link", async () => {
		const link = (await unsubscribeLink(TO))!;
		expect(link).toBe(`${ORIGIN}/_emdash/api/plugins/smtp-mailer/unsubscribe?t=${encodeURIComponent(await unsubscribeToken(TO))}`);
		expect(await unsubscribeLink(" KIM@example.org ")).toBe(link);
		expect(await unsubscribeLink("max@example.org")).not.toBe(link);
		expect(link).not.toContain("example.org");
		expect(await unsubscribeLink(TO, { origin: "https://andere.example/pfad" })).toMatch(/^https:\/\/andere\.example\/_emdash\//);
	});

	it("null ohne gültige Adresse, Website-Adresse oder Schlüssel", async () => {
		for (const a of ["", "kim", `${TO}, max@example.org`, undefined as never]) expect(await unsubscribeLink(a)).toBeNull();
		for (const url of [undefined, "", "kein-url", "javascript:alert(1)"]) {
			site.url = url;
			expect(await unsubscribeLink(TO)).toBeNull();
		}
		site.url = ORIGIN;
		const back = withProcessEnv({ EMDASH_ENCRYPTION_KEY: undefined });
		expect(await unsubscribeLink(TO)).toBeNull();
		back();
	});

	it("Warteschlange und direkter Versand nutzen denselben Hinweis", () => {
		for (const anrede of ["du", "sie"] as const) expect(adParts(ORIGIN, "x", anrede).unsubscribe).toMatchObject(unsubscribeNotice(anrede));
		expect(unsubscribeNotice("sie").text).toContain("Sie können");
	});
});

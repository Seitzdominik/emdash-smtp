/** Produktmails, Warteschlange, Freigabe und Werbung (0.3.0). */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { classifySmtpError } from "../engine/errors";
import type { MailMessage } from "../engine/transport";
import { createPlugin } from "../plugin";
import { cancelMails, scheduleMail, scheduleProductMails, stopAdMails, type ScheduleMailInput } from "../queue/api";
import { liftOptout, recordOptout } from "../queue/optout-list";
import { kvApprovalKey } from "../queue/approval";
import { addressHash, unsubscribeToken, validUnsubscribePage, verifyUnsubscribeToken } from "../queue/optout";
import { purgeUnsubscribeRate } from "../queue/routes";
import { runQueue, type RunDeps } from "../queue/run";
import { storesOf, type QueueEntry } from "../queue/store";
import { productMailHash, productMailManifest, validateProductEmails, type ProductMail } from "../templates/product";
import { registerTriggers } from "../templates/registry";
import { DEFAULT_TEMPLATE_SETTINGS, type MailTrigger } from "../templates/types";
import { BRAND } from "./fixtures";
import { fakeCtx, KEY, withProcessEnv } from "./helpers";

const TRIGGER: MailTrigger = {
	id: "commerce.purchase",
	plugin: "commerce",
	titel: "Nach dem Kauf",
	variablen: [
		{ name: "kunde.vorname", beschreibung: "Vorname", beispiel: "Kim", optional: true },
		{ name: "bestellung.nummer", beschreibung: "Bestellnummer", beispiel: "2026-00042" },
	],
};

const MAIL: ProductMail = {
	id: "pm_abc12345",
	titel: "Tipps nach 3 Tagen",
	ausloeser: "commerce.purchase",
	tage: 3,
	aktiv: true,
	du: { betreff: "Tipps zu {produkt.titel}", vorschau: "", bloecke: [{ type: "text", content: [{ text: "Hallo {kunde.vorname}, viel Freude mit {produkt.titel}!" }] }] },
};

const TO = "kundin@example.org";
/** Fehler, bei dem die Mail sicher noch nicht übergeben war (so meldet es die Sitzung) */
const beforeHandover = () => Object.assign(classifySmtpError(new Error("connection reset")), { handover: "before" as const });
const NOW = new Date("2026-12-17T10:00:00Z");
const SECRET = KEY;

function setup() {
	const f = fakeCtx();
	const stores = storesOf(f.ctx.storage as unknown as Record<string, unknown>);
	const approve = async (art: "info" | "werbung", mail = MAIL) => f.ctx.kv.set(kvApprovalKey(mail.id), { art, hash: await productMailHash(mail), by: "admin@example.com", at: NOW.toISOString() });
	const input = (over: Partial<ScheduleMailInput> = {}): ScheduleMailInput => ({
		productId: "p1",
		mail: MAIL,
		customerId: "c1",
		to: TO,
		vars: { kunde: { vorname: "Kim" }, bestellung: { nummer: "2026-00042" } },
		produkt: { titel: "Kurs A" },
		sendAt: NOW,
		cancelGroups: ["order:o1"],
		...over,
	});
	const sent: MailMessage[] = [];
	let fail = 0;
	let clock = NOW;
	const deps = (over: Partial<RunDeps> = {}): RunDeps => ({
		stores,
		kv: f.ctx.kv,
		log: f.ctx.log,
		content: null,
		brand: async () => BRAND,
		settings: async () => ({ ...DEFAULT_TEMPLATE_SETTINGS }),
		sender: async () => async (m) => {
			if (fail > 0) {
				fail--;
				throw beforeHandover();
			}
			sent.push(m);
		},
		now: () => clock,
		secret: SECRET,
		...over,
	});
	return {
		...f,
		stores,
		approve,
		input,
		sent,
		deps,
		failNext: (n: number) => (fail = n),
		at: (d: Date) => (clock = d),
		opts: { stores, kv: f.ctx.kv, log: f.ctx.log, now: NOW },
	};
}

describe("Produktmails im Feld", () => {
	beforeEach(() => registerTriggers([TRIGGER]));
	afterEach(() => registerTriggers([]));

	it("gültige Mail, unbekannter Auslöser, unbekannter Platzhalter, doppelte ID", () => {
		expect(validateProductEmails({ v: 1, mails: [MAIL] }, null)).toEqual([]);
		expect(validateProductEmails({ v: 1, mails: [{ ...MAIL, ausloeser: "kurse.start" }] }, null)[0]!.at).toBe("mails[0].ausloeser");
		const bad = { ...MAIL, du: { ...MAIL.du!, betreff: "{abo.nummer}" } };
		expect(validateProductEmails({ v: 1, mails: [bad] }, null)[0]!.at).toBe("mails[0].du.betreff");
		expect(validateProductEmails({ v: 1, mails: [MAIL, MAIL] }, null).some((i) => i.message === "ID doppelt.")).toBe(true);
	});

	it("Auslöser dürfen produkt.*, seite.*, undt.* nicht selbst anmelden", () => {
		const rejected = registerTriggers([{ ...TRIGGER, variablen: [{ name: "produkt.titel", beschreibung: "x" }] }]);
		expect(rejected[0]!.issues[0]!.at).toBe("variablen.produkt.titel");
	});
});

describe("Einplanen", () => {
	beforeEach(() => registerTriggers([TRIGGER]));

	it("ohne Freigabe nicht eingeplant, mit Freigabe genau einmal", async () => {
		const s = setup();
		expect((await scheduleMail(s.input(), s.opts)).status).toBe("ohne_freigabe");
		expect(s.queue.rows.size).toBe(0);
		await s.approve("info");
		expect(await scheduleMail(s.input(), s.opts)).toMatchObject({ status: "geplant", key: "p1:pm_abc12345:c1" });
		expect((await scheduleMail(s.input(), s.opts)).status).toBe("vorhanden");
		expect(s.queue.rows.size).toBe(1);
		expect(s.queueGroups.rows.size).toBe(1);
	});

	it("Adresse: Apostroph geht, was der Versand ablehnt, wird nicht eingeplant", async () => {
		const s = setup();
		await s.approve("info");
		expect((await scheduleMail(s.input({ to: "o'neil@example.org" }), s.opts)).status).toBe("geplant");
		expect(await scheduleMail(s.input({ to: "a,b@example.org", customerId: "c2" }), s.opts)).toMatchObject({ status: "ungueltig", reason: "Adresse ungültig" });
	});

	it("Info-Freigabe gilt nur für den freigegebenen Text; Werbung bleibt bei Änderungen gültig", async () => {
		const s = setup();
		await s.approve("info");
		const changed = { ...MAIL, du: { ...MAIL.du!, betreff: "Jetzt 20 % Rabatt auf {produkt.titel}" } };
		expect((await scheduleMail(s.input({ mail: changed }), s.opts)).status).toBe("ohne_freigabe");
		await s.approve("werbung");
		expect((await scheduleMail(s.input({ mail: changed, werbungErlaubt: true }), s.opts)).status).toBe("geplant");
	});

	it("scheduleProductMails: Verzögerung je Mail, nur passender Auslöser und aktive Mails", async () => {
		const s = setup();
		await s.approve("info");
		const other = { ...MAIL, id: "pm_other999", ausloeser: "commerce.purchase", aktiv: false };
		const res = await scheduleProductMails({ trigger: "commerce.purchase", products: [{ productId: "p1", emails: { v: 1, mails: [MAIL, other] }, produkt: { titel: "Kurs A" } }], customerId: "c1", to: TO, vars: { bestellung: { nummer: "1" } }, at: NOW }, s.opts);
		expect(res).toEqual([{ status: "geplant", key: "p1:pm_abc12345:c1", sendAt: "2026-12-20T10:00:00.000Z" }]);
	});

	it("ungültige Adresse oder fehlende Variablen: nicht eingeplant, Log ohne Adresse", async () => {
		const s = setup();
		await s.approve("info");
		expect((await scheduleMail(s.input({ to: "kein-mail" }), s.opts)).status).toBe("ungueltig");
		expect((await scheduleMail(s.input({ vars: {} }), s.opts)).status).toBe("ungueltig");
		expect(JSON.stringify(s.lines)).not.toContain(TO);
	});

	it("cancelMails bricht nur geplante Einträge der Gruppe ab", async () => {
		const s = setup();
		await s.approve("info");
		await scheduleMail(s.input(), s.opts);
		await scheduleMail(s.input({ customerId: "c2", cancelGroups: ["order:o2"] }), s.opts);
		expect(await cancelMails({ group: "order:o1" }, s.opts)).toBe(1);
		expect((s.queue.rows.get("p1:pm_abc12345:c1") as unknown as QueueEntry).status).toBe("abgebrochen");
		expect((s.queue.rows.get("p1:pm_abc12345:c2") as unknown as QueueEntry).status).toBe("geplant");
		expect(await cancelMails({ group: "order:o1" }, s.opts)).toBe(0);
	});
});

describe("Versandlauf", () => {
	let restore: () => void;
	beforeEach(() => {
		registerTriggers([TRIGGER]);
		restore = withProcessEnv({ EMDASH_ENCRYPTION_KEY: KEY });
	});
	afterEach(() => restore());

	it("sendet fällige Mails, später fällige bleiben; Status, Version und keine Adresse im Log", async () => {
		const s = setup();
		await s.approve("info");
		await scheduleMail(s.input(), s.opts);
		await scheduleMail(s.input({ customerId: "c2", sendAt: new Date(NOW.getTime() + 86_400_000) }), s.opts);
		const r = await runQueue(s.deps());
		expect(r.versendet).toBe(1);
		expect(s.sent[0]!.subject).toBe("Tipps zu Kurs A");
		expect(s.sent[0]!.headers).toBeUndefined();
		const e = s.queue.rows.get("p1:pm_abc12345:c1") as unknown as QueueEntry;
		expect(e.status).toBe("versendet");
		expect(e.templateVersion).toMatch(/^produkt:[0-9a-f]{10}$/);
		expect((s.queue.rows.get("p1:pm_abc12345:c2") as unknown as QueueEntry).status).toBe("geplant");
		expect(JSON.stringify(s.lines)).not.toContain(TO);
		// zweiter Lauf sendet nichts doppelt
		expect((await runQueue(s.deps())).versendet).toBe(0);
		expect(s.sent).toHaveLength(1);
	});

	it("Werbung: Abmeldelink in Fußzeile und Text, List-Unsubscribe-Kopfzeilen; Widerspruch verhindert Versand", async () => {
		const s = setup();
		await s.approve("werbung");
		await scheduleMail(s.input({ werbungErlaubt: true }), s.opts);
		await scheduleMail(s.input({ customerId: "c2", to: "nein@example.org", werbungErlaubt: true }), s.opts);
		await s.stores.optout.put(await addressHash("NEIN@example.org"), { at: NOW.toISOString(), source: "link" });
		await runQueue(s.deps());
		expect(s.sent).toHaveLength(1);
		const m = s.sent[0]!;
		expect(m.headers!["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
		expect(m.headers!["List-Unsubscribe"]).toMatch(/^<https:\/\/shop\.example\/_emdash\/api\/plugins\/smtp-mailer\/unsubscribe\?t=[0-9a-f]{64}\./);
		expect(m.html).toContain("Übermittlungskosten nach den Basistarifen");
		expect(m.text).toContain("Keine Werbung mehr erhalten: https://");
		expect(m.headers!["List-Unsubscribe"]).not.toContain("kundin");
		expect((s.queue.rows.get("p1:pm_abc12345:c2") as unknown as QueueEntry).status).toBe("widersprochen");
	});

	it("Info-Mail geht auch an Adressen mit Widerspruch", async () => {
		const s = setup();
		await s.approve("info");
		await s.stores.optout.put(await addressHash(TO), { at: NOW.toISOString(), source: "link" });
		await scheduleMail(s.input(), s.opts);
		await runQueue(s.deps());
		expect(s.sent).toHaveLength(1);
		expect(s.sent[0]!.html).not.toContain("Basistarifen");
	});

	it("drei Versuche mit wachsendem Abstand, dann fehlgeschlagen", async () => {
		const s = setup();
		await s.approve("info");
		await scheduleMail(s.input(), s.opts);
		s.failNext(3);
		expect((await runQueue(s.deps())).wiederholung).toBe(1);
		const e1 = s.queue.rows.get("p1:pm_abc12345:c1") as unknown as QueueEntry;
		expect(e1).toMatchObject({ status: "geplant", attempts: 1, sendAt: "2026-12-17T10:15:00.000Z" });
		s.at(new Date("2026-12-17T10:15:00Z"));
		await runQueue(s.deps());
		expect((s.queue.rows.get("p1:pm_abc12345:c1") as unknown as QueueEntry).sendAt).toBe("2026-12-17T12:15:00.000Z");
		s.at(new Date("2026-12-17T12:15:00Z"));
		expect((await runQueue(s.deps())).fehlgeschlagen).toBe(1);
		expect((s.queue.rows.get("p1:pm_abc12345:c1") as unknown as QueueEntry)).toMatchObject({ status: "fehlgeschlagen", attempts: 3 });
	});

	it("hängender Eintrag wird zur Prüfung markiert, nicht erneut gesendet", async () => {
		const s = setup();
		await s.approve("info");
		await scheduleMail(s.input(), s.opts);
		await s.queue.updateIf("p1:pm_abc12345:c1", { where: {}, set: { status: "sendet", claimedAt: "2026-12-17T09:00:00.000Z" } });
		const r = await runQueue(s.deps());
		expect(r.pruefen).toBe(1);
		expect(s.sent).toHaveLength(0);
	});

	it("aktuelle Texte vom Produkt; entfernte oder ausgeschaltete Mail wird abgebrochen", async () => {
		const s = setup();
		const fresh = { ...MAIL, du: { ...MAIL.du!, betreff: "Neu: {produkt.titel}" } };
		await s.approve("werbung", fresh);
		await scheduleMail(s.input({ collection: "produkte", werbungErlaubt: true }), s.opts);
		await scheduleMail(s.input({ collection: "produkte", productId: "p2", werbungErlaubt: true }), s.opts);
		const products: Record<string, unknown> = { p1: { data: { emails: { v: 1, mails: [fresh] } } }, p2: { data: { emails: { v: 1, mails: [] } } } };
		await runQueue(s.deps({ content: { get: async (_c, id) => (products[id] as never) ?? null } }));
		expect(s.sent.map((m) => m.subject)).toEqual(["Neu: Kurs A"]);
		expect((s.queue.rows.get("p2:pm_abc12345:c1") as unknown as QueueEntry)).toMatchObject({ status: "abgebrochen", note: "Mail am Produkt entfernt" });
	});

	it("ohne SMTP-Zugang bleibt alles geplant", async () => {
		const s = setup();
		await s.approve("info");
		await scheduleMail(s.input(), s.opts);
		expect((await runQueue(s.deps({ sender: async () => null }))).ohneZugang).toBe(true);
		expect((s.queue.rows.get("p1:pm_abc12345:c1") as unknown as QueueEntry).status).toBe("geplant");
	});

	it("Adresse und Variablen werden 90 Tage nach dem Endstatus gelöscht", async () => {
		const s = setup();
		await s.approve("info");
		await scheduleMail(s.input(), s.opts);
		await runQueue(s.deps());
		s.at(new Date("2027-03-17T10:00:00Z"));
		expect((await runQueue(s.deps())).geloeschteAdressen).toBe(1);
		const e = s.queue.rows.get("p1:pm_abc12345:c1") as unknown as QueueEntry;
		expect(e).toMatchObject({ to: null, vars: {}, status: "versendet" });
		expect(e.templateVersion).toBeTruthy();
	});
});

describe("Werbeerlaubnis je Vorgang (0.3.1)", () => {
	let restore: () => void;
	beforeEach(() => {
		registerTriggers([TRIGGER]);
		restore = withProcessEnv({ EMDASH_ENCRYPTION_KEY: KEY });
	});
	afterEach(() => restore());

	it("Info geht ohne Werbeerlaubnis raus", async () => {
		const s = setup();
		await s.approve("info");
		expect((await scheduleMail(s.input(), s.opts)).status).toBe("geplant");
		await runQueue(s.deps());
		expect(s.sent).toHaveLength(1);
		expect(s.sent[0]!.headers).toBeUndefined();
	});

	it("Werbung wird ohne Erlaubnis nicht eingeplant (Standard false), Log ohne Adresse", async () => {
		const s = setup();
		await s.approve("werbung");
		expect(await scheduleMail(s.input(), s.opts)).toMatchObject({ status: "ohne_werbeerlaubnis" });
		expect(await scheduleMail(s.input({ werbungErlaubt: false }), s.opts)).toMatchObject({ status: "ohne_werbeerlaubnis" });
		const res = await scheduleProductMails({ trigger: "commerce.purchase", products: [{ productId: "p1", emails: { v: 1, mails: [MAIL] }, produkt: { titel: "Kurs A" } }], customerId: "c1", to: TO, vars: { bestellung: { nummer: "1" } }, at: NOW }, s.opts);
		expect(res[0]!.status).toBe("ohne_werbeerlaubnis");
		expect(s.queue.rows.size).toBe(0);
		expect(JSON.stringify(s.lines)).not.toContain(TO);
	});

	it("als Info eingeplant, danach als Werbung freigegeben: ohne Erlaubnis nicht gesendet", async () => {
		const s = setup();
		await s.approve("info");
		await scheduleMail(s.input(), s.opts);
		await s.approve("werbung");
		await runQueue(s.deps());
		expect(s.sent).toHaveLength(0);
		expect(s.queue.rows.get("p1:pm_abc12345:c1") as unknown as QueueEntry).toMatchObject({ status: "ohne_werbeerlaubnis", note: "Keine Werbeerlaubnis für diesen Vorgang" });
	});

	it("Art beim Versand wird gespeichert (Info eingeplant, als Werbung verschickt)", async () => {
		const s = setup();
		await s.approve("info");
		await scheduleMail(s.input({ werbungErlaubt: true }), s.opts);
		expect((s.queue.rows.get("p1:pm_abc12345:c1") as unknown as QueueEntry).art).toBe("info");
		await s.approve("werbung");
		await runQueue(s.deps());
		expect(s.sent[0]!.headers!["List-Unsubscribe"]).toBeTruthy();
		expect((s.queue.rows.get("p1:pm_abc12345:c1") as unknown as QueueEntry)).toMatchObject({ status: "versendet", art: "werbung" });
	});

	it("ältere Einträge ohne Feld gelten als ohne Erlaubnis", async () => {
		const s = setup();
		await s.approve("werbung");
		await scheduleMail(s.input({ werbungErlaubt: true }), s.opts);
		const e = s.queue.rows.get("p1:pm_abc12345:c1") as Record<string, unknown>;
		delete e.werbungErlaubt;
		await runQueue(s.deps());
		expect(s.sent).toHaveLength(0);
		expect((s.queue.rows.get("p1:pm_abc12345:c1") as unknown as QueueEntry).status).toBe("ohne_werbeerlaubnis");
	});

	it("mit Erlaubnis: Werbung mit Abmeldelink", async () => {
		const s = setup();
		await s.approve("werbung");
		const res = await scheduleProductMails({ trigger: "commerce.purchase", products: [{ productId: "p1", emails: { v: 1, mails: [MAIL] }, produkt: { titel: "Kurs A" } }], customerId: "c1", to: TO, vars: { bestellung: { nummer: "1" } }, at: NOW, werbungErlaubt: true }, s.opts);
		expect(res[0]!.status).toBe("geplant");
		s.at(new Date(NOW.getTime() + 3 * 86_400_000));
		await runQueue(s.deps());
		expect(s.sent).toHaveLength(1);
		expect(s.sent[0]!.headers!["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
		expect(s.sent[0]!.text).toContain("Keine Werbung mehr erhalten");
	});
});

describe("Abmeldung", () => {
	let restore: () => void;
	beforeEach(() => (restore = withProcessEnv({ EMDASH_ENCRYPTION_KEY: KEY })));
	afterEach(() => restore());
	const plugin = createPlugin() as unknown as { routes: Record<string, { handler: (c: never) => Promise<{ status: number; body: { value: string } }> }> };

	it("Token: nur Hash, Signatur wird geprüft", async () => {
		const t = await unsubscribeToken(TO);
		expect(t).not.toContain("kundin");
		expect(await verifyUnsubscribeToken(t)).toBe(await addressHash(TO));
		expect(await verifyUnsubscribeToken(t.slice(0, -2) + "xx")).toBeNull();
		expect(await verifyUnsubscribeToken(`${"0".repeat(64)}.${t.split(".")[1]}`)).toBeNull();
	});

	it("Link trägt ein, Antwort ohne Daten; ungültiger Link 400; Grenze 429", async () => {
		const { ctx, optout, kv } = fakeCtx({ role: 0 });
		const call = async (url: string, method = "GET") => {
			Object.assign(ctx, { request: { url, method }, requestMeta: { ip: "203.0.113.9" }, input: "" });
			return plugin.routes.unsubscribe!.handler(ctx as never);
		};
		const t = await unsubscribeToken(TO);
		const ok = await call(`https://www.example.com/_emdash/api/plugins/smtp-mailer/unsubscribe?t=${t}`, "POST");
		expect(ok.status).toBe(200);
		expect(ok.body.value).toContain("Abgemeldet");
		// neutral, passt auch auf Websites ohne Shop
		expect(ok.body.value).toContain("Mails ohne Werbung kommen weiterhin");
		// verspricht nichts für einen Newsletter über einen anderen Dienst
		expect(ok.body.value).toMatch(/Über .+ geht an diese Adresse keine Werbung mehr/);
		expect(ok.body.value).toContain("Ein Newsletter lässt sich getrennt");
		expect(ok.body.value).not.toContain("kundin");
		expect(optout.rows.has(await addressHash(TO))).toBe(true);
		// S-4 (0.5.6): ungültige Links schreiben nichts, auch keinen Zähler
		const keys = () => [...kv.keys()].filter((k) => k.startsWith("ratelimit:unsubscribe:"));
		expect(keys()).toHaveLength(1);
		const before = JSON.stringify(kv.get(keys()[0]!));
		for (let i = 0; i < 40; i++) expect((await call("https://www.example.com/x?t=kaputt")).status).toBe(400);
		expect(JSON.stringify(kv.get(keys()[0]!))).toBe(before);
		// gültige Aufrufe zählen weiter bis zur Grenze
		for (let i = 0; i < 29; i++) await call(`https://www.example.com/x?t=${t}`, "POST");
		expect((await call(`https://www.example.com/x?t=${t}`)).status).toBe(429);
	});

	it("Cron räumt abgelaufene Abmelde-Zähler auf", async () => {
		const { ctx, kv } = fakeCtx({ role: 0 });
		const now = Date.parse("2026-12-20T12:00:00Z");
		kv.set("ratelimit:unsubscribe:alt", { value: { start: now - 11 * 60_000, n: 3 }, revision: "1" });
		kv.set("ratelimit:unsubscribe:neu", { value: { start: now - 60_000, n: 3 }, revision: "1" });
		kv.set("ratelimit:test", { value: { start: 0 }, revision: "1" });
		expect(await purgeUnsubscribeRate(ctx.kv as never, now)).toBe(1);
		expect([...kv.keys()].sort()).toEqual(["ratelimit:test", "ratelimit:unsubscribe:neu"]);
	});
});

describe("Abmeldeseite (0.3.2)", () => {
	let restore: () => void;
	beforeEach(() => (restore = withProcessEnv({ EMDASH_ENCRYPTION_KEY: KEY })));
	afterEach(() => restore());
	type Res = { status: number; headers: [string, string][]; body: { value: string } | null };
	const withPage = createPlugin({ unsubscribePage: "/abmelden" }) as unknown as { routes: Record<string, { handler: (c: never) => Promise<Res> }> };
	const base = "https://www.example.com/_emdash/api/plugins/smtp-mailer/unsubscribe";
	const header = (r: Res, name: string) => r.headers.find(([k]) => k === name)?.[1];
	const setupCall = (ip: string) => {
		const f = fakeCtx({ role: 0 });
		const call = (url: string, method: string, body = "") => {
			Object.assign(f.ctx, { request: { url, method }, requestMeta: { ip }, input: body });
			return withPage.routes.unsubscribe!.handler(f.ctx as never);
		};
		return { ...f, call };
	};

	it("Pfad der Option: nur gleicher Origin, führendes /, kein //, keine Query", () => {
		expect(validUnsubscribePage("/abmelden")).toBe("/abmelden");
		expect(validUnsubscribePage("/de/newsletter/abmelden")).toBe("/de/newsletter/abmelden");
		for (const bad of ["abmelden", "//evil.example", "https://evil.example/x", "/abmelden?x=1", "/abmelden#a", "/a/../b", "/a\\b", "/a b", "/", 42, null]) expect(validUnsubscribePage(bad), String(bad)).toBeNull();
		expect(() => createPlugin({ unsubscribePage: "//evil.example" })).not.toThrow();
	});

	it("Scanner-GET meldet nicht ab, sondern leitet mit Token auf die Seite", async () => {
		const c = setupCall("198.51.100.1");
		const t = await unsubscribeToken(TO);
		const r = await c.call(`${base}?t=${t}`, "GET");
		expect(r.status).toBe(303);
		expect(header(r, "location")).toBe(`/abmelden?t=${t}`);
		expect(c.optout.rows.size).toBe(0);
	});

	it("POST vom Knopf meldet ab und leitet ohne Token zurück", async () => {
		const c = setupCall("198.51.100.2");
		const t = await unsubscribeToken(TO);
		const r = await c.call(`${base}?t=${t}`, "POST", "bestaetigt=1");
		expect(r.status).toBe(303);
		expect(header(r, "location")).toBe("/abmelden?status=abgemeldet");
		expect(c.optout.rows.get(await addressHash(TO))).toMatchObject({ source: "seite" });
	});

	it("Ein-Klick nach RFC 8058 unverändert: 200 Klartext, eingetragen", async () => {
		const c = setupCall("198.51.100.3");
		const t = await unsubscribeToken(TO);
		const r = await c.call(`${base}?t=${t}`, "POST", "List-Unsubscribe=One-Click");
		expect(r.status).toBe(200);
		expect(r.body!.value).toContain("Abgemeldet");
		expect(c.optout.rows.get(await addressHash(TO))).toMatchObject({ source: "one-click" });
	});

	it("manipulierter Token: 400 bei GET und POST, keine Weiterleitung, nichts eingetragen", async () => {
		const c = setupCall("198.51.100.4");
		const t = await unsubscribeToken(TO);
		const bad = t.slice(0, -2) + (t.endsWith("AA") ? "BB" : "AA");
		for (const m of ["GET", "POST"]) {
			const r = await c.call(`${base}?t=${bad}`, m, "bestaetigt=1");
			expect(r.status).toBe(400);
			expect(header(r, "location")).toBeUndefined();
		}
		expect(c.optout.rows.size).toBe(0);
	});
});

describe("0.3.3: Anrede, Erneut versuchen, Warnung", () => {
	let restore: () => void;
	beforeEach(() => {
		registerTriggers([TRIGGER]);
		restore = withProcessEnv({ EMDASH_ENCRYPTION_KEY: KEY });
	});
	afterEach(() => restore());
	const plugin = createPlugin() as unknown as { routes: Record<string, { handler: (c: never) => Promise<Record<string, unknown>> }> };
	const call = (route: string, ctx: ReturnType<typeof fakeCtx>["ctx"], input: unknown) => {
		ctx.input = input as never;
		return plugin.routes[route]!.handler(ctx as never);
	};

	it("Standardtext: Hallo mit Vorname, ohne Namen nur „Hallo,“; Sie-Form unverändert", async () => {
		const m = productMailManifest(TRIGGER);
		const std: ProductMail = { ...MAIL, du: m.standard.du, sie: m.standard.sie };
		const s = setup();
		await s.approve("info", std);
		await scheduleMail(s.input({ mail: std }), s.opts);
		await scheduleMail(s.input({ mail: std, customerId: "c2", vars: { bestellung: { nummer: "1" } } }), s.opts);
		await scheduleMail(s.input({ mail: std, customerId: "c3", anrede: "sie" }), s.opts);
		await runQueue(s.deps());
		const texts = s.sent.map((x) => x.text);
		expect(texts).toHaveLength(3);
		expect(texts.filter((t) => t.includes("Hallo Kim,"))).toHaveLength(1);
		expect(texts.filter((t) => /^Hallo,\n/.test(t))).toHaveLength(1);
		expect(texts.filter((t) => t.startsWith("Guten Tag,"))).toHaveLength(1);
		expect(texts.join()).not.toContain("{kunde.vorname}");
		// Auslöser ohne Vorname: einfacher Gruß
		const ohne = productMailManifest({ ...TRIGGER, variablen: [TRIGGER.variablen[1]!] });
		expect(ohne.standard.du.bloecke[0]).toEqual({ type: "text", content: [{ text: "Hallo," }] });
	});

	it("Fehler in der Einrichtung: lesbarer Hinweis, Erneut versuchen setzt auf geplant; Verbindungsfehler nicht", async () => {
		const f = fakeCtx({ role: 40 });
		const stores = storesOf(f.ctx.storage as unknown as Record<string, unknown>);
		await f.ctx.kv.set(kvApprovalKey(MAIL.id), { art: "werbung", hash: await productMailHash(MAIL), by: "a", at: NOW.toISOString() });
		const opts = { stores, kv: f.ctx.kv, log: f.ctx.log, now: NOW };
		await scheduleMail({ productId: "p1", mail: MAIL, customerId: "c1", to: TO, vars: { bestellung: { nummer: "1" } }, produkt: { titel: "Kurs A" }, sendAt: NOW, werbungErlaubt: true }, opts);
		// Werbung ohne Website-Adresse → vorlage:config
		await runQueue({ stores, kv: f.ctx.kv, log: f.ctx.log, content: null, brand: async () => ({ ...BRAND, origin: null }), settings: async () => ({ ...DEFAULT_TEMPLATE_SETTINGS }), sender: async () => async () => {}, now: () => NOW, secret: KEY });
		const list = (await call("mails/queue", f.ctx, {})) as { items: { key: string; error: string; note: string; retryable: boolean }[] };
		expect(list.items[0]).toMatchObject({ error: "vorlage:config", retryable: true });
		expect(list.items[0]!.note).toContain("braucht die Website eine Adresse");
		expect(await call("mails/queue-retry", f.ctx, { key: list.items[0]!.key })).toMatchObject({ ok: true });
		expect((stores.queue as unknown as { rows: Map<string, QueueEntry> }).rows.get(list.items[0]!.key)).toMatchObject({ status: "geplant", attempts: 0, error: null });
		expect(await call("mails/queue-retry", f.ctx, { key: list.items[0]!.key })).toMatchObject({ ok: false, error: "CONFLICT" });
		expect(f.logs.map((l) => l.action)).toContain("queue_retried");
		// Verbindungsfehler: kein Erneut versuchen (Mail könnte angekommen sein)
		await stores.queue.updateIf(list.items[0]!.key, { where: {}, set: { status: "fehlgeschlagen", error: "connection" } });
		expect(await call("mails/queue-retry", f.ctx, { key: list.items[0]!.key })).toMatchObject({ ok: false, error: "CONFLICT" });
	});

	it("Warnung auf der SMTP-Seite: Werbung freigegeben, aber keine Website-Adresse", async () => {
		const f = fakeCtx({ role: 50 });
		const state = async () => ((await call("admin/state", f.ctx, {})) as { werbung: { freigegeben: number; ohneUrl: boolean } }).werbung;
		expect(await state()).toEqual({ freigegeben: 0, ohneUrl: false });
		await f.ctx.kv.set(kvApprovalKey(MAIL.id), { art: "werbung", hash: "x", by: "a", at: NOW.toISOString() });
		expect(await state()).toEqual({ freigegeben: 1, ohneUrl: false });
		Object.assign(f.ctx, { site: { name: "Testseite", url: "", locale: "de" } });
		expect((await state()).ohneUrl).toBe(true);
	});
});

describe("Routen der Produktmails", () => {
	let restore: () => void;
	beforeEach(() => {
		registerTriggers([TRIGGER]);
		restore = withProcessEnv({ EMDASH_ENCRYPTION_KEY: KEY });
	});
	afterEach(() => restore());
	const plugin = createPlugin() as unknown as { routes: Record<string, { handler: (c: never) => Promise<Record<string, unknown>> }> };
	const call = (route: string, ctx: ReturnType<typeof fakeCtx>["ctx"], input: unknown) => {
		ctx.input = input as never;
		return plugin.routes[route]!.handler(ctx as never);
	};

	it("Freigabe nur für Admins; Stand für Redakteur:innen lesbar; Protokoll", async () => {
		const f = fakeCtx({ role: 40 });
		expect(await call("admin/productmail-approve", f.ctx, { mail: MAIL, art: "werbung" })).toMatchObject({ ok: false, error: "FORBIDDEN" });
		f.ctx.user.role = 50;
		expect(await call("admin/productmail-approve", f.ctx, { mail: MAIL, art: "werbung" })).toMatchObject({ ok: true, state: { state: "freigegeben", art: "werbung" } });
		f.ctx.user.role = 40;
		const st = (await call("mails/productmail-states", f.ctx, { mails: [MAIL] })) as { states: Record<string, unknown>; isAdmin: boolean; triggers: { id: string; variablen: { name: string }[] }[] };
		expect(st.isAdmin).toBe(false);
		expect(st.states[MAIL.id]).toMatchObject({ state: "freigegeben", art: "werbung" });
		expect(st.triggers[0]!.variablen.map((v) => v.name)).toContain("produkt.titel");
		expect(f.logs.map((l) => l.action)).toContain("mail_approved");
	});

	it("Vorschau als Werbung mit Abmeldehinweis; MCP-Vorschau ohne HTML", async () => {
		const f = fakeCtx({ role: 40 });
		const p = (await call("mails/productmail-preview", f.ctx, { mail: MAIL, alsWerbung: true })) as { ok: boolean; html: string; subject: string };
		expect(p.ok).toBe(true);
		expect(p.subject).toBe("Tipps zu Onlinekurs Grundlagen");
		expect(p.html).toContain("Keine Werbung mehr erhalten");
		const m = await call("mcp/productmail-preview", f.ctx, { mail: MAIL });
		expect(m).toMatchObject({ ok: true });
		expect(m).not.toHaveProperty("html");
	});

	it("Übersicht: Adressen nur für Admins, über MCP nur mit Schalter; Abbrechen protokolliert", async () => {
		const f = fakeCtx({ role: 50 });
		const stores = storesOf(f.ctx.storage as unknown as Record<string, unknown>);
		await f.ctx.kv.set(kvApprovalKey(MAIL.id), { art: "info", hash: await productMailHash(MAIL), by: "a", at: NOW.toISOString() });
		await scheduleMail({ productId: "p1", mail: MAIL, customerId: "c1", to: TO, vars: { bestellung: { nummer: "1" } }, produkt: { titel: "Kurs A" }, sendAt: NOW }, { stores, kv: f.ctx.kv, log: f.ctx.log, now: NOW });
		const admin = (await call("mails/queue", f.ctx, {})) as { items: { to?: string }[]; counts: Record<string, number> };
		expect(admin.items[0]!.to).toBe(TO);
		expect(admin.counts.geplant).toBe(1);
		expect(JSON.stringify(await call("mcp/scheduled", f.ctx, {}))).not.toContain(TO);
		f.ctx.user.role = 40;
		expect(JSON.stringify(await call("mails/queue", f.ctx, {}))).not.toContain(TO);
		expect(await call("mails/queue-cancel", f.ctx, { key: "p1:pm_abc12345:c1" })).toMatchObject({ ok: true });
		expect(await call("mails/queue-cancel", f.ctx, { key: "p1:pm_abc12345:c1" })).toMatchObject({ ok: false, error: "CONFLICT" });
		expect(f.logs.map((l) => l.action)).toContain("queue_cancelled");
	});

	it("Widerspruchsliste nur für Admins, speichert nur den Prüfwert", async () => {
		const f = fakeCtx({ role: 40 });
		expect(await call("admin/optout-change", f.ctx, { address: TO, action: "add" })).toMatchObject({ ok: false, error: "FORBIDDEN" });
		f.ctx.user.role = 50;
		expect(await call("admin/optout-change", f.ctx, { address: TO, action: "add" })).toMatchObject({ ok: true, listed: true, changed: true });
		expect(await call("admin/optout-change", f.ctx, { address: "Kundin@Example.org ", action: "check" })).toMatchObject({ listed: true });
		expect(JSON.stringify([...f.optout.rows])).not.toContain("kundin");
		expect(await call("admin/optout", f.ctx, {})).toMatchObject({ ok: true, count: 1 });
		expect(await call("admin/optout-change", f.ctx, { address: TO, action: "remove" })).toMatchObject({ listed: false, changed: true });
	});
});

describe("stopAdMails (0.5.13)", () => {
	const row = (s: ReturnType<typeof setup>, key = "p1:pm_abc12345:c1") => s.queue.rows.get(key) as unknown as QueueEntry;

	it("Werbung geht nicht mehr raus, Info-Mails schon; andere Adressen bleiben unberührt", async () => {
		const s = setup();
		const info: ProductMail = { ...MAIL, id: "pm_info1234", titel: "Zugang" };
		await s.approve("werbung");
		await s.approve("info", info);
		await scheduleMail(s.input({ werbungErlaubt: true, to: "Kundin@Example.org" }), s.opts);
		await scheduleMail(s.input({ werbungErlaubt: true, mail: info }), s.opts);
		await scheduleMail(s.input({ werbungErlaubt: true, customerId: "c2", to: "andere@example.org" }), s.opts);
		expect(await stopAdMails({ to: ` ${TO.toUpperCase()} ` }, s.opts)).toBe(2);
		expect(row(s)).toMatchObject({ status: "geplant", werbungErlaubt: false, werbungGestopptAt: NOW.toISOString() });
		expect(await stopAdMails({ to: TO }, s.opts)).toBe(0);
		await runQueue(s.deps());
		expect(s.sent.map((m) => m.to).sort()).toEqual(["andere@example.org", TO]);
		expect(row(s)).toMatchObject({ status: "ohne_werbeerlaubnis", note: expect.stringContaining("gestoppt") });
		expect(row(s, "p1:pm_info1234:c1").status).toBe("versendet");
	});

	it("nach dem Stoppen als Werbung freigegeben: geht nicht raus", async () => {
		const s = setup();
		await s.approve("info");
		await scheduleMail(s.input({ werbungErlaubt: true }), s.opts);
		await stopAdMails({ to: TO }, s.opts);
		await s.approve("werbung");
		await runQueue(s.deps());
		expect(s.sent).toHaveLength(0);
	});

	it("nur eine Gruppe, und dort nur diese Adresse", async () => {
		const s = setup();
		await s.approve("werbung");
		await scheduleMail(s.input({ werbungErlaubt: true }), s.opts);
		await scheduleMail(s.input({ werbungErlaubt: true, productId: "p2", cancelGroups: ["order:o2"] }), s.opts);
		await scheduleMail(s.input({ werbungErlaubt: true, customerId: "c2", to: "andere@example.org" }), s.opts);
		expect(await stopAdMails({ to: TO, group: "order:o1" }, s.opts)).toBe(1);
		expect(row(s).werbungErlaubt).toBe(false);
		expect(row(s, "p2:pm_abc12345:c1").werbungErlaubt).toBe(true);
		expect(row(s, "p1:pm_abc12345:c2").werbungErlaubt).toBe(true);
	});

	it.each(["Stopp", "Widerspruch"])("%s, während der Lauf die Mail schon übernommen hat: wird nicht gesendet", async (was) => {
		const s = setup();
		await s.approve("werbung");
		await scheduleMail(s.input({ werbungErlaubt: true, collection: "produkte" }), s.opts);
		const content = {
			get: async () => {
				expect(row(s).status).toBe("sendet");
				// Nach der ersten Prüfung des Widerspruchs, also erst kurz vor dem Senden
				const get = s.stores.optout.get.bind(s.stores.optout);
				s.stores.optout.get = async (id) => {
					const before = await get(id);
					s.stores.optout.get = get;
					if (was === "Stopp") expect(await stopAdMails({ to: TO }, s.opts)).toBe(1);
					else await recordOptout(s.stores.optout, id, "seite", NOW);
					return before;
				};
				return { data: { emails: { v: 1, mails: [MAIL] } } };
			},
		};
		await runQueue(s.deps({ content }));
		expect(s.sent).toHaveLength(0);
		expect(row(s).status).toBe(was === "Stopp" ? "ohne_werbeerlaubnis" : "widersprochen");
	});

	it("Stopp während eines gescheiterten Versands: die Wiederholung geht nicht raus", async () => {
		const s = setup();
		await s.approve("werbung");
		await scheduleMail(s.input({ werbungErlaubt: true }), s.opts);
		const sender = async () => async () => {
			await stopAdMails({ to: TO }, s.opts);
			throw beforeHandover();
		};
		expect((await runQueue(s.deps({ sender }))).wiederholung).toBe(1);
		expect(row(s)).toMatchObject({ status: "geplant", werbungErlaubt: false });
		s.at(new Date(NOW.getTime() + 3_600_000));
		await runQueue(s.deps());
		expect(s.sent).toHaveLength(0);
		expect(row(s).status).toBe("ohne_werbeerlaubnis");
	});

	it("fehlgeschlagene Einträge auch (Admins können sie erneut einplanen), abgeschlossene nicht", async () => {
		const s = setup();
		await s.approve("werbung");
		for (const [customerId, status] of [["c1", "fehlgeschlagen"], ["c2", "versendet"], ["c3", "abgebrochen"]] as const) {
			await scheduleMail(s.input({ werbungErlaubt: true, customerId }), s.opts);
			await s.stores.queue.updateIf(`p1:pm_abc12345:${customerId}`, { where: {}, set: { status } });
		}
		expect(await stopAdMails({ to: TO }, s.opts)).toBe(1);
		expect(row(s, "p1:pm_abc12345:c2").werbungErlaubt).toBe(true);
	});

	it("mehr als eine Seite", async () => {
		const s = setup();
		await s.approve("werbung");
		for (let i = 0; i < 230; i++) await scheduleMail(s.input({ werbungErlaubt: true, customerId: `c${i}`, ...(i % 2 ? { to: "andere@example.org" } : {}) }), s.opts);
		expect(await stopAdMails({ to: TO }, s.opts)).toBe(115);
	});

	it("fehlende Adresse oder leere Gruppe: Fehler; keine Adresse im Log", async () => {
		const s = setup();
		await s.approve("werbung");
		await scheduleMail(s.input({ werbungErlaubt: true }), s.opts);
		await expect(stopAdMails({ to: " " }, s.opts)).rejects.toThrow("Adresse");
		await expect(stopAdMails({ to: TO, group: "" }, s.opts)).rejects.toThrow("Gruppe");
		expect(row(s).werbungErlaubt).toBe(true);
		await stopAdMails({ to: TO, group: "order:o1" }, s.opts);
		expect(JSON.stringify(s.lines)).not.toContain("kundin");
	});

	it("aufgehobener Widerspruch: Werbung geht wieder raus", async () => {
		const s = setup();
		await s.approve("werbung");
		await recordOptout(s.stores.optout, await addressHash(TO), "seite", new Date("2026-12-10T10:00:00Z"));
		await scheduleMail(s.input({ werbungErlaubt: true }), s.opts);
		expect((await liftOptout({ address: TO, consentAt: "2026-12-16T10:00:00Z" }, s.opts)).lifted).toBe(true);
		await runQueue(s.deps());
		expect(s.sent).toHaveLength(1);
	});
});

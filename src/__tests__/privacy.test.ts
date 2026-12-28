/** Löschung und Auskunft für eine Person (0.6.2), auf EmDashs echtem Plugin-Speicher (SQLite im Speicher). */
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { PluginStorageRepository } from "emdash";
import { Kysely, sql, SqliteDialect } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { classifySmtpError } from "../engine/errors";
import type { MailMessage } from "../engine/transport";
import { PLUGIN_ID, STORAGE } from "../meta";
import { createPlugin } from "../plugin";
import { cancelMails, scheduleMail, type ScheduleMailInput } from "../queue/api";
import { kvApprovalKey } from "../queue/approval";
import { ERASED_NOTE, exportRecipient, forgetRecipient } from "../queue/privacy";
import { runQueue, type RunDeps } from "../queue/run";
import { storesOf, type QueueEntry, type QueueStatus } from "../queue/store";
import { productMailHash, type ProductMail } from "../templates/product";
import { registerTriggers } from "../templates/registry";
import { DEFAULT_TEMPLATE_SETTINGS } from "../templates/types";
import { BRAND } from "./fixtures";
import { fakeCtx, KEY, withProcessEnv } from "./helpers";

const MAIL: ProductMail = {
	id: "pm_abc12345",
	titel: "Tipps",
	ausloeser: "commerce.purchase",
	tage: 0,
	aktiv: true,
	du: { betreff: "{kunde.vorname}, deine Tipps", vorschau: "", bloecke: [{ type: "text", content: [{ text: "Hallo {kunde.vorname}" }] }] },
};
const TO = "kundin@example.org";
const NAME = "Wilhelmine";
const NOW = new Date("2026-12-17T10:00:00Z");
const LATER = new Date("2026-12-17T14:00:00Z");
const OTHER = { customerId: "c9", to: "andere@example.org", vars: { kunde: { vorname: "Kim" }, zugang: { url: "https://example.com/b" } } };

let restore: () => void;
let db: Kysely<never>;
beforeEach(() => {
	restore = withProcessEnv({ EMDASH_ENCRYPTION_KEY: KEY });
	registerTriggers([{ id: "commerce.purchase", plugin: "commerce", titel: "Nach dem Kauf", variablen: [{ name: "kunde.vorname", beschreibung: "Vorname", beispiel: "Kim" }, { name: "zugang.url", beschreibung: "Einmal-Link", beispiel: "https://example.com", optional: true, secret: true }] }]);
});
afterEach(async () => {
	await db.destroy();
	restore();
});

async function setup() {
	const raw = new DatabaseSync(":memory:");
	db = new Kysely<never>({
		dialect: new SqliteDialect({
			database: {
				close: () => raw.close(),
				prepare(text: string) {
					const st = raw.prepare(text);
					return {
						reader: st.columns().length > 0,
						all: (p: readonly unknown[]) => st.all(...(p as SQLInputValue[])),
						run: (p: readonly unknown[]) => st.run(...(p as SQLInputValue[])),
						iterate: (p: readonly unknown[]) => st.iterate(...(p as SQLInputValue[])),
					};
				},
			} as never,
		}),
	});
	await sql`CREATE TABLE _plugin_storage (plugin_id TEXT NOT NULL, collection TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, revision TEXT, created_at TEXT, updated_at TEXT, PRIMARY KEY (plugin_id, collection, id))`.execute(db);
	const f = fakeCtx({ role: 50 });
	const repo = (name: keyof typeof STORAGE) => new PluginStorageRepository(db as never, PLUGIN_ID, name, STORAGE[name].indexes as never);
	const storage = Object.fromEntries(Object.keys(STORAGE).map((n) => [n, repo(n as keyof typeof STORAGE)]));
	Object.assign(f.ctx, { storage });
	const stores = storesOf(storage);
	await f.ctx.kv.set(kvApprovalKey(MAIL.id), { art: "info", hash: await productMailHash(MAIL), by: "admin@example.com", at: NOW.toISOString() });
	const opts = { stores, kv: f.ctx.kv, log: f.ctx.log, now: NOW };
	const plan = (over: Partial<ScheduleMailInput> = {}) => scheduleMail({ productId: "p1", mail: MAIL, customerId: "c1", to: TO, vars: { kunde: { vorname: NAME }, zugang: { url: "https://example.com/geheim-1" } }, produkt: { titel: "Kurs A" }, sendAt: NOW, cancelGroups: ["order:o1"], ...over }, opts);
	const sent: MailMessage[] = [];
	let clock = NOW;
	const run = (send: (m: MailMessage) => Promise<unknown> = async (m) => sent.push(m), over: Partial<RunDeps> = {}) =>
		runQueue({ stores, kv: f.ctx.kv, log: f.ctx.log, content: null, brand: async () => BRAND, settings: async () => ({ ...DEFAULT_TEMPLATE_SETTINGS }), sender: async () => send, now: () => clock, secret: KEY, stats: f.ctx.storage.stats, ...over });
	/** Alles, was das Plugin gespeichert oder geloggt hat */
	const everything = async () => JSON.stringify([(await sql`SELECT * FROM _plugin_storage`.execute(db)).rows, [...f.kv], f.logs, f.lines]);
	const get = async (key: string) => (await stores.queue.get(key)) as QueueEntry;
	return { ...f, stores, opts, plan, sent, run, at: (d: Date) => (clock = d), everything, get };
}
const key = (product: string, customer = "c1") => `${product}:${MAIL.id}:${customer}`;
const clean = (text: string) => {
	for (const s of [TO, NAME, "geheim-1"]) expect(text.toLowerCase()).not.toContain(s.toLowerCase());
};

describe("forgetRecipient", () => {
	it("leert Adresse und Werte in jedem Status, andere Personen bleiben", async () => {
		const s = await setup();
		await s.plan({ productId: "p-versendet" });
		await s.run();
		expect(s.sent).toHaveLength(1);
		await s.plan({ productId: "p-gescheitert" });
		await s.run(async () => Promise.reject(Object.assign(classifySmtpError(new Error(`Invalid login for ${TO}`)), { handover: "before" })));
		for (const h of [1, 4]) {
			s.at(new Date(NOW.getTime() + h * 3_600_000));
			await s.run(async () => Promise.reject(Object.assign(classifySmtpError(new Error(`Invalid login for ${TO}`)), { handover: "before" })));
		}
		await s.plan({ productId: "p-abgebrochen", cancelGroups: ["order:o2"] });
		await cancelMails({ group: "order:o2", reason: `Wunsch von ${NAME}` }, s.opts);
		await s.plan({ productId: "p-geplant", to: ` ${TO.toUpperCase()} ` });
		const rest = ["widersprochen", "ohne_werbeerlaubnis", "ohne_freigabe", "pruefen", "sendet"] as QueueStatus[];
		for (const status of rest) {
			await s.plan({ productId: `p-${status}` });
			await s.stores.queue.updateIf(key(`p-${status}`), { where: {}, set: { status, ...(status === "sendet" ? { claimedAt: NOW.toISOString() } : { purgeAt: "2027-03-17T10:00:00.000Z" }) } });
		}
		await s.plan({ productId: "p-geplant", ...OTHER });
		const states = async () => Object.fromEntries((await s.stores.queue.query({ limit: 100 })).items.map(({ data }) => [`${data.productId}/${data.customerId}`, data.status]));
		expect(await states()).toMatchObject({ "p-versendet/c1": "versendet", "p-gescheitert/c1": "fehlgeschlagen", "p-abgebrochen/c1": "abgebrochen", "p-geplant/c1": "geplant" });

		expect(await forgetRecipient({ to: [TO] }, s.opts)).toBe(9);

		clean(await s.everything());
		const after = await states();
		expect(after).toMatchObject({ "p-versendet/c1": "versendet", "p-gescheitert/c1": "fehlgeschlagen", "p-geplant/c1": "abgebrochen", "p-sendet/c1": "sendet", "p-geplant/c9": "geplant" });
		expect(await s.get(key("p-geplant"))).toMatchObject({ to: null, vars: {}, note: ERASED_NOTE, purgeAt: null, erasedAt: NOW.toISOString() });
		expect(await s.get(key("p-geplant", "c9"))).toMatchObject({ to: OTHER.to, vars: OTHER.vars });
		// Mehrfach aufrufbar, auch über die Kundennummer
		expect(await forgetRecipient({ to: TO, customerId: "c1" }, s.opts)).toBe(0);
		// Dieselbe Mail lässt sich nicht noch einmal einplanen
		expect(await s.plan({ productId: "p-geplant" })).toMatchObject({ status: "vorhanden" });
	});

	it("„Erneut senden“ geht danach nicht mehr", async () => {
		const s = await setup();
		await s.plan();
		await s.stores.queue.updateIf(key("p1"), { where: {}, set: { status: "fehlgeschlagen", error: "auth", purgeAt: "2027-03-17T10:00:00.000Z" } });
		await forgetRecipient({ to: TO }, s.opts);
		const routes = (createPlugin() as unknown as { routes: Record<string, { handler: (ctx: never) => Promise<unknown> }> }).routes;
		s.ctx.input = { key: key("p1") } as never;
		expect(await routes["mails/queue-retry"]!.handler(s.ctx as never)).toMatchObject({ ok: false, error: "CONFLICT" });
		s.at(LATER);
		await s.run();
		expect(s.sent).toHaveLength(0);
	});

	it("gerade übernommen, aber noch nicht übertragen: geht nicht mehr raus", async () => {
		const s = await setup();
		await s.plan({ collection: "produkte" });
		const content = {
			get: async () => {
				expect((await s.get(key("p1"))).status).toBe("sendet");
				expect(await forgetRecipient({ to: TO }, s.opts)).toBe(1);
				return { data: { emails: { v: 1, mails: [MAIL] } } };
			},
		};
		await s.run(undefined, { content });
		expect(s.sent).toHaveLength(0);
		expect(await s.get(key("p1"))).toMatchObject({ status: "abgebrochen", note: ERASED_NOTE, to: null, vars: {} });
		clean(await s.everything());
	});

	it.each(["klappt", "scheitert vorher", "bricht ab"])("während der Übertragung, die danach %s: nichts bleibt, kein zweiter Versuch", async (was) => {
		const s = await setup();
		await s.plan();
		let calls = 0;
		const send = async () => {
			calls++;
			expect(await forgetRecipient({ to: TO }, s.opts)).toBe(1);
			if (was !== "klappt") throw Object.assign(classifySmtpError(new Error(`connection reset ${TO}`)), { handover: was === "bricht ab" ? "unclear" : "before" });
		};
		await s.run(send);
		clean(await s.everything());
		s.at(LATER);
		await s.run(send);
		expect(calls).toBe(1);
		expect(await s.get(key("p1"))).toMatchObject({ status: { klappt: "versendet", "scheitert vorher": "abgebrochen", "bricht ab": "pruefen" }[was as "klappt"], to: null, vars: {} });
		clean(await s.everything());
	});

	it("findet über die Kundennummer auch Mails an eine frühere Adresse", async () => {
		const s = await setup();
		await s.plan({ to: "frueher@example.org" });
		expect(await forgetRecipient({ to: [TO], customerId: "c1" }, s.opts)).toBe(1);
		expect(await s.everything()).not.toContain("frueher@example.org");
	});

	it("mehr als eine Seite", async () => {
		const s = await setup();
		for (let i = 0; i < 130; i++) await s.plan({ productId: `p${i}` });
		expect(await forgetRecipient({ to: TO }, s.opts)).toBe(130);
		clean(await s.everything());
	});

	it("Speicherfehler kommen an, ein neuer Aufruf holt den Rest nach", async () => {
		const s = await setup();
		for (const productId of ["p1", "p2", "p3"]) await s.plan({ productId });
		const updateIf = s.stores.queue.updateIf.bind(s.stores.queue);
		let n = 0;
		const broken = { ...s.stores, queue: Object.assign(Object.create(s.stores.queue), { updateIf: async (...a: Parameters<typeof updateIf>) => (++n === 2 ? Promise.reject(new Error("D1")) : updateIf(...a)) }) };
		await expect(forgetRecipient({ to: TO }, { ...s.opts, stores: broken })).rejects.toThrow("D1");
		expect(await forgetRecipient({ to: TO }, s.opts)).toBe(2);
		clean(await s.everything());
	});

	it("leere oder falsche Angaben werfen, ohne die Adresse zu nennen", async () => {
		const s = await setup();
		await s.plan();
		for (const bad of [{}, { to: "" }, { to: [] }, { to: [TO, " "] }, { to: [null] }, { to: 5 }, { customerId: "" }, { to: TO, customerId: "" }, undefined]) {
			for (const fn of [forgetRecipient, exportRecipient]) {
				const e = await fn(bad as never, s.opts).then(() => null, (x: Error) => x);
				expect(e, JSON.stringify(bad)).toBeInstanceOf(Error);
				expect(e!.message).not.toContain(TO);
			}
		}
		expect((await s.get(key("p1"))).to).toBe(TO);
	});
});

it("andere Plugins bekommen die Funktionen über emdash-smtp/server", async () => {
	await setup();
	const server = await import("../server");
	expect(server.forgetRecipient).toBe(forgetRecipient);
	expect(server.exportRecipient).toBe(exportRecipient);
	expect([...server.ibansOf([{ type: "button", label: "DE89 3704 0044 0532 0130 00" }])]).toEqual([["DE89370400440532013000", "[0].label"]]);
	expect(server.ibansIn("IBAN DE89 3704 0044 0532 0130 00")).toEqual(["DE89370400440532013000"]);
});

describe("exportRecipient", () => {
	it("liefert nur die eigenen Einträge, ohne Einmal-Links und ohne Personen aus dem Team", async () => {
		const s = await setup();
		await s.plan();
		await s.plan(OTHER);
		await s.stores.queue.updateIf(key("p1"), { where: {}, set: { status: "abgebrochen", note: "abgebrochen von admin@example.com", purgeAt: "2027-03-17T10:00:00.000Z" } });
		const r = await exportRecipient({ to: TO.toUpperCase() }, s.opts);
		expect(r).toEqual([
			{ mailId: MAIL.id, titel: "Tipps", produkt: "Kurs A", productId: "p1", trigger: "commerce.purchase", status: "abgebrochen", art: "info", customerId: "c1", to: TO, vars: { kunde: { vorname: NAME }, zugang: {} }, omitted: ["zugang.url"], groups: ["order:o1"], createdAt: NOW.toISOString(), plannedAt: NOW.toISOString(), sentAt: null, note: "von Hand abgebrochen", purgeAt: "2027-03-17T10:00:00.000Z" },
		]);
		expect(s.lines.map((l) => JSON.stringify(l)).join()).not.toContain(TO);
	});

	it("ohne angemeldeten Auslöser fehlen alle Werte, ihre Namen stehen dabei", async () => {
		const s = await setup();
		await s.plan();
		await s.stores.queue.updateIf(key("p1"), { where: {}, set: { trigger: "alt.weg" } });
		expect((await exportRecipient({ to: TO }, s.opts))[0]).toMatchObject({ vars: { kunde: {}, zugang: {} }, omitted: ["kunde.vorname", "zugang.url"] });
	});

	it("über die Kundennummer auch Einträge, deren Adresse schon gelöscht ist", async () => {
		const s = await setup();
		await s.plan();
		await forgetRecipient({ to: TO }, s.opts);
		expect(await exportRecipient({ to: TO }, s.opts)).toEqual([]);
		expect(await exportRecipient({ customerId: "c1" }, s.opts)).toMatchObject([{ to: null, vars: {}, status: "abgebrochen" }]);
	});
});

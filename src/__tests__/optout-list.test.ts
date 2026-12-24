/** Widerspruchsliste für andere Plugins (ab 0.5.12): Eintragen, Herkunft, Blättern */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createPlugin } from "../plugin";
import { unsubscribeToken, type OptOutEntry, type OptOutSource } from "../queue/optout";
import { recordOptout } from "../queue/optout-list";
import { liftOptout, listOptouts, optoutAt, optoutHash, unsubscribePage } from "../server";
import type { Collection } from "../queue/store";
import { fakeCtx, KEY, memoryCollection, withProcessEnv } from "./helpers";

const T1 = new Date("2026-12-01T10:00:00.000Z");
const T2 = new Date("2026-12-05T10:00:00.000Z");
const T3 = new Date("2026-12-09T10:00:00.000Z");
const NOW = new Date("2026-12-23T10:00:00.000Z");
const H = (n: number) => n.toString(16).padStart(64, "0");

function setup() {
	const mem = memoryCollection<Record<string, unknown>>();
	const optout = mem as unknown as Collection<OptOutEntry>;
	return { rows: mem.rows, mem, optout, opts: { stores: { optout }, now: NOW } };
}

describe("Eintragen", () => {
	it("erster Eintrag, dann erneut: neuer Zeitpunkt, der erste bleibt in firstAt", async () => {
		const s = setup();
		expect(await recordOptout(s.optout, H(1), "seite", T1)).toEqual({ existed: false, changed: true });
		expect(await recordOptout(s.optout, H(1), "admin", T2)).toEqual({ existed: true, changed: true });
		await recordOptout(s.optout, H(1), "one-click", T3);
		expect(s.rows.get(H(1))).toEqual({ at: T3.toISOString(), source: "one-click", firstAt: T1.toISOString() });
	});

	it("alter Eintrag ohne firstAt: sein Zeitpunkt wird zum ersten", async () => {
		const s = setup();
		await s.optout.put(H(1), { at: T1.toISOString(), source: "seite" });
		await recordOptout(s.optout, H(1), "seite", T2);
		expect(s.rows.get(H(1))).toEqual({ at: T2.toISOString(), source: "seite", firstAt: T1.toISOString() });
	});

	it.each<OptOutSource>(["seite", "one-click", "admin"])("Link-Aufruf ändert einen bestätigten Eintrag (%s) nicht", async (source) => {
		const s = setup();
		await recordOptout(s.optout, H(1), source, T1);
		expect(await recordOptout(s.optout, H(1), "link", T2)).toEqual({ existed: true, changed: false });
		expect(s.rows.get(H(1))).toMatchObject({ at: T1.toISOString(), source });
	});

	it.each<OptOutSource>(["seite", "one-click", "admin"])("bestätigter Widerspruch (%s) ersetzt einen Eintrag mit „link“", async (source) => {
		const s = setup();
		await recordOptout(s.optout, H(1), "link", T1);
		await recordOptout(s.optout, H(1), source, T2);
		expect(s.rows.get(H(1))).toEqual({ at: T2.toISOString(), source, firstAt: T1.toISOString() });
	});

	it("Link nach Link: neuer Zeitpunkt", async () => {
		const s = setup();
		await recordOptout(s.optout, H(1), "link", T1);
		await recordOptout(s.optout, H(1), "link", T2);
		expect(s.rows.get(H(1))).toMatchObject({ at: T2.toISOString(), source: "link" });
	});

	it("bestätigt genau zwischen Lesen und Schreiben des Link-Aufrufs: der bestätigte bleibt", async () => {
		const s = setup();
		const read = s.mem.getVersioned.bind(s.mem);
		let first = true;
		s.mem.getVersioned = async (id: string) => {
			const v = await read(id);
			if (first) {
				first = false;
				await recordOptout(s.optout, H(1), "seite", T1);
			}
			return v;
		};
		expect(await recordOptout(s.optout, H(1), "link", T2)).toEqual({ existed: true, changed: false });
		expect(s.rows.get(H(1))).toMatchObject({ at: T1.toISOString(), source: "seite" });
	});
});

describe("liftOptout", () => {
	const A = "kundin@example.org";
	const with_ = async (at: Date, source: OptOutSource = "seite") => {
		const s = setup();
		const hash = await optoutHash(A);
		await recordOptout(s.optout, hash, source, at);
		return { ...s, hash };
	};

	it("älterer Widerspruch: Eintrag weg, in optoutAt und listOptouts auch; zweiter Aufruf ändert nichts", async () => {
		const s = await with_(T1);
		expect(await liftOptout({ address: " Kundin@Example.org ", consentAt: T2.toISOString() }, s.opts)).toEqual({ lifted: true, optout: { at: T1.toISOString(), source: "seite" } });
		expect(s.rows.size).toBe(0);
		expect(await optoutAt(A, s.opts)).toBeNull();
		expect((await listOptouts({}, s.opts)).items).toEqual([]);
		expect(await liftOptout({ address: A, consentAt: T2 }, s.opts)).toEqual({ lifted: false, optout: null });
	});

	it.each([["gleichzeitig", T2], ["danach", T3]])("Widerspruch %s: bleibt", async (_n, at) => {
		const s = await with_(at);
		expect(await liftOptout({ address: A, consentAt: T2 }, s.opts)).toEqual({ lifted: false, optout: { at: at.toISOString(), source: "seite" } });
		expect(s.rows.size).toBe(1);
	});

	it("späterer Aufruf des Abmeldelinks hinter einem bestätigten Eintrag zählt auch", async () => {
		const s = await with_(T1);
		await recordOptout(s.optout, s.hash, "link", T3);
		expect(await optoutAt(A, s.opts)).toEqual({ at: T1.toISOString(), source: "seite" });
		expect(await liftOptout({ address: A, consentAt: T2 }, s.opts)).toEqual({ lifted: false, optout: { at: T3.toISOString(), source: "link" } });
		expect(s.rows.size).toBe(1);
		expect((await liftOptout({ address: A, consentAt: NOW }, s.opts)).lifted).toBe(true);
	});

	it.each<OptOutSource>(["seite", "link"])("neuer Widerspruch (%s) genau zwischen Lesen und Löschen gewinnt", async (source) => {
		const s = await with_(T1);
		const del = s.mem.compareAndDelete.bind(s.mem);
		s.mem.compareAndDelete = async (id, rev) => {
			await recordOptout(s.optout, s.hash, source, T3);
			return del(id, rev);
		};
		expect(await liftOptout({ address: A, consentAt: T2 }, s.opts)).toEqual({ lifted: false, optout: { at: T3.toISOString(), source } });
		expect(s.rows.size).toBe(1);
	});

	it("ändert sich der Eintrag ständig: Fehler statt „aufgehoben“", async () => {
		const s = await with_(T1);
		s.mem.compareAndDelete = async () => ({ applied: false });
		await expect(liftOptout({ address: A, consentAt: T2 }, s.opts)).rejects.toThrow("erneut versuchen");
		expect(s.rows.size).toBe(1);
	});

	it("ungültige Angaben und Einwilligung in der Zukunft: Fehler, Eintrag bleibt", async () => {
		const s = await with_(T1);
		for (const consentAt of ["", "gestern", null as never, undefined as never, new Date(NOW.getTime() + 3_600_000)]) await expect(liftOptout({ address: A, consentAt }, s.opts)).rejects.toThrow("consentAt");
		await expect(liftOptout({ address: " ", consentAt: T2 }, s.opts)).rejects.toThrow("Adresse");
		expect(s.rows.size).toBe(1);
	});

	it("unlesbarer Zeitpunkt im Eintrag: bleibt ein Widerspruch", async () => {
		const s = await with_(T1);
		await s.optout.put(s.hash, { at: "kaputt", source: "seite" });
		expect((await liftOptout({ address: A, consentAt: T2 }, s.opts)).lifted).toBe(false);
	});

	it("weder Adresse noch Prüfwert im Log", async () => {
		const s = await with_(T1);
		const f = fakeCtx();
		await liftOptout({ address: A, consentAt: T2 }, { ...s.opts, log: f.ctx.log });
		expect(f.lines).toHaveLength(1);
		expect(JSON.stringify(f.lines)).not.toContain(s.hash);
		expect(JSON.stringify(f.lines)).not.toContain("kundin");
	});
});

describe("listOptouts", () => {
	it("leer: kein Cursor; ein vorhandener bleibt stehen", async () => {
		const s = setup();
		expect(await listOptouts({}, s.opts)).toEqual({ items: [], cursor: null, hasMore: false });
		const after = `${T1.toISOString()}_${H(1)}`;
		expect(await listOptouts({ after }, s.opts)).toEqual({ items: [], cursor: after, hasMore: false });
	});

	it("blättert mit gleichem Zeitpunkt über Seitengrenzen, ohne Lücke und ohne Doppelte", async () => {
		const s = setup();
		// 250 gleichzeitig (mehr als eine Seite von EmDash), durcheinander angelegt, dazu je einer davor und danach
		for (let i = 0; i < 250; i++) await recordOptout(s.optout, H(1000 + ((i * 37) % 250)), "seite", T2);
		await recordOptout(s.optout, H(9999), "link", T1);
		await recordOptout(s.optout, H(1), "admin", T3);
		for (const limit of [1, 7, 100]) {
			const seen: string[] = [];
			let after: string | null = null;
			for (;;) {
				const r = await listOptouts({ after, limit }, s.opts);
				expect(r.items.length).toBeLessThanOrEqual(limit);
				seen.push(...r.items.map((i) => i.hash));
				after = r.cursor;
				if (!r.hasMore) break;
			}
			expect(seen).toHaveLength(252);
			expect(new Set(seen).size).toBe(252);
			expect([seen[0], seen.at(-1)]).toEqual([H(9999), H(1)]);
			expect((await listOptouts({ after, limit }, s.opts)).items).toEqual([]);
		}
	});

	it("nur Prüfwert, Zeitpunkt und Herkunft; ein zweiter Widerspruch erscheint erneut", async () => {
		const s = setup();
		await recordOptout(s.optout, H(1), "seite", T1);
		const a = await listOptouts({}, s.opts);
		expect(a.items).toEqual([{ hash: H(1), at: T1.toISOString(), source: "seite" }]);
		await recordOptout(s.optout, H(1), "one-click", T2);
		expect((await listOptouts({ after: a.cursor }, s.opts)).items).toEqual([{ hash: H(1), at: T2.toISOString(), source: "one-click" }]);
	});

	it("neue Einträge erst nach einer Minute", async () => {
		const s = setup();
		await recordOptout(s.optout, H(1), "seite", new Date(NOW.getTime() - 59_000));
		expect((await listOptouts({}, s.opts)).items).toEqual([]);
		expect((await listOptouts({}, { ...s.opts, now: new Date(NOW.getTime() + 1000) })).items).toHaveLength(1);
	});

	it("limit höchstens 100, mindestens 1; ungültiger Cursor scheitert", async () => {
		const s = setup();
		for (let i = 0; i < 130; i++) await recordOptout(s.optout, H(i), "seite", T1);
		expect(await listOptouts({ limit: 5000 }, s.opts)).toMatchObject({ items: { length: 100 }, hasMore: true });
		expect((await listOptouts({ limit: 0 }, s.opts)).items).toHaveLength(1);
		expect((await listOptouts({ limit: Number.NaN }, s.opts)).items).toHaveLength(1);
		await expect(listOptouts({ after: "kaputt" }, s.opts)).rejects.toThrow("ungültiger Cursor");
	});
});

it("optoutAt und optoutHash: Schreibweise egal, sofort gültig, null ohne Widerspruch", async () => {
	const s = setup();
	const hash = await optoutHash("  Kundin@Example.org ");
	expect(hash).toBe(await optoutHash("kundin@example.org"));
	expect(await optoutAt("kundin@example.org", s.opts)).toBeNull();
	await recordOptout(s.optout, hash, "seite", NOW);
	expect(await optoutAt("KUNDIN@example.org", s.opts)).toEqual({ at: NOW.toISOString(), source: "seite" });
});

it("unsubscribePage: Pfad aus der Option; null ohne Angabe und bei ungültiger", () => {
	createPlugin({ unsubscribePage: "/abmelden" });
	expect(unsubscribePage()).toBe("/abmelden");
	for (const options of [{}, { unsubscribePage: "https://evil.example/x" }, { unsubscribePage: "" }]) {
		createPlugin({ unsubscribePage: "/abmelden" });
		createPlugin(options);
		expect(unsubscribePage()).toBeNull();
	}
});

describe("Routen", () => {
	let restore: () => void;
	beforeEach(() => (restore = withProcessEnv({ EMDASH_ENCRYPTION_KEY: KEY })));
	afterEach(() => restore());
	const plugin = createPlugin() as unknown as { routes: Record<string, { handler: (c: never) => Promise<unknown> }> };

	it("Aufruf des Links nach dem Eintrag im Admin ändert nichts; Ein-Klick danach schon", async () => {
		const f = fakeCtx({ role: 50, input: { action: "add", address: "kundin@example.org" } });
		const hash = await optoutHash("kundin@example.org");
		expect(await plugin.routes["admin/optout-change"]!.handler(f.ctx as never)).toMatchObject({ ok: true, changed: true, existed: false });
		const admin = structuredClone(f.optout.rows.get(hash));
		const t = await unsubscribeToken("kundin@example.org");
		const call = (method: string, input: string) => plugin.routes.unsubscribe!.handler(Object.assign(f.ctx, { request: { url: `https://www.example.com/x?t=${t}`, method }, requestMeta: { ip: "203.0.113.9" }, input }) as never);
		expect(await call("GET", "")).toMatchObject({ status: 200 });
		expect(f.optout.rows.get(hash)).toEqual({ ...admin, linkAt: expect.any(String) });
		await call("POST", "List-Unsubscribe=One-Click");
		expect(f.optout.rows.get(hash)).toMatchObject({ source: "one-click", firstAt: admin!.at });
		// weder Prüfwert noch Adresse in Log oder Protokoll
		const out = JSON.stringify([f.lines, f.logs]);
		expect(out).not.toContain(hash);
		expect(out).not.toContain("kundin");
	});

	it("Admin trägt eine gelistete Adresse erneut ein: neuer Zeitpunkt, eigener Protokolltext", async () => {
		const f = fakeCtx({ role: 50, input: { action: "add", address: "kundin@example.org" } });
		const hash = await optoutHash("kundin@example.org");
		await f.optout.put(hash, { at: T1.toISOString(), source: "link" });
		expect(await plugin.routes["admin/optout-change"]!.handler(f.ctx as never)).toMatchObject({ ok: true, listed: true, changed: true, existed: true });
		expect(f.optout.rows.get(hash)).toMatchObject({ source: "admin", firstAt: T1.toISOString() });
		expect(String(f.optout.rows.get(hash)!.at) > T1.toISOString()).toBe(true);
		expect(JSON.stringify(f.logs)).toContain("erneut eingetragen");
	});
});

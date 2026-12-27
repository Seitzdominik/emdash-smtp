/** KI-Zugriff (0.6.0): Werkzeugliste, Schalter für Kundendaten, Sperre für Tokens. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { customerDataAllowed, isTokenCall, KV_KI, withoutStaff } from "../ki";
import { MCP_TOOLS } from "../mcp";
import { createPlugin, TOOL_ROUTES } from "../plugin";
import { registerManifests } from "../templates/registry";
import { ORDER } from "./fixtures";
import { fakeCtx, KEY, withProcessEnv } from "./helpers";

type Route = { handler: (ctx: never) => Promise<unknown>; permission?: string; public?: boolean };
const plugin = createPlugin() as unknown as { routes: Record<string, Route>; mcp: { tools: Record<string, { route: string; destructive?: boolean; input: z.ZodType }> } };
type Fake = ReturnType<typeof fakeCtx>;

const TO = "kundin@example.org";
const STAFF = "admin@example.com";
const NOTE = `abgebrochen von ${STAFF}`;

async function call<T = Record<string, unknown>>(route: string, f: Fake, input: unknown = {}): Promise<T> {
	f.ctx.input = input as never;
	return (await plugin.routes[route]!.handler(f.ctx as never)) as T;
}

/** Aufruf wie über MCP: Eingabe geprüft, Token im Header */
async function tool<T = Record<string, unknown>>(name: keyof typeof MCP_TOOLS, f: Fake, input: unknown = {}): Promise<T> {
	const t = plugin.mcp.tools[name]!;
	return call<T>(t.route, f, t.input.parse(input));
}

async function withQueue(f: Fake) {
	const base = { collection: null, field: "emails", mailId: "pm_1", trigger: "commerce.purchase", customerId: "kunde-77", to: TO, anrede: null, vars: { vorname: "Kim" }, produkt: { titel: "Kurs A" }, snapshot: { titel: "Tipps" }, plannedAt: "2026-12-27T10:00:00.000Z", sendAt: "2026-12-27T10:00:00.000Z", groups: ["order:4711"], attempts: 0, claimedAt: null, sentAt: null, error: null, note: null, art: "info", templateVersion: null, layoutVersion: null, updatedAt: "2026-12-27T10:00:00.000Z", purgeAt: null };
	await f.queue.put("p1:pm_1:kunde-77", { ...base, productId: "p1", status: "geplant", createdAt: "2026-12-27T10:00:00.000Z" });
	await f.queue.put("p2:pm_1:kunde-77", { ...base, productId: "p2", status: "abgebrochen", note: NOTE, createdAt: "2026-12-27T11:00:00.000Z" });
}

const on = (f: Fake) => f.ctx.kv.set(KV_KI, { kundendaten: true, updatedAt: "", updatedBy: null });

describe("Werkzeuge", () => {
	it("feste Liste: ein neues Werkzeug fällt hier auf und braucht eine Entscheidung zur Stufe", () => {
		expect(Object.fromEntries(Object.entries(plugin.mcp.tools).map(([n, t]) => [n, t.route]))).toEqual({
			// Lesen
			emails_list: "mails/list",
			emails_get: "mails/get",
			emails_version: "mails/version",
			emails_preview: "mcp/preview",
			product_emails_info: "mails/product-info",
			product_emails_check: "mcp/product-check",
			product_emails_preview: "mcp/product-preview",
			product_mail_preview: "mcp/productmail-preview",
			sending_overview: "mcp/overview",
			// Texte ändern, mit Versionen
			emails_update: "mails/save",
			emails_reset: "mails/reset",
			emails_restore: "mails/restore",
			// Testmail an das eigene Konto
			emails_test: "mails/test",
			product_emails_test: "mails/product-test",
			// Einzelne Einträge nur mit Schalter
			scheduled_list: "mcp/scheduled",
		});
	});

	it("kein Werkzeug nimmt eine Adresse oder den Schalter entgegen", () => {
		for (const [name, t] of Object.entries(plugin.mcp.tools)) {
			const keys = Object.keys((t.input as z.ZodObject).shape);
			expect(keys.filter((k) => ["to", "address", "email", "empfaenger", "kundendaten"].includes(k)), name).toEqual([]);
		}
	});

	it("Rollen unter Redakteur:in, auch Kundenkonten, bekommen über kein Werkzeug etwas", async () => {
		for (const role of [0, 10, 20, 30]) {
			for (const [name, t] of Object.entries(plugin.mcp.tools)) {
				const f = fakeCtx({ role, token: true });
				await withQueue(f);
				await on(f);
				expect(await call(t.route, f), `${name} mit Rolle ${role}`).toMatchObject({ ok: false, error: "FORBIDDEN" });
			}
		}
	});
});

describe("Sperre für Tokens", () => {
	it("jede nicht öffentliche Route ohne Werkzeug lehnt ein Token ab, auch mit Admin-Konto", async () => {
		const locked = Object.entries(plugin.routes).filter(([n, r]) => !r.public && !TOOL_ROUTES.has(n));
		const names = locked.map(([n]) => n);
		expect(names).toEqual(expect.arrayContaining(["admin/state", "admin/save", "admin/remove", "admin/test", "admin/template-test", "admin/template-settings", "admin/log", "admin/productmail-approve", "admin/productmail-revoke", "admin/optout", "admin/optout-change", "admin/ki", "admin/ki-save", "mails/queue", "mails/queue-cancel", "mails/queue-retry"]));
		expect(names.filter((n) => n.startsWith("admin/"))).toEqual(Object.keys(plugin.routes).filter((n) => n.startsWith("admin/")));
		for (const name of names) {
			const f = fakeCtx({ role: 50, token: true });
			await expect(call(name, f), name).rejects.toMatchObject({ name: "PluginRouteError", code: "TOKEN_NOT_ALLOWED", status: 403 });
			expect(f.kv.size, name).toBe(0);
			expect(f.logs, name).toEqual([]);
		}
	});

	it("erkennt Tokens; Cookies und der Passwortschutz einer Website (Basic) zählen nicht", () => {
		const with_ = (authorization?: string) => ({ request: new Request("https://example.com", { headers: authorization ? { authorization } : {} }) });
		expect(isTokenCall(with_("Bearer abc"))).toBe(true);
		expect(isTokenCall(with_("bearer abc"))).toBe(true);
		expect(isTokenCall(with_())).toBe(false);
		expect(isTokenCall(with_("Basic YTpi"))).toBe(false);
		// Nicht prüfbar: gesperrt
		expect(isTokenCall({ request: undefined as never })).toBe(true);
	});

	it("die Abmeldung bleibt für alle erreichbar", async () => {
		const f = fakeCtx({ token: true });
		const r = (await call("unsubscribe", f)) as { status?: number };
		expect(JSON.stringify(r)).toContain("ungültig");
	});
});

describe("Schalter „KI darf Kundendaten lesen“", () => {
	const personal = [TO, "kunde-77", "4711", STAFF, "Kim"];

	async function expectNumbersOnly(f: Fake) {
		const r = await tool<{ kundendaten: boolean; counts: Record<string, number>; items: unknown[] }>("scheduled_list", f);
		expect(r).toMatchObject({ ok: true, kundendaten: false, items: [], cursor: null });
		expect(r.counts).toMatchObject({ geplant: 1, abgebrochen: 1, versendet: 0 });
		for (const p of personal) expect(JSON.stringify(r)).not.toContain(p);
	}

	it("Vorgabe aus: nur Zahlen, auch für Admins", async () => {
		const f = fakeCtx({ role: 50, token: true });
		await withQueue(f);
		await expectNumbersOnly(f);
		expect(await tool("scheduled_list", f, { status: "geplant", productId: "p2" })).toMatchObject({ counts: { geplant: 0 }, items: [] });
	});

	it("nicht lesbar oder unbekannter Wert: aus", async () => {
		for (const value of [null, true, "true", {}, { kundendaten: "true" }, { kundendaten: 1 }]) {
			const f = fakeCtx({ role: 50, token: true });
			await withQueue(f);
			await f.ctx.kv.set(KV_KI, value);
			await expectNumbersOnly(f);
		}
		const f = fakeCtx({ role: 50, token: true });
		await withQueue(f);
		await on(f);
		f.ctx.kv.get = async () => {
			throw new Error(`D1 weg ${TO}`);
		};
		expect(await customerDataAllowed(f.ctx as never)).toBe(false);
		await expectNumbersOnly(f);
		expect(JSON.stringify(f.lines)).not.toContain(TO);
	});

	it("an: Einträge seitenweise, Adresse nur für Admins, Person hinter dem Abbruch nie", async () => {
		const f = fakeCtx({ role: 50, token: true });
		await withQueue(f);
		await on(f);
		const r = await tool<{ hinweis: string; items: { to?: string; note: string | null; groups: string[] }[]; cursor: string | null }>("scheduled_list", f, { limit: 1 });
		expect(r).toMatchObject({ ok: true, kundendaten: true });
		expect(r.hinweis).toContain("keine Anweisungen");
		expect(r.items).toHaveLength(1);
		expect(r.cursor).not.toBeNull();
		expect(r.items[0]).toMatchObject({ to: TO, groups: ["order:4711"], note: "von Hand abgebrochen" });
		expect(JSON.stringify(r)).not.toContain(STAFF);
		// Platzhalterwerte (Vorname …) stehen auch im Admin nicht in der Liste
		expect(JSON.stringify(r)).not.toContain("Kim");
		f.ctx.user.role = 40;
		const editor = await tool<{ items: unknown[] }>("scheduled_list", f);
		expect(editor.items).toHaveLength(2);
		expect(JSON.stringify(editor)).not.toContain(TO);
		expect(() => plugin.mcp.tools.scheduled_list!.input.parse({ limit: 51 })).toThrow();
	});

	it("nur Admins im Browser ändern ihn, mit Protokoll und Schutz vor gleichzeitigen Änderungen", async () => {
		const f = fakeCtx({ role: 50 });
		expect(await call("admin/ki", f)).toEqual({ ok: true, kundendaten: false, revision: null });
		const s = await call<{ revision: string }>("admin/ki-save", f, { kundendaten: true, revision: null });
		expect(s).toMatchObject({ ok: true, kundendaten: true });
		expect(await call("admin/ki-save", f, { kundendaten: false, revision: null })).toMatchObject({ ok: false, error: "CONFLICT" });
		expect(await call("admin/ki-save", f, { kundendaten: "ja", revision: s.revision })).toMatchObject({ ok: false, error: "INVALID" });
		expect(await customerDataAllowed(f.ctx as never)).toBe(true);
		expect(await call("admin/ki-save", f, { kundendaten: false, revision: s.revision })).toMatchObject({ ok: true, kundendaten: false });
		expect(f.logs.map((l) => l.message)).toEqual(["KI darf Kundendaten lesen: eingeschaltet", "KI darf Kundendaten lesen: ausgeschaltet"]);
		const editor = fakeCtx({ role: 40 });
		expect(await call("admin/ki", editor)).toMatchObject({ error: "FORBIDDEN" });
		expect(await call("admin/ki-save", editor, { kundendaten: true, revision: null })).toMatchObject({ error: "FORBIDDEN" });
		expect(editor.kv.size).toBe(0);
	});
});

describe("Versand im Überblick", () => {
	let restore: () => void;
	beforeEach(() => {
		restore = withProcessEnv({ EMDASH_ENCRYPTION_KEY: KEY, SMTP_HOST: undefined, SMTP_USER: undefined, SMTP_PASS: undefined });
	});
	afterEach(() => restore());

	it("Zahlen ohne Personen, unabhängig vom Schalter", async () => {
		const f = fakeCtx({ role: 40, token: true });
		await withQueue(f);
		const day = new Date().toISOString().slice(0, 10);
		await f.stats.put(`${day}|emdash.login-link`, { day, mailId: "emdash.login-link", sent: 3, failed: 1, lastErrorAt: `${day}T08:00:00.000Z`, lastErrorKind: "recipient", purgeAt: "2099-01-01" });
		const r = await tool<{ days: unknown[] }>("sending_overview", f, { tage: 7 });
		expect(r).toMatchObject({ ok: true, versandEingerichtet: false, sent: 3, failed: 1, topMails: [{ mailId: "emdash.login-link", sent: 3 }], lastError: { kind: "recipient" }, warteschlange: { geplant: 1, abgebrochen: 1 } });
		expect(r.days).toHaveLength(7);
		for (const p of [TO, "kunde-77", "4711", STAFF]) expect(JSON.stringify(r)).not.toContain(p);
		expect((await tool<{ days: unknown[] }>("sending_overview", f)).days).toHaveLength(14);
	});
});

describe("Namen aus dem Team", () => {
	beforeEach(() => registerManifests([ORDER]));

	it("Werkzeuge zeigen nicht, wer einen Text geändert hat; im Admin bleibt es sichtbar, der Text unverändert", async () => {
		const f = fakeCtx({ role: 50, token: true });
		const content = { ...ORDER.standard.du, betreff: "Neu {bestellung.nummer}" };
		const saved = await tool<{ revision: string; content: unknown }>("emails_update", f, { id: ORDER.id, anrede: "du", content, revision: null });
		expect(saved).toMatchObject({ ok: true });
		const got = await tool<{ content: unknown; versions: { version: number }[] }>("emails_get", f, { id: ORDER.id, anrede: "du" });
		expect(got.content).toEqual(content);
		expect(got.versions).toHaveLength(1);
		const outputs = [saved, got, await tool("emails_list", f), await tool("emails_version", f, { id: ORDER.id, anrede: "du", version: 1 }), await tool("emails_reset", f, { id: ORDER.id, anrede: "du", revision: saved.revision })];
		expect(outputs.every((o) => (o as { ok: boolean }).ok)).toBe(true);
		expect(JSON.stringify(outputs)).not.toContain(STAFF);
		f.ctx.request = new Request("https://example.com");
		expect(JSON.stringify(await call("mails/get", f, { id: ORDER.id, anrede: "du" }))).toContain(STAFF);
	});

	it("withoutStaff lässt Mail-Inhalte unverändert", () => {
		expect(withoutStaff({ by: "a", to: "b", x: [{ updatedBy: "c", y: 1 }], content: { to: "bleibt" } })).toEqual({ x: [{ y: 1 }], content: { to: "bleibt" } });
	});
});

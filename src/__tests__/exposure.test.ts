/**
 * Das Passwort darf nirgends hinaus: weder über die Routen dieses Plugins noch über EmDash selbst (Admin-API für
 * Plugin-Einstellungen, MCP, öffentliche Routen, Sicherung, Site-Export). Auch nicht verschlüsselt.
 *
 * Teil 1 prüft das Plugin direkt. Teil 2 prüft den Quelltext der installierten EmDash-Version an den Stellen, die
 * Plugin-Einstellungen ausgeben könnten. Ändert EmDash dort etwas, schlägt der Test fehl und muss neu bewertet werden.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { smtpMailer } from "../index";
import { KV_CONFIG_KEY, PLUGIN_ID, SETTING_KEY } from "../meta";
import { createPlugin } from "../plugin";
import { fakeCtx, KEY, withProcessEnv } from "./helpers";

const PASSWORD = "Pw-Klartext-4711!";
type Route = { handler: (ctx: never) => Promise<unknown>; permission?: string; public?: boolean };
const plugin = createPlugin() as unknown as {
	routes: Record<string, Route>;
	mcp?: { tools?: Record<string, { route: string }> } | undefined;
	admin: { settingsSchema?: unknown };
};

async function call(route: string, ctx: ReturnType<typeof fakeCtx>["ctx"], input?: unknown) {
	ctx.input = input ?? null;
	return plugin.routes[route]!.handler(ctx as never);
}

describe("Plugin gibt das Passwort nicht aus", () => {
	let restore: () => void;
	beforeEach(() => {
		restore = withProcessEnv({ EMDASH_ENCRYPTION_KEY: KEY, SMTP_HOST: undefined, SMTP_USER: undefined, SMTP_PASS: undefined });
	});
	afterEach(() => restore());

	it("nur die Abmeldung ist öffentlich; admin/* nur mit settings:manage, mails/* mit content:edit_any", () => {
		const pub = Object.entries(plugin.routes).filter(([, r]) => r.public);
		expect(pub.map(([n]) => n)).toEqual(["unsubscribe"]);
		expect((pub[0]![1] as { response?: string }).response).toBe("raw");
		for (const [name, r] of Object.entries(plugin.routes)) {
			if (name === "unsubscribe") continue;
			expect(r.public, name).not.toBe(true);
			expect(r.permission, name).toBe(name.startsWith("admin/") ? "settings:manage" : "content:edit_any");
			expect(name.startsWith("admin/") || name.startsWith("mails/") || name.startsWith("mcp/"), name).toBe(true);
		}
	});

	it("Hook email:deliver mit längerer Zeitgrenze als EmDashs 5 s", () => {
		const hook = (createPlugin() as unknown as { hooks: Record<string, { timeout: number; exclusive: boolean }> }).hooks["email:deliver"]!;
		expect(hook.exclusive).toBe(true);
		expect(hook.timeout).toBe(30_000);
	});

	it("MCP nur für Mail-Texte (Rolle ab 40), nie für admin/*; kein Einstellungsformular (settingsSchema)", () => {
		const tools = Object.entries(plugin.mcp?.tools ?? {});
		expect(tools.length).toBeGreaterThan(0);
		for (const [name, t] of tools) {
			expect(t.route.startsWith("admin/"), name).toBe(false);
			expect(plugin.routes[t.route]?.permission, name).toBe("content:edit_any");
		}
		expect(plugin.admin.settingsSchema).toBeUndefined();
		expect((smtpMailer() as { settingsSchema?: unknown }).settingsSchema).toBeUndefined();
	});

	it("keine Route und kein Protokoll enthält Passwort oder verschlüsselten Wert", async () => {
		const { ctx, kv, logs } = fakeCtx();
		const config = { host: "smtp.ionos.de", port: 465, user: "info@example.com", password: PASSWORD, from: "", fromName: "Firma", replyTo: "" };
		const outputs: unknown[] = [];
		outputs.push(await call("admin/state", ctx));
		outputs.push(await call("admin/save", ctx, { config, revision: null }));
		const sealed = (kv.get(KV_CONFIG_KEY)!.value as { password: string }).password;
		expect(sealed).toMatch(/^v1\./);
		expect(kv.has(`settings:${SETTING_KEY}`)).toBe(true);
		outputs.push(await call("admin/state", ctx));
		const rev = kv.get(KV_CONFIG_KEY)!.revision;
		outputs.push(await call("admin/save", ctx, { config: { ...config, password: "", fromName: "Neu" }, revision: rev }));
		// Testmail: in Node ohne cloudflare:sockets schlägt die Verbindung fehl; die Antwort zählt trotzdem
		outputs.push(await call("admin/test", ctx, { to: "empfaenger@example.org" }));
		outputs.push(await call("admin/remove", ctx));
		outputs.push(await call("admin/state", ctx));

		const all = JSON.stringify({ outputs, logs });
		expect(all).not.toContain(PASSWORD);
		expect(all).not.toContain(sealed);
		expect(all).not.toContain(sealed.split(".")[3]!);
		expect(all).not.toMatch(/"password":"v1\./);
		expect(JSON.stringify(logs)).not.toContain("empfaenger@example.org");
		expect(logs.map((l) => l.action)).toEqual(["saved", "saved", "test_failed", "removed"]);
		expect(logs[1]!.message).toBe("Zugangsdaten geändert: Anzeigename");
		expect(logs.every((l) => l.by === "admin@example.com")).toBe(true);
	});

	it("Admin bekommt nur den Zustand: gesetzt / nicht gesetzt / nicht lesbar", async () => {
		const { ctx } = fakeCtx();
		const s0 = (await call("admin/state", ctx)) as { admin: unknown };
		expect(s0.admin).toBeNull();
		await call("admin/save", ctx, { config: { host: "smtp.ionos.de", port: 465, user: "info@example.com", password: PASSWORD, from: "", fromName: "", replyTo: "" }, revision: null });
		expect(((await call("admin/state", ctx)) as { admin: { password: string } }).admin.password).toBe("set");
		process.env.EMDASH_ENCRYPTION_KEY = `${KEY}-gewechselt`;
		const s2 = (await call("admin/state", ctx)) as { admin: { password: string }; active: { problem: string; ready: boolean } };
		expect(s2.admin.password).toBe("unreadable");
		expect(s2.active).toMatchObject({ problem: "password_unreadable", ready: false });
	});

	it("Rolle unter Admin: kein Zugriff auf admin/*, auch wenn die Berechtigung durchginge", async () => {
		const { ctx } = fakeCtx({ role: 40 });
		for (const route of Object.keys(plugin.routes).filter((r) => r.startsWith("admin/"))) {
			expect(await call(route, ctx, {}), route).toMatchObject({ ok: false, error: "FORBIDDEN" });
		}
	});

	it("Rolle unter Redakteur:in: kein Zugriff auf mails/*", async () => {
		const { ctx } = fakeCtx({ role: 30 });
		for (const route of Object.keys(plugin.routes)) {
			if (route === "unsubscribe") continue;
			expect(await call(route, ctx, {}), route).toMatchObject({ ok: false, error: "FORBIDDEN" });
		}
	});

	it("Dashboard und Protokoll (ab 0.4.0): kein Passwort, auch nicht verschlüsselt, keine Empfänger", async () => {
		const { ctx, kv } = fakeCtx();
		await call("admin/save", ctx, { config: { host: "smtp.ionos.de", port: 465, user: "info@example.com", password: PASSWORD, from: "", fromName: "", replyTo: "" }, revision: null });
		await call("admin/test", ctx, { to: "empfaenger@example.org" });
		const sealed = (kv.get(KV_CONFIG_KEY)!.value as { password: string }).password;
		const admin = JSON.stringify([await call("mails/dashboard", ctx), await call("admin/log", ctx)]);
		const { ctx: ed } = fakeCtx({ role: 40 });
		const editor = JSON.stringify(await call("mails/dashboard", ed));
		for (const out of [admin, editor]) {
			expect(out).not.toContain(PASSWORD);
			expect(out).not.toContain(sealed);
			expect(out).not.toContain("empfaenger@example.org");
		}
		expect(admin).toMatch(/"log":\[\{/);
		expect(editor).toContain('"source":null');
		// Rolle 40: keine SMTP-Details (Server, Benutzer); Admins bekommen sie auch hier nicht, nur unter Versand
		for (const out of [admin, editor]) {
			expect(out).not.toContain("smtp.ionos.de");
			expect(out).not.toContain("info@example.com");
		}
	});

	it("Testmail ist begrenzt", async () => {
		const { ctx } = fakeCtx();
		for (let i = 0; i < 10; i++) await call("admin/test", ctx, { to: "a@example.org" });
		expect(await call("admin/test", ctx, { to: "a@example.org" })).toMatchObject({ ok: false, error: "RATE_LIMIT" });
	});

	it("Vorlagen-Routen: kein Passwort, Testmails teilen sich die Grenze, Protokoll ohne Empfänger", async () => {
		const { ctx, kv, logs } = fakeCtx();
		await call("admin/save", ctx, { config: { host: "smtp.ionos.de", port: 465, user: "info@example.com", password: PASSWORD, from: "", fromName: "", replyTo: "" }, revision: null });
		const sealed = (kv.get(KV_CONFIG_KEY)!.value as { password: string }).password;
		const outputs: unknown[] = [];
		const state = (await call("admin/templates", ctx)) as { ok: boolean; mails: { id: string }[]; revision: string | null };
		outputs.push(state);
		expect(state.mails.map((m) => m.id)).toContain("smtp.muster");
		const preview = (await call("admin/template-preview", ctx, { id: "smtp.muster", anrede: "sie" })) as { ok: boolean; html: string; subject: string };
		expect(preview.ok).toBe(true);
		expect(preview.html).toContain("<!DOCTYPE html>");
		outputs.push(preview);
		outputs.push(await call("admin/template-settings", ctx, { settings: { anrede: "sie", background: "tinted" }, revision: state.revision }));
		// Alte Revision: Konflikt statt Überschreiben
		expect(await call("admin/template-settings", ctx, { settings: { anrede: "du" }, revision: state.revision })).toMatchObject({ ok: false, error: "CONFLICT" });
		for (let i = 0; i < 9; i++) outputs.push(await call("admin/template-test", ctx, { id: "smtp.muster", to: "kim@example.org" }));
		outputs.push(await call("admin/test", ctx, { to: "kim@example.org" }));
		expect(await call("admin/template-test", ctx, { id: "smtp.muster", to: "kim@example.org" })).toMatchObject({ ok: false, error: "RATE_LIMIT" });

		const all = JSON.stringify({ outputs, logs });
		expect(all).not.toContain(PASSWORD);
		expect(all).not.toContain(sealed);
		expect(JSON.stringify(logs)).not.toContain("kim@example.org");
		expect(logs.find((l) => l.action === "layout_saved")?.message).toBe("Mail-Layout geändert: Anrede Sie, Hintergrund getönt");
		expect(logs.filter((l) => l.action === "test_failed").length).toBe(10);
	});

	it("Manifeste aus den Optionen werden geladen, ungültige gemeldet", async () => {
		const p = createPlugin({ templates: [{ id: "kaputt" }] }) as unknown as { routes: Record<string, Route> };
		const { ctx } = fakeCtx();
		ctx.input = null;
		const s = (await p.routes["admin/templates"]!.handler(ctx as never)) as { rejected: { id: string }[] };
		expect(s.rejected.map((r) => r.id)).toEqual(["kaputt"]);
		createPlugin();
	});
});

// ------------------------------------------------------------------ EmDash selbst

const require = createRequire(import.meta.url);
// Paketwurzel von emdash (package.json ist nicht exportiert): vom Haupteinstieg …/dist/index.mjs aus
const emdashMain = require.resolve("emdash");
const emdashSrc = join(emdashMain.slice(0, emdashMain.lastIndexOf("/dist/")), "src");
const source = (path: string) => readFileSync(join(emdashSrc, path), "utf8");

describe("EmDash gibt die Plugin-Einstellung nicht aus (installierte Version)", () => {
	it("Admin-API /_emdash/api/admin/plugins/:id/settings liest nur Schlüssel aus dem settingsSchema", () => {
		const src = source("api/handlers/plugin-settings.ts");
		expect(src).toMatch(/const keys = Object\.keys\(schema\);/);
		expect(src).toMatch(/optionsRepo\.getMany\(keys\.map/);
		// Ohne settingsSchema hat smtp-mailer keine Schlüssel → leere Antwort
		expect(plugin.admin.settingsSchema).toBeUndefined();
	});

	it("MCP-Server liest keine Plugin-Einstellungen und keine Optionen-Tabelle", () => {
		const src = source("mcp/server.ts");
		expect(src).not.toMatch(/getPluginSetting|OptionsRepository|plugin-settings|getByPrefix/);
	});

	it("Tokens kommen nur als Authorization: Bearer, und der Header erreicht die Plugin-Route (Grundlage der Sperre in ki.ts)", () => {
		expect(source("astro/middleware/auth.ts")).toMatch(/headers\.get\("Authorization"\);\s*if \(!authHeader\?\.startsWith\("Bearer "\)\) return "none";/);
		// MCP-Aufrufe reichen die Header an die Route weiter; native Plugins bekommen die ursprüngliche Anfrage
		expect(source("emdash-runtime.ts")).toMatch(/async handlePluginMcpTool\([\s\S]{0,600}new Headers\(request\.headers\)/);
		expect(source("plugins/routes.ts")).toMatch(/request: guardConsumedRequestBody\(options\.request\)/);
	});

	it("Sicherungen nehmen nur site:* und feste emdash:*-Schlüssel mit", () => {
		const src = source("api/handlers/backup.ts");
		expect(src).toMatch(/const BACKUP_OPTION_PREFIXES = \["site:"\];/);
	});

	it("Site-Export schließt Plugin-Optionen aus", async () => {
		const { classifySetting } = (await import(/* @vite-ignore */ join(emdashSrc, "transfer/format/settings.ts"))) as { classifySetting: (n: string) => string };
		expect(classifySetting(`plugin:${PLUGIN_ID}:settings:${SETTING_KEY}`)).toBe("excluded");
	});

	it("öffentliche Routen von EmDash lesen keine Plugin-Einstellungen", () => {
		// Einzige Stelle mit Plugin-Einstellungen in den Astro-Routen ist die Admin-API (requirePerm plugins:manage)
		const src = source("astro/routes/api/admin/plugins/[id]/settings.ts");
		expect(src).toMatch(/requirePerm\(user, "plugins:manage"\)/);
	});
});

/**
 * EmDash-eigene Mails im Layout (0.2.2).
 *
 * Teil 1 ist ein Canary gegen den installierten EmDash-Quelltext: Linkpfade und die Sonderbehandlung von
 * source "system". Ändert ein EmDash-Update dort etwas, schlägt der Test fehl, bevor Kund:innen eine falsch
 * erkannte Mail bekommen. Teil 2 prüft Erkennung, Einbetten und den Rückfall auf die Originalmail.
 */
import { buildInviteEmail, buildMagicLinkEmail } from "@emdash-cms/auth";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { systemMessage } from "../systemmail";
import { KV_TEMPLATE_SETTINGS } from "../templates/registry";
import { detectSystemMail, embedSystemMail, SYSTEM_LINKS } from "../templates/system";
import { fakeCtx } from "./helpers";

const require = createRequire(import.meta.url);
// Paketwurzeln (package.json ist nicht exportiert): vom Haupteinstieg …/dist/… aus
const root = (pkg: string) => {
	const main = require.resolve(pkg);
	return main.slice(0, main.lastIndexOf("/dist/"));
};
const emdashSrc = (p: string) => readFileSync(join(root("emdash"), "src", p), "utf8");
const authSrc = (p: string) => readFileSync(join(root("@emdash-cms/auth"), "src", p), "utf8");

const TOKEN = "tok_GEHEIM_4711";
const SITE = "https://www.example.com";

describe("Canary: EmDash-Systemmails", () => {
	it("System-Mails umgehen beforeSend/afterSend und kommen mit source system an email:deliver", () => {
		const email = emdashSrc("plugins/email.ts");
		expect(email).toContain('const SYSTEM_SOURCE = "system"');
		expect(email).toContain("const isSystemEmail = source === SYSTEM_SOURCE;");
		expect(email).toContain("const deliverEvent: EmailDeliverEvent = { message: finalMessage, source };");
	});

	it("Linkpfade stehen so im Quelltext von @emdash-cms/auth", () => {
		expect(authSrc("magic-link/index.ts")).toContain('new URL("/_emdash/api/auth/magic-link/verify", baseUrl)');
		expect(authSrc("invite.ts")).toContain("/admin/invite/accept`");
		expect(authSrc("signup.ts")).toContain("/admin/signup`");
		expect(SYSTEM_LINKS.map((l) => l.path)).toEqual(["/_emdash/api/auth/magic-link/verify", "/admin/invite/accept", "/admin/signup"]);
	});

	it("Absender der Systemmails: Anmeldelink, Einladung, Registrierung, Wiederherstellung, Domain-Hinweis", () => {
		expect(emdashSrc("astro/routes/api/auth/magic-link/send.ts")).toContain('emdash.email!.send(message, "system")');
		expect(emdashSrc("astro/routes/api/auth/invite/index.ts")).toContain('emdash.email!.send(message, "system")');
		expect(emdashSrc("astro/routes/api/auth/signup/request.ts")).toContain('emdash.email!.send(message, "system")');
		expect(emdashSrc("astro/routes/api/admin/users/[id]/send-recovery.ts")).toContain('emdash.email!.send(message, "system")');
		expect(emdashSrc("astro/routes/api/settings/domain-notify.ts")).toContain('email.send(message, "system")');
	});
});

describe("Systemmails im Layout", () => {
	const magic = buildMagicLinkEmail(`${SITE}/_emdash/api/auth/magic-link/verify?token=${TOKEN}`, "person@example.org", "Testseite");
	const invite = buildInviteEmail(`${SITE}/_emdash/admin/invite/accept?token=${TOKEN}`, "person@example.org", "Testseite");

	it("erkennt die Art am Link; zwei passende Links gelten als unbekannt", () => {
		expect(detectSystemMail(magic.text)).toEqual({ id: "emdash.login-link", url: `${SITE}/_emdash/api/auth/magic-link/verify?token=${TOKEN}` });
		expect(detectSystemMail(invite.text)?.id).toBe("emdash.invite");
		expect(detectSystemMail(`${magic.text}\n${invite.text}`)).toBeNull();
		expect(detectSystemMail("Kein Link")).toBeNull();
	});

	it("Anmeldelink: deutsche Vorlage im Layout, Link bleibt drin, Log ohne Link und Adresse", async () => {
		const { ctx, lines } = fakeCtx();
		const out = await systemMessage(magic, "system", { ...ctx, site: { url: SITE } } as never);
		expect(out.to).toBe("person@example.org");
		expect(out.subject).toBe("Dein Anmeldelink für example.com");
		expect(out.html).toContain("em-card");
		expect(out.html).toContain(`token=${TOKEN}`);
		expect(out.text).toContain(`${SITE}/_emdash/api/auth/magic-link/verify?token=${TOKEN}`);
		expect(JSON.stringify(lines)).not.toContain(TOKEN);
		expect(JSON.stringify(lines)).not.toContain("person@example.org");
	});

	it("Sie-Form aus den Einstellungen", async () => {
		const { ctx, kv } = fakeCtx();
		kv.set(KV_TEMPLATE_SETTINGS, { value: { anrede: "sie" }, revision: "1" });
		const out = await systemMessage(invite, "system", { ...ctx, site: { url: SITE } } as never);
		expect(out.subject).toBe("Einladung zu example.com");
		expect(out.text).toContain("Sie wurden eingeladen");
	});

	it("abgeschaltet oder keine Systemmail: unverändert", async () => {
		const { ctx, kv } = fakeCtx();
		expect(await systemMessage(magic, "emdash-forms", ctx as never)).toBe(magic);
		kv.set(KV_TEMPLATE_SETTINGS, { value: { systemMails: false }, revision: "1" });
		expect(await systemMessage(magic, "system", ctx as never)).toBe(magic);
	});

	it("unbekannte Systemmail wird eingebettet; geschweifte Klammern bleiben Text", async () => {
		const { ctx } = fakeCtx();
		const msg: { to: string; subject: string; text: string; html?: string } = { to: "person@example.org", subject: "Domain geändert", text: "Die Adresse ist jetzt {neu.domain}.\n\nhttps://www.example.com/_emdash/admin/settings\n\n<b>kein HTML</b>" };
		const out = await systemMessage(msg, "system", { ...ctx, site: { url: SITE } } as never);
		expect(out.subject).toBe("Domain geändert");
		expect(out.text).toContain("Die Adresse ist jetzt {neu.domain}.");
		expect(out.text).toContain("Link öffnen: https://www.example.com/_emdash/admin/settings");
		expect(out.html).toContain("&lt;b&gt;kein HTML&lt;/b&gt;");
		expect(embedSystemMail("x", "a\n\nb").content.bloecke).toHaveLength(2);
	});

	it("Fehler beim Rendern: Originalmail, Warnung ohne Inhalt", async () => {
		const { ctx, lines } = fakeCtx();
		const broken = { ...ctx, kv: { get: async () => { throw new Error(`kaputt ${TOKEN}`); } } };
		const out = await systemMessage(magic, "system", broken as never);
		expect(out).toBe(magic);
		expect(lines.some((l) => l.level === "warn")).toBe(true);
		expect(JSON.stringify(lines)).not.toContain(TOKEN);
	});
});

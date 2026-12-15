/**
 * emdash-smtp: Registrierung in astro.config.mjs
 *
 *   import { smtpMailer } from "emdash-smtp";
 *   emdash({ plugins: [smtpMailer()] })
 *
 * Danach unter Einstellungen → E-Mail „smtp-mailer“ als Anbieter wählen und die Zugangsdaten unter
 * „SMTP-Versand“ eintragen (oder die SMTP_*-Secrets setzen). Versand für andere Plugins: `emdash-smtp/server`.
 * Einbau siehe EINBAU.md.
 */
import type { PluginDescriptor } from "emdash";
import { ADMIN_PAGES, CAPABILITIES, PLUGIN_ID, VERSION } from "./meta";

export function smtpMailer(): PluginDescriptor {
	return {
		id: PLUGIN_ID,
		displayName: "SMTP-Versand",
		description: "Versendet E-Mails über einen eigenen SMTP-Server, mit Testmail und Anhängen für andere Plugins.",
		version: VERSION,
		entrypoint: "emdash-smtp/plugin",
		adminEntry: "emdash-smtp/admin",
		adminPages: ADMIN_PAGES.map((p) => ({ ...p })),
		format: "native",
		capabilities: [...CAPABILITIES],
		storage: { log: { indexes: ["at", "action"] } },
	} as PluginDescriptor;
}

export default smtpMailer;

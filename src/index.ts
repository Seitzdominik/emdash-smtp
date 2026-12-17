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
import { ADMIN_PAGES, CAPABILITIES, FIELD_WIDGETS, PLUGIN_ID, VERSION } from "./meta";
import type { MailManifest } from "./templates/types";

export type { MailManifest, MailContent, Block, Span } from "./templates/types";

export interface SmtpMailerOptions {
	/**
	 * Mail-Vorlagen anderer Plugins (reine Daten), z. B.
	 *   import { commerceEmails } from "emdash-commerce/emails";
	 *   smtpMailer({ templates: [...commerceEmails] })
	 */
	templates?: readonly MailManifest[];
}

export function smtpMailer(options: SmtpMailerOptions = {}): PluginDescriptor {
	return {
		id: PLUGIN_ID,
		displayName: "SMTP-Versand",
		description: "Versendet E-Mails über einen eigenen SMTP-Server, mit Testmail und Anhängen für andere Plugins.",
		version: VERSION,
		entrypoint: "emdash-smtp/plugin",
		adminEntry: "emdash-smtp/admin",
		adminPages: ADMIN_PAGES.map((p) => ({ ...p })),
		fieldWidgets: FIELD_WIDGETS.map((w) => ({ ...w, fieldTypes: [...w.fieldTypes] })),
		format: "native",
		capabilities: [...CAPABILITIES],
		storage: { log: { indexes: ["at", "action"] }, versions: { indexes: ["key", "version", ["key", "version"]] } },
		// EmDash übergibt options als JSON an createPlugin() (nur reine Daten)
		options: { templates: JSON.parse(JSON.stringify(options.templates ?? [])) },
	} as PluginDescriptor;
}

export default smtpMailer;

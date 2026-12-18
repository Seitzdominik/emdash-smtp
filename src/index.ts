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
import { ADMIN_PAGES, CAPABILITIES, FIELD_WIDGETS, PLUGIN_ID, STORAGE, VERSION } from "./meta";
import type { MailManifest, MailTrigger } from "./templates/types";

export type { MailManifest, MailContent, MailTrigger, Block, Span } from "./templates/types";

export interface SmtpMailerOptions {
	/**
	 * Mail-Vorlagen anderer Plugins (reine Daten), z. B.
	 *   import { commerceEmails } from "emdash-commerce/emails";
	 *   smtpMailer({ templates: [...commerceEmails] })
	 */
	templates?: readonly MailManifest[];
	/**
	 * Auslöser für Produktmails (ab 0.3.0), z. B.
	 *   import { commerceTriggers } from "emdash-commerce/emails";
	 *   smtpMailer({ templates: [...commerceEmails], triggers: [...commerceTriggers] })
	 */
	triggers?: readonly MailTrigger[];
	/**
	 * Abmeldeseite der Website (ab 0.3.2), z. B. "/abmelden". Dann meldet der Link in Werbemails nicht schon beim
	 * Aufruf ab (Link-Scanner), sondern führt auf diese Seite mit einem Knopf. Vorlage: vorlagen/src/pages/abmelden.astro.
	 * Ohne Angabe meldet der Link wie bisher direkt ab. Die Ein-Klick-Abmeldung im Mailprogramm gilt immer.
	 */
	unsubscribePage?: string;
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
		storage: JSON.parse(JSON.stringify(STORAGE)),
		// EmDash übergibt options als JSON an createPlugin() (nur reine Daten)
		options: { templates: JSON.parse(JSON.stringify(options.templates ?? [])), triggers: JSON.parse(JSON.stringify(options.triggers ?? [])), ...(options.unsubscribePage !== undefined ? { unsubscribePage: String(options.unsubscribePage) } : {}) },
	} as PluginDescriptor;
}

export default smtpMailer;

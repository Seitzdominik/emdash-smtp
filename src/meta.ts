/** Gemeinsame Kennung für Descriptor (astro.config) und Plugin (Worker). Version = package.json (Test prüft das). */

/**
 * Plugin-ID bleibt „smtp-mailer“ wie bei der Kopie in den Projekten (src/plugins/smtp-mailer). EmDash merkt sich
 * unter Einstellungen → E-Mail die ID des gewählten Anbieters; mit derselben ID bleibt die Auswahl erhalten.
 */
export const PLUGIN_ID = "smtp-mailer";
export const VERSION = "0.2.3";

/** Nur der E-Mail-Transport. Speicher (Protokoll) braucht keine Capability. */
export const CAPABILITIES = ["hooks.email-transport:register"] as const;

/** Admin-Seiten: im Descriptor (adminPages) und im Plugin (admin.pages) gleich, sonst fehlt die Seitenleiste. */
/** Feld-Widgets (im Schema: widget "smtp-mailer:emails") */
export const FIELD_WIDGETS = [{ name: "emails", label: "E-Mails (Bestellbestätigung)", fieldTypes: ["json"] }] as const;

export const ADMIN_PAGES = [
	{ path: "/", label: "SMTP-Versand", icon: "envelope-simple" },
	{ path: "/mails", label: "E-Mails", icon: "envelope-open" },
] as const;

/**
 * Zugangsdaten aus dem Admin: Plugin-Einstellung „smtp“ (ctx.kv "settings:smtp"). Bewusst nicht im
 * settingsSchema, damit EmDash sie weder im automatischen Einstellungsformular noch über
 * /_emdash/api/admin/plugins/smtp-mailer/settings ausgibt. Der /server-Export liest sie mit getPluginSetting().
 */
export const SETTING_KEY = "smtp";
export const KV_CONFIG_KEY = `settings:${SETTING_KEY}`;

/** emdash-secrets: eigenes Salt und eigener Zweck (nicht die Werte von Commerce). */
export const CRYPTO_SALT = "emdash-smtp";
export const CRYPTO_PURPOSE = "smtp:password";

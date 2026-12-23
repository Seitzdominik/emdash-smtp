/** Gemeinsame Kennung für Descriptor (astro.config) und Plugin (Worker). Version = package.json (Test prüft das). */

/**
 * Plugin-ID bleibt „smtp-mailer“ wie bei der Kopie in den Projekten (src/plugins/smtp-mailer). EmDash merkt sich
 * unter Einstellungen → E-Mail die ID des gewählten Anbieters; mit derselben ID bleibt die Auswahl erhalten.
 */
export const PLUGIN_ID = "smtp-mailer";
export const VERSION = "0.5.10";

/** Nur der E-Mail-Transport. Speicher (Protokoll) braucht keine Capability. */
/** content:read ab 0.3.0: Der Versandlauf liest beim Senden die aktuellen Texte der Produktmail am Produkt. */
export const CAPABILITIES = ["hooks.email-transport:register", "content:read"] as const;

/** Admin-Seiten: im Descriptor (adminPages) und im Plugin (admin.pages) gleich, sonst fehlt die Seitenleiste. */
/** Feld-Widgets (im Schema: widget "smtp-mailer:emails") */
export const FIELD_WIDGETS = [{ name: "emails", label: "E-Mails (Bestellbestätigung)", fieldTypes: ["json"] }] as const;

/**
 * Ab 0.4.0 ein Eintrag (UI-Leitfaden §1); die Bereiche stehen in der Navigation der Seite. Die Seiten /mails und
 * /geplant bleiben im Admin-Export registriert (alte Links), stehen aber nicht mehr in der Seitenleiste.
 */
export const ADMIN_PAGES = [{ path: "/", label: "E-Mails", icon: "envelope-simple" }] as const;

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

/**
 * Speicher des Plugins (Descriptor und Plugin gleich). queue/queueGroups/optout ab 0.3.0; queue/store.ts öffnet
 * sie mit denselben Indizes auch aus anderen Plugins.
 */
export const STORAGE = {
	log: { indexes: ["at", "action"] },
	versions: { indexes: ["key", "version", ["key", "version"]] },
	queue: { indexes: ["status", "sendAt", "productId", "mailId", "purgeAt", "createdAt", "claimedAt", ["status", "sendAt"]] },
	queueGroups: { indexes: ["group"] },
	/** Tageszähler fürs Dashboard (ab 0.4.0): Tag, Mail-ID, Anzahl; keine Empfänger */
	stats: { indexes: ["day", "mailId", "purgeAt"] },
	optout: { indexes: ["at"] },
} as const;

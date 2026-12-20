/**
 * Art einer Mail für Icon und Gruppierung im Admin (ab 0.4.0).
 *
 * Feste Zuordnung über die Mail-ID; unbekannte IDs bekommen keine Art (neutrales Icon „Mail“). Gleiche Arten in
 * allen Plugins, damit die Icons überall gleich sind. Ein Feld `art` im Manifest ist für später vorgesehen
 * (PLAN.md), bis dahin kommt eine neue Mail hier in die Tabelle.
 */

export const MAIL_ARTEN = {
	bestaetigung: "Bestätigung",
	rechnung: "Rechnung & Beleg",
	erinnerung: "Erinnerung",
	zugang: "Zugang",
	werbung: "Werbung",
	konto: "Konto & Anmeldung",
	hinweis: "Hinweis",
} as const;
export type MailArt = keyof typeof MAIL_ARTEN;

/** Alle Mails von Commerce (`COMMERCE_MAIL_IDS`, Stand 0.13.1), EmDash und die Mustermail; Kurse hat noch keine eigenen */
export const ART_BY_ID: Readonly<Record<string, MailArt>> = {
	"commerce.cancellation-confirmation": "bestaetigung",
	"commerce.contract-active": "bestaetigung",
	"commerce.contract-change": "bestaetigung",
	"commerce.order-canceled": "bestaetigung",
	"commerce.order-confirmation": "bestaetigung",
	"commerce.payment-received": "bestaetigung",
	"commerce.refund": "bestaetigung",
	"commerce.return-refund": "bestaetigung",
	"commerce.shipped": "bestaetigung",
	"commerce.withdrawal-confirmation": "bestaetigung",
	"commerce.contract-invoice": "rechnung",
	"commerce.invoice": "rechnung",
	"commerce.receipt": "rechnung",
	"commerce.contract-prenotice": "erinnerung",
	"commerce.dunning-1": "erinnerung",
	"commerce.dunning-2": "erinnerung",
	"commerce.payment-failed": "erinnerung",
	"commerce.payment-reminder": "erinnerung",
	"commerce.renewal": "erinnerung",
	"commerce.access-ended": "zugang",
	"commerce.contract-invite": "konto",
	"commerce.login-link": "konto",
	"commerce.amount-change": "hinweis",
	"commerce.chargeback": "hinweis",
	"commerce.live-key-changed": "hinweis",
	"commerce.shipping-delay": "hinweis",
	"commerce.shop-notice": "hinweis",
	"commerce.withdrawal-notice": "hinweis",
	"emdash.invite": "konto",
	"emdash.login-link": "konto",
	"emdash.signup": "konto",
	"smtp.muster": "hinweis",
};

export function mailArtOf(id: string): MailArt | null {
	return Object.hasOwn(ART_BY_ID, id) ? ART_BY_ID[id]! : null;
}

/** Überschrift der Herkunft in der Mail-Liste */
export function herkunftOf(plugin: string): { key: string; label: string; order: number } {
	// Paketname („emdash-commerce“) und Plugin-Name („commerce“) landen in derselben Gruppe
	const name = plugin.replace(/^emdash-(?=.)/, "");
	switch (name) {
		case "commerce":
			return { key: name, label: "Shop", order: 1 };
		case "kurse":
			return { key: name, label: "Kurse", order: 2 };
		case "emdash":
			return { key: name, label: "Konto & System", order: 9 };
		default:
			return { key: name, label: name ? name.charAt(0).toUpperCase() + name.slice(1) : "Weitere", order: 5 };
	}
}

/**
 * Art einer Mail für Icon und Herkunft im Admin (ab 0.4.0).
 *
 * Reihenfolge: Feld `art` aus der Mail-Definition → feste Zuordnung über die ID (Mails von Commerce, Kurse und EmDash,
 * die das Feld noch nicht setzen) → Muster in der ID → keine Art (neutrales Icon). Ein ungültiger Wert im Feld gilt
 * als nicht gesetzt; die Mail wird deshalb nie abgelehnt.
 */
import { isMailArt, type MailArt } from "./types";

/** Alle Mails ohne Feld `art`: Commerce (`COMMERCE_MAIL_IDS`, Stand 0.23.1), EmDash, Mustermail. Kurse hat noch keine eigenen. */
export const ART_BY_ID: Readonly<Record<string, MailArt>> = {
	"commerce.cancellation-confirmation": "bestaetigung",
	"commerce.contract-active": "bestaetigung",
	"commerce.contract-change": "bestaetigung",
	"commerce.contract-private-active": "bestaetigung",
	"commerce.contract-withdrawn": "bestaetigung",
	"commerce.lead-confirm": "bestaetigung",
	"commerce.order-canceled": "bestaetigung",
	"commerce.order-confirmation": "bestaetigung",
	"commerce.part-refund": "bestaetigung",
	"commerce.payment-received": "bestaetigung",
	"commerce.refund": "bestaetigung",
	"commerce.return-refund": "bestaetigung",
	"commerce.shipped": "bestaetigung",
	"commerce.withdrawal-confirmation": "bestaetigung",
	"commerce.contract-invoice": "rechnung",
	"commerce.invoice": "rechnung",
	"commerce.invoice-canceled": "rechnung",
	"commerce.receipt": "rechnung",
	"commerce.contract-prenotice": "erinnerung",
	"commerce.dunning-1": "erinnerung",
	"commerce.dunning-2": "erinnerung",
	"commerce.lead-reminder": "erinnerung",
	"commerce.payment-failed": "erinnerung",
	"commerce.payment-reminder": "erinnerung",
	"commerce.renewal": "erinnerung",
	"commerce.access-ended": "zugang",
	"commerce.access-granted": "zugang",
	"commerce.contract-invite": "konto",
	"commerce.contract-private-invite": "konto",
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

const PATTERNS: [RegExp, MailArt][] = [
	[/invoice|rechnung|receipt|beleg/, "rechnung"],
	[/remind|erinner|prenotice|inactive|failed|overdue/, "erinnerung"],
	[/login|signup|invite|password|konto|account/, "konto"],
	[/access|zugang|unlock/, "zugang"],
	[/newsletter|werbung|promo/, "werbung"],
	[/confirm|bestaet|receipt/, "bestaetigung"],
	[/notice|hinweis|info/, "hinweis"],
];

export function mailArtOf(id: string, art?: unknown): MailArt | null {
	if (isMailArt(art)) return art;
	const known = Object.hasOwn(ART_BY_ID, id) ? ART_BY_ID[id] : undefined;
	if (known) return known;
	const name = id.slice(id.indexOf(".") + 1);
	return PATTERNS.find(([re]) => re.test(name))?.[1] ?? null;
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

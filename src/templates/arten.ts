/**
 * Art einer Mail für Icon und Herkunft im Admin (ab 0.4.0).
 *
 * Reihenfolge: Feld `art` aus der Mail-Definition → feste Zuordnung über die ID (Mails von Commerce, Kurse und EmDash,
 * die das Feld noch nicht setzen) → Muster in der ID → keine Art (neutrales Icon). Ein ungültiger Wert im Feld gilt
 * als nicht gesetzt; die Mail wird deshalb nie abgelehnt.
 */
import { isMailArt, type MailArt } from "./types";

/** Bekannte Mails ohne Feld `art` (Stand 20.12.2026) */
export const ART_BY_ID: Readonly<Record<string, MailArt>> = {
	"commerce.order-confirmation": "bestaetigung",
	"commerce.order-canceled": "bestaetigung",
	"commerce.payment-received": "bestaetigung",
	"commerce.shipped": "bestaetigung",
	"commerce.refund": "bestaetigung",
	"commerce.return-refund": "bestaetigung",
	"commerce.cancellation-confirmation": "bestaetigung",
	"commerce.withdrawal-confirmation": "bestaetigung",
	"commerce.contract-active": "bestaetigung",
	"commerce.contract-change": "bestaetigung",
	"commerce.subscription-renewed": "bestaetigung",
	"commerce.invoice": "rechnung",
	"commerce.receipt": "rechnung",
	"commerce.contract-invoice": "rechnung",
	"commerce.payment-failed": "erinnerung",
	"commerce.contract-prenotice": "erinnerung",
	"commerce.renewal": "erinnerung",
	"commerce.access-ended": "zugang",
	"commerce.subscription-ended": "zugang",
	"commerce.login-link": "konto",
	"commerce.contract-invite": "konto",
	"commerce.amount-change": "hinweis",
	"commerce.chargeback": "hinweis",
	"commerce.live-key-changed": "hinweis",
	"commerce.shipping-delay": "hinweis",
	"commerce.shop-notice": "hinweis",
	"commerce.withdrawal-notice": "hinweis",
	"kurse.course-started": "zugang",
	"kurse.lesson-unlocked": "zugang",
	"kurse.inactive": "erinnerung",
	"kurse.module-completed": "hinweis",
	"kurse.course-completed": "hinweis",
	"emdash.invite": "konto",
	"emdash.login-link": "konto",
	"emdash.signup": "konto",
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
	const known = ART_BY_ID[id];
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

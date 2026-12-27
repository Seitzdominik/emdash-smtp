/**
 * Unterkategorien der Mail-Liste im Admin (ab 0.4.0), damit große Gruppen wie „Shop“ (36 Mails) nicht am Stück
 * stehen. Reihenfolge: Feld `gruppe` aus der Mail-Definition (freier kurzer Text) → Tabelle nach Mail-ID → keine
 * (Mail steht unter „Weitere“). Ein ungültiger Wert gilt als nicht gesetzt, die Mail wird nie abgelehnt.
 * Bekannte Unterkategorien stehen in der Reihenfolge von `SUBGROUPS`, eigene danach.
 */

export const SUBGROUPS = ["Allgemein", "Abos & Raten", "Verträge", "Zahlungen & Mahnungen", "Widerruf & Kündigung", "An Shop & Buchhaltung"] as const;
export type Subgroup = (typeof SUBGROUPS)[number];

/** Alle 36 Mails von Commerce (`COMMERCE_MAIL_IDS`, Stand 0.23.1). Neue Shop-Mails hier und in arten.ts ergänzen. */
export const SUBGROUP_BY_ID: Readonly<Record<string, Subgroup>> = {
	"commerce.order-confirmation": "Allgemein",
	"commerce.login-link": "Allgemein",
	"commerce.invoice": "Allgemein",
	"commerce.refund": "Allgemein",
	"commerce.shipped": "Allgemein",
	"commerce.order-canceled": "Allgemein",
	"commerce.shipping-delay": "Allgemein",
	"commerce.return-refund": "Allgemein",
	"commerce.part-refund": "Allgemein",
	"commerce.invoice-canceled": "Allgemein",
	"commerce.access-granted": "Allgemein",
	"commerce.lead-confirm": "Allgemein",
	"commerce.lead-reminder": "Allgemein",
	"commerce.renewal": "Abos & Raten",
	"commerce.payment-failed": "Abos & Raten",
	"commerce.amount-change": "Abos & Raten",
	"commerce.access-ended": "Abos & Raten",
	"commerce.contract-invite": "Verträge",
	"commerce.contract-active": "Verträge",
	"commerce.contract-invoice": "Verträge",
	"commerce.contract-prenotice": "Verträge",
	"commerce.contract-change": "Verträge",
	"commerce.contract-private-invite": "Verträge",
	"commerce.contract-private-active": "Verträge",
	"commerce.contract-withdrawn": "Verträge",
	"commerce.payment-received": "Zahlungen & Mahnungen",
	"commerce.payment-reminder": "Zahlungen & Mahnungen",
	"commerce.dunning-1": "Zahlungen & Mahnungen",
	"commerce.dunning-2": "Zahlungen & Mahnungen",
	"commerce.chargeback": "Zahlungen & Mahnungen",
	"commerce.withdrawal-confirmation": "Widerruf & Kündigung",
	"commerce.cancellation-confirmation": "Widerruf & Kündigung",
	"commerce.receipt": "An Shop & Buchhaltung",
	"commerce.live-key-changed": "An Shop & Buchhaltung",
	"commerce.withdrawal-notice": "An Shop & Buchhaltung",
	"commerce.shop-notice": "An Shop & Buchhaltung",
};

export const SUBGROUP_MAX = 40;

export function subgroupOf(id: string, gruppe?: unknown): string | null {
	if (typeof gruppe === "string") {
		const g = gruppe.replace(/\s+/g, " ").trim();
		if (g && g.length <= SUBGROUP_MAX) return g;
	}
	return Object.hasOwn(SUBGROUP_BY_ID, id) ? SUBGROUP_BY_ID[id]! : null;
}

/** Sortierschlüssel: bekannte Unterkategorien in fester Reihenfolge, dann unbekannte, Mails ohne Unterkategorie zuletzt */
export function subgroupOrder(s: string | null): number {
	if (s === null) return SUBGROUPS.length + 1;
	const i = SUBGROUPS.indexOf(s as Subgroup);
	return i === -1 ? SUBGROUPS.length : i;
}

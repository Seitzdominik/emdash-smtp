/** Gemeinsame Testdaten: Marke, Einstellungen und ein Manifest in der Form, die emdash-commerce liefert */
import { neutralBrand, type MailBrand } from "../templates/brand";
import type { MailManifest } from "../templates/types";

export const BRAND: MailBrand = {
	...neutralBrand("Muster-Shop", "https://shop.example"),
	logo: { url: "https://shop.example/logo.png", alt: "Muster-Shop", width: 160, height: 40 },
	logoDark: { url: "https://shop.example/logo-dark.png", alt: "Muster-Shop", width: 160, height: 40 },
	footer: ["Muster GmbH", "Musterstraße 1, 12345 Musterstadt", "Geschäftsführer: Kim Muster", "Registergericht Musterstadt, HRB 123", "USt-IdNr.: DE123456789"],
	undt: (k) => ({ company_name: "Muster GmbH", phone: "+49 123 4567" })[k] ?? "",
	undtKeys: ["company_name", "phone"],
};
export const SETTINGS = { v: 1, anrede: "du", logo: "left", background: "light", updatedAt: null, updatedBy: null };

/** Kleines Manifest in der Form, die emdash-commerce liefert */
export const ORDER: MailManifest = {
	id: "commerce.order-confirmation",
	plugin: "emdash-commerce",
	version: "commerce-0.6.1",
	titel: "Bestellbestätigung",
	beschreibung: "Nach der Zahlung",
	empfaenger: "kunde",
	anhaenge: ["Rechnung (PDF)"],
	variablen: [
		{ name: "shop.absender", beschreibung: "Absender", beispiel: "Muster GmbH" },
		{ name: "kunde.vorname", beschreibung: "Vorname", beispiel: "Kim" },
		{ name: "bestellung.nummer", beschreibung: "Nummer", beispiel: "2026-00042" },
		{ name: "bestellung.gesamt", beschreibung: "Gesamt", beispiel: "119,00 €" },
		{ name: "bestellung.steuer", beschreibung: "Steuer", beispiel: ["darin 19 % USt: 19,00 €"] },
		{ name: "bestellung.positionen", beschreibung: "Positionen", felder: [{ name: "titel", beschreibung: "Titel", beispiel: "Kurs" }, { name: "betrag", beschreibung: "Betrag", beispiel: "119,00 €" }] },
		{ name: "anmeldung.url", beschreibung: "Link", beispiel: "https://shop.example/login?token=x", optional: true, secret: true },
		{ name: "beleg.test", beschreibung: "Test", beispiel: false },
	],
	bausteine: [
		{ name: "bestellung.positionen", titel: "Bestellübersicht", beschreibung: "Positionen", inhalt: { du: [{ type: "items", from: "bestellung.positionen", label: "{.titel}", amount: "{.betrag}", totals: [{ label: "Gesamt", value: "{bestellung.gesamt}", strong: true }] }] } },
		{ name: "anmeldung", titel: "Anmeldelink", beschreibung: "Link", inhalt: { du: [{ type: "button", when: "anmeldung", label: "Anmelden", url: "{anmeldung.url}" }], sie: [{ type: "button", when: "anmeldung", label: "Jetzt anmelden", url: "{anmeldung.url}" }] } },
	],
	standard: {
		du: {
			betreff: "Deine Bestellung {bestellung.nummer}",
			vorschau: "Danke, {kunde.vorname}!",
			bloecke: [
				{ type: "text", when: "kunde.vorname", content: [{ text: "Hallo {kunde.vorname}," }] },
				{ type: "text", when: "!kunde.vorname", content: [{ text: "Hallo," }] },
				{ type: "text", content: [{ text: "danke für deine Bestellung bei " }, { text: "{shop.absender}", bold: true }, { text: "." }] },
				{ type: "required", id: "bestellung.positionen" },
				{ type: "notice", tone: "warning", when: "beleg.test", content: [{ text: "Testbestellung" }] },
				{ type: "required", id: "anmeldung" },
				{ type: "text", content: [{ text: "Fragen? {undt.phone}" }] },
			],
		},
		sie: {
			betreff: "Ihre Bestellung {bestellung.nummer}",
			vorschau: "Vielen Dank!",
			bloecke: [
				{ type: "text", content: [{ text: "Guten Tag," }] },
				{ type: "required", id: "bestellung.positionen" },
				{ type: "required", id: "anmeldung" },
			],
		},
	},
};

export const VARS = {
	shop: { absender: "Muster <GmbH>" },
	kunde: { vorname: "Kim" },
	bestellung: { nummer: "2026-00042", gesamt: "119,00 €", steuer: ["darin 19 % USt: 19,00 €"], positionen: [{ titel: "Kurs <b>A</b>", betrag: "119,00 €" }] },
	anmeldung: { url: "https://shop.example/login?token=abc&x=1" },
	beleg: { test: false },
};

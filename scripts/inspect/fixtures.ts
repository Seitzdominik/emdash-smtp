/**
 * Prüfmails für die Sichtprüfung. Neutrale Musterdaten, keine echten Firmen.
 * Logos liegen öffentlich im Repo (docs/inspect), weil der Testdienst Bilder per https laden muss.
 */
import { darkBrandFrom, neutralBrand, readableOn, type MailBrand } from "../../src/templates/brand";
import { previewTemplate, renderTemplate } from "../../src/templates/api";
import { SAMPLE_ID } from "../../src/templates/sample";
import type { MailManifest, TemplateSettings } from "../../src/templates/types";

const RAW = "https://raw.githubusercontent.com/Seitzdominik/emdash-smtp/main/docs/inspect";

const FOOTER = [
	"Muster Akademie GmbH",
	"Musterstraße 1, 12345 Musterstadt",
	"Geschäftsführung: Kim Muster",
	"Registergericht Musterstadt, HRB 12345",
	"USt-IdNr.: DE123456789",
	"hallo@muster-akademie.example · +49 123 456789",
];

function brand(opts: { brand: string; logo: boolean }): MailBrand {
	const b = neutralBrand("Muster Akademie", "https://muster-akademie.example");
	b.colors = {
		light: { ...b.colors.light, brand: opts.brand, onBrand: readableOn(opts.brand, "#ffffff") },
		dark: { ...b.colors.dark, brand: darkBrandFrom(opts.brand, b.colors.dark.surface), onBrand: readableOn(darkBrandFrom(opts.brand, b.colors.dark.surface), "#ffffff") },
	};
	b.font = { family: "Inter", stack: "'Inter', Arial, Helvetica, sans-serif" };
	b.footer = FOOTER;
	b.undt = (k) => ({ company_name: "Muster Akademie GmbH", phone: "+49 123 456789", email: "hallo@muster-akademie.example" })[k] ?? "";
	b.undtKeys = ["company_name", "phone", "email"];
	if (opts.logo) {
		b.logo = { url: `${RAW}/logo-light.png`, alt: "Muster Akademie", width: 240, height: 60 };
		b.logoDark = { url: `${RAW}/logo-dark.png`, alt: "Muster Akademie", width: 240, height: 60 };
	}
	return b;
}

const settings = (s: Partial<TemplateSettings>): TemplateSettings => ({ v: 1, anrede: "du", logo: "left", background: "light", updatedAt: null, updatedBy: null, ...s });

/** Bestellbestätigung in der Form, die emdash-commerce liefert (gekürzt), mit langen Titeln */
const ORDER: MailManifest = {
	id: "commerce.order-confirmation",
	plugin: "emdash-commerce",
	version: "inspect",
	titel: "Bestellbestätigung",
	beschreibung: "Nach der Zahlung",
	empfaenger: "kunde",
	anhaenge: ["Rechnung (PDF)"],
	variablen: [
		{ name: "kunde.vorname", beschreibung: "Vorname", beispiel: "Kim" },
		{ name: "bestellung.nummer", beschreibung: "Nummer", beispiel: "2026-00042" },
		{ name: "bestellung.gesamt", beschreibung: "Gesamt", beispiel: "1.428,00 €" },
		{ name: "bestellung.steuer", beschreibung: "Steuer", beispiel: ["darin 19 % USt: 228,00 €"] },
		{
			name: "bestellung.positionen",
			beschreibung: "Positionen",
			felder: [
				{ name: "titel", beschreibung: "Titel", beispiel: "Onlinekurs" },
				{ name: "detail", beschreibung: "Detail", beispiel: "" },
				{ name: "betrag", beschreibung: "Betrag", beispiel: "0,00 €" },
			],
		},
		{ name: "anmeldung.url", beschreibung: "Link", beispiel: "https://muster-akademie.example/konto/anmelden?token=beispiel", optional: true },
	],
	bausteine: [
		{
			name: "bestellung.positionen",
			titel: "Bestellübersicht",
			beschreibung: "Positionen",
			inhalt: {
				du: [
					{
						type: "items",
						from: "bestellung.positionen",
						label: "{.titel}",
						detail: "{.detail}",
						amount: "{.betrag}",
						totals: [
							{ label: "Gesamt", value: "{bestellung.gesamt}", strong: true },
							{ label: "", value: "{bestellung.steuer}" },
						],
					},
				],
			},
		},
		{ name: "anmeldung", titel: "Anmeldelink", beschreibung: "Link", inhalt: { du: [{ type: "button", when: "anmeldung", label: "Jetzt zum Kurs", url: "{anmeldung.url}" }] } },
	],
	standard: {
		du: {
			betreff: "Deine Bestellung {bestellung.nummer}",
			vorschau: "Danke, {kunde.vorname}! Dein Zugang ist freigeschaltet.",
			bloecke: [
				{ type: "text", content: [{ text: "Hallo {kunde.vorname}," }] },
				{ type: "text", content: [{ text: "danke für deine Bestellung. Die Rechnung hängt als PDF an." }] },
				{ type: "required", id: "bestellung.positionen" },
				{ type: "notice", tone: "success", content: [{ text: "Dein Zugang ist sofort freigeschaltet." }] },
				{ type: "required", id: "anmeldung" },
				{ type: "text", content: [{ text: "Fragen? Ruf an unter {undt.phone} oder antworte auf diese Mail." }] },
			],
		},
		sie: { betreff: "Ihre Bestellung {bestellung.nummer}", vorschau: "Vielen Dank!", bloecke: [{ type: "required", id: "bestellung.positionen" }, { type: "required", id: "anmeldung" }] },
	},
};

const ORDER_VARS = {
	kunde: { vorname: "Kim" },
	bestellung: {
		nummer: "2026-00042",
		gesamt: "1.428,00 €",
		steuer: ["darin 19 % USt: 228,00 €"],
		positionen: [
			{ titel: "Onlinekurs Fotografie für Fortgeschrittene: Licht, Komposition und Bildbearbeitung", detail: "Ratenzahlung, 3 × 400,00 €", betrag: "1.200,00 €" },
			{ titel: "Workbook (PDF)", detail: "", betrag: "228,00 €" },
		],
	},
	anmeldung: { url: "https://muster-akademie.example/konto/anmelden?token=beispiel" },
};

export interface Fixture {
	name: string;
	render: () => ReturnType<typeof renderTemplate>;
}

export const FIXTURES: Fixture[] = [
	{ name: "muster-du-hell", render: () => previewTemplate(SAMPLE_ID, { brand: brand({ brand: "#1f4fd1", logo: true }), settings: settings({}), anrede: "du" }) },
	{ name: "muster-sie-getoent", render: () => previewTemplate(SAMPLE_ID, { brand: brand({ brand: "#1f4fd1", logo: true }), settings: settings({ anrede: "sie", logo: "center", background: "tinted" }), anrede: "sie" }) },
	{ name: "bestellung-gelb", render: () => renderTemplate(ORDER.id, ORDER_VARS, { manifest: ORDER, brand: brand({ brand: "#f5c518", logo: false }), settings: settings({}), anrede: "du" }) },
];

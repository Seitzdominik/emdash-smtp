/**
 * Mustermail mit allen Bausteinen: für die Layout-Vorschau im Admin und die Sichtprüfung im Testdienst.
 * Wird nie von selbst verschickt. `muster.bild` füllt die Vorschau mit dem Logo der Website.
 */
import type { Block, MailManifest } from "./types";

const POSITIONEN = "bestellung.positionen";

const uebersicht = (du: boolean): Block[] => [
	{
		type: "items",
		from: POSITIONEN,
		label: "{.menge} × {.titel}",
		detail: "{.preisoption}",
		amount: "{.betrag}",
		totals: [
			{ label: "Gesamt", value: "{bestellung.gesamt}", strong: true },
			{ label: "", value: "{bestellung.steuer}" },
		],
	},
	{ type: "text", content: [{ text: du ? "Bestellnummer: " : "Bestellnummer: " }, { text: "{bestellung.nummer}", bold: true }] },
];

const anmeldung = (du: boolean): Block[] => [
	{ type: "button", label: du ? "Zum Kundenkonto anmelden" : "Zum Kundenkonto anmelden", url: "{anmeldung.url}" },
	{ type: "text", content: [{ text: du ? "Der Link gilt {anmeldung.gueltigkeit} und lässt sich nur einmal nutzen." : "Der Link gilt {anmeldung.gueltigkeit} und lässt sich nur einmal nutzen." }] },
];

function content(du: boolean): Block[] {
	return [
		{ type: "text", when: "kunde.vorname", content: [{ text: du ? "Hallo {kunde.vorname}," : "Guten Tag {kunde.vorname}," }] },
		{ type: "text", when: "!kunde.vorname", content: [{ text: du ? "Hallo," : "Guten Tag," }] },
		{
			type: "text",
			content: [
				{ text: du ? "diese Mustermail zeigt alle Bausteine im Layout von " : "diese Mustermail zeigt alle Bausteine im Layout von " },
				{ text: "{seite.name}", bold: true },
				{ text: du ? ". Ein Link sieht so aus: " : ". Ein Link sieht so aus: " },
				{ text: du ? "zur Website" : "zur Website", link: "{seite.url}" },
				{ text: "." },
			],
		},
		{ type: "required", id: POSITIONEN },
		{ type: "list", items: [[{ text: "Erster Punkt einer Liste" }], [{ text: "Zweiter Punkt mit " }, { text: "fettem Text", bold: true }], [{ text: "Dritter Punkt" }]] },
		{ type: "notice", tone: "info", content: [{ text: du ? "Hinweisbox (Info): Wichtiges, das du nicht übersehen sollst." : "Hinweisbox (Info): Wichtiges, das Sie nicht übersehen sollten." }] },
		{ type: "notice", tone: "success", content: [{ text: du ? "Hinweisbox (Erfolg): Alles erledigt." : "Hinweisbox (Erfolg): Alles erledigt." }] },
		{ type: "notice", tone: "warning", content: [{ text: du ? "Hinweisbox (Warnung): Bitte beachte die Frist." : "Hinweisbox (Warnung): Bitte beachten Sie die Frist." }] },
		{
			type: "steps",
			items: [
				{ title: du ? "Konto öffnen" : "Konto öffnen", content: [{ text: du ? "Mit dem Button unten meldest du dich an." : "Mit dem Button unten melden Sie sich an." }] },
				{ title: du ? "Kurs starten" : "Kurs starten", content: [{ text: du ? "Unter „Meine Kurse“ findest du alle Inhalte." : "Unter „Meine Kurse“ finden Sie alle Inhalte." }] },
				{ title: du ? "Fragen stellen" : "Fragen stellen", content: [{ text: du ? "Antworte einfach auf diese Mail." : "Antworten Sie einfach auf diese Mail." }] },
			],
		},
		{ type: "required", id: "anmeldung" },
		{ type: "image", when: "muster.bild", src: "{muster.bild}", alt: "Beispielbild (Logo der Website)", width: 240 },
		{ type: "video", when: "muster.bild", url: "{seite.url}", thumbnail: "{muster.bild}", title: du ? "Video: Willkommen im Kurs" : "Video: Willkommen im Kurs" },
		{ type: "divider" },
		{ type: "text", content: [{ text: du ? "Viele Grüße\n{seite.name}" : "Mit freundlichen Grüßen\n{seite.name}" }] },
	];
}

export const SAMPLE_ID = "smtp.muster";

export const SAMPLE_MANIFEST: MailManifest = {
	id: SAMPLE_ID,
	plugin: "smtp-mailer",
	version: "smtp-0.2.0",
	titel: "Mustermail (Layout)",
	beschreibung: "Zeigt alle Bausteine im Layout. Für Vorschau und Sichtprüfung, wird nie von selbst verschickt.",
	empfaenger: "kunde",
	anhaenge: [],
	variablen: [
		{ name: "kunde.vorname", beschreibung: "Vorname", beispiel: "Kim" },
		{ name: "bestellung.nummer", beschreibung: "Bestellnummer", beispiel: "2026-00042" },
		{ name: "bestellung.gesamt", beschreibung: "Gesamtbetrag", beispiel: "119,00 €" },
		{ name: "bestellung.steuer", beschreibung: "Steuerzeilen", beispiel: ["darin 19 % USt: 19,00 €"] },
		{
			name: POSITIONEN,
			beschreibung: "Positionen",
			felder: [
				{ name: "menge", beschreibung: "Menge", beispiel: "1" },
				{ name: "titel", beschreibung: "Produkt", beispiel: "Onlinekurs Grundlagen" },
				{ name: "preisoption", beschreibung: "Preisoption", beispiel: "Einmalzahlung" },
				{ name: "betrag", beschreibung: "Betrag", beispiel: "119,00 €" },
			],
		},
		{ name: "anmeldung.url", beschreibung: "Anmeldelink", beispiel: "https://www.example.com/konto/anmelden", optional: true },
		{ name: "anmeldung.gueltigkeit", beschreibung: "Gültigkeit", beispiel: "24 Stunden", optional: true },
		{ name: "muster.bild", beschreibung: "Beispielbild (Logo der Website)", beispiel: "" },
	],
	bausteine: [
		{ name: POSITIONEN, titel: "Bestellübersicht", beschreibung: "Positionen mit Gesamtbetrag", inhalt: { du: uebersicht(true), sie: uebersicht(false) } },
		{ name: "anmeldung", titel: "Anmeldelink", beschreibung: "Button zum Kundenkonto", inhalt: { du: anmeldung(true), sie: anmeldung(false) } },
	],
	standard: {
		du: { betreff: "Mustermail: Layout von {seite.name}", vorschau: "So sehen Mails von {seite.name} aus.", bloecke: content(true) },
		sie: { betreff: "Mustermail: Layout von {seite.name}", vorschau: "So sehen Mails von {seite.name} aus.", bloecke: content(false) },
	},
};

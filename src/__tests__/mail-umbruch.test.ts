// @vitest-environment happy-dom
/**
 * Umbruch am schmalen Handy (layout-3), über alle registrierten Vorlagen: Neben Beträgen darf kein normales Wort
 * mitten drin umbrechen, Beträge bleiben ganz, nur überlange Zeichenketten sind freigegeben. Ohne Browser geprüft:
 * erlaubte Umbruchstellen je Spalte und die geschätzte Mindestbreite bei 320 px.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { listManifests, registerManifests } from "../templates/registry";
import { LONG_WORD, renderMail } from "../templates/render";
import type { MailManifest } from "../templates/types";
import { exampleVars } from "../templates/vars";
import { BRAND, ORDER } from "./fixtures";

const LONG = "kontakt.verwaltung.beispielhausen@verwaltungsgesellschaft.example";
/** Vertrag wie in Commerce: Beträge mit Zusatz, dazu lange Adresse und Beträge im Fließtext */
const CONTRACT: MailManifest = {
	...ORDER,
	id: "commerce.contract-test",
	variablen: [
		{ name: "vertrag.netto", beschreibung: "Summe", beispiel: "1.200,00 € zzgl. USt. monatlich" },
		{ name: "vertrag.positionen", beschreibung: "Positionen", felder: [{ name: "titel", beschreibung: "Titel", beispiel: "1 × Website-Betreuung" }, { name: "einzelpreis", beschreibung: "Preis", beispiel: `je 1.200,00 € ${LONG}` }, { name: "betrag", beschreibung: "Betrag", beispiel: "1.200,00 € zzgl. USt. monatlich" }] },
	],
	bausteine: [
		{
			name: "vertrag",
			titel: "Vertrag",
			beschreibung: "Positionen",
			inhalt: {
				du: [{ type: "items", from: "vertrag.positionen", label: "{.titel}", detail: "{.einzelpreis}", amount: "{.betrag}", totals: [{ label: "Zwischensumme", value: "{vertrag.netto}", strong: true }, { label: "", value: "{vertrag.netto}" }] }],
				sie: [{ type: "items", from: "vertrag.positionen", label: "{.titel}", detail: "{.einzelpreis}" }],
			},
		},
	],
	standard: {
		du: { betreff: "Vertrag", vorschau: "", bloecke: [{ type: "text", content: [{ text: "Wir buchen {vertrag.netto} ab." }] }, { type: "required", id: "vertrag" }] },
		sie: { betreff: "Vertrag", vorschau: "", bloecke: [{ type: "required", id: "vertrag" }] },
	},
};

const render = (m: MailManifest, anrede: "du" | "sie") => renderMail({ manifest: m, content: (m.standard[anrede] ?? m.standard.du)!, vars: exampleVars(m), brand: BRAND, settings: { logo: "left", background: "light" }, anrede }).html;
const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");
/** Zellen des Bausteins `items`: die einzigen, die den freien Umbruch des Rahmens aufheben */
const cells = (doc: Document) => [...doc.querySelectorAll<HTMLElement>("td")].filter((td) => td.getAttribute("style")?.includes("word-break:normal"));
/** Teile, die nicht umbrechen: Trennung nur an Leerzeichen (nicht am geschützten) und nach Bindestrichen */
const solid = (td: HTMLElement) => {
	const copy = td.cloneNode(true) as HTMLElement;
	for (const span of copy.querySelectorAll('span[style*="word-break:break-word"]')) span.replaceWith(" ");
	for (const br of copy.querySelectorAll("br")) br.replaceWith(" ");
	return (copy.textContent ?? "").split(/[ \n]+|(?<=-)/).map((w) => w.length);
};

beforeEach(() => expect(registerManifests([ORDER, CONTRACT])).toEqual([]));
afterEach(() => void registerManifests([]));

describe("Umbruch neben Beträgen", () => {
	it("alle registrierten Vorlagen: Spalten passen bei 320 px, ohne Wörter zu zerteilen", () => {
		const all = listManifests();
		expect(all.map((m) => m.id)).toEqual(expect.arrayContaining(["smtp.muster", ORDER.id, CONTRACT.id]));
		let rows = 0;
		for (const m of all)
			for (const anrede of ["du", "sie"] as const) {
				const doc = parse(render(m, anrede));
				for (const tr of new Set(cells(doc).map((td) => td.parentElement!))) {
					rows++;
					const tds = [...tr.children] as HTMLElement[];
					expect(tds.reduce((n, td) => n + Number(td.getAttribute("colspan") ?? 1), 0), m.id).toBe(2);
					// 320 px minus Rand der Mail (24) und der Karte (40); 16 px Abstand, höchstens 8 px je Zeichen
					const min = tds.reduce((sum, td) => sum + Math.max(...solid(td)) * 8, 16);
					expect(min, `${m.id}/${anrede}: ${tr.textContent}`).toBeLessThanOrEqual(256);
					for (const td of tds) expect(td.getAttribute("style"), m.id).not.toContain("nowrap");
				}
			}
		expect(rows).toBeGreaterThan(5);
	});

	it("frei umbrechen dürfen dort nur überlange Zeichenketten", () => {
		const doc = parse(render(CONTRACT, "du"));
		const free = cells(doc).flatMap((td) => [...td.querySelectorAll('span[style*="word-break:break-word"]')].map((s) => s.textContent!));
		expect(free).toEqual([LONG]);
		expect(LONG.length).toBeGreaterThan(LONG_WORD);
	});

	it("Zeilen ohne Beschriftung (Steuerzeile) nutzen die ganze Breite", () => {
		const last = cells(parse(render(CONTRACT, "du"))).at(-1)!;
		expect([last.getAttribute("colspan"), last.parentElement!.children.length]).toEqual(["2", 1]);
	});

	it("Zahl und € bleiben zusammen, in Spalten und im Fließtext", () => {
		const text = parse(render(CONTRACT, "du")).querySelector(".em-card")!.textContent!;
		expect(text.match(/1\.200,00\u00a0€/g)).toHaveLength(5);
		expect(text).not.toMatch(/\d €/);
	});
});

import { describe, expect, it } from "vitest";
import { contrast, footerLines, neutralBrand, readableOn, type MailBrand } from "../templates/brand";
import { previewTemplate, renderTemplate, sendTemplateWith } from "../templates/api";
import { getManifest, listManifests, registerManifests } from "../templates/registry";
import { LAYOUT_VERSION, safeUrl } from "../templates/render";
import { SAMPLE_ID, SAMPLE_MANIFEST } from "../templates/sample";
import type { MailManifest } from "../templates/types";
import { validateBlocks, validateContent, validateManifest } from "../templates/validate";
import { checkVars, exampleVars } from "../templates/vars";
import type { Mailer } from "../engine/transport";
import { createSession } from "../engine/transport";

const BRAND: MailBrand = {
	...neutralBrand("Muster-Shop", "https://shop.example"),
	logo: { url: "https://shop.example/logo.png", alt: "Muster-Shop", width: 160, height: 40 },
	logoDark: { url: "https://shop.example/logo-dark.png", alt: "Muster-Shop", width: 160, height: 40 },
	footer: ["Muster GmbH", "Musterstraße 1, 12345 Musterstadt", "Geschäftsführer: Kim Muster", "Registergericht Musterstadt, HRB 123", "USt-IdNr.: DE123456789"],
	undt: (k) => ({ company_name: "Muster GmbH", phone: "+49 123 4567" })[k] ?? "",
	undtKeys: ["company_name", "phone"],
};
const SETTINGS = { v: 1, anrede: "du", logo: "left", background: "light", updatedAt: null, updatedBy: null };

/** Kleines Manifest in der Form, die emdash-commerce liefert */
const ORDER: MailManifest = {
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
		{ name: "anmeldung.url", beschreibung: "Link", beispiel: "https://shop.example/login?token=x", optional: true },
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

const VARS = {
	shop: { absender: "Muster <GmbH>" },
	kunde: { vorname: "Kim" },
	bestellung: { nummer: "2026-00042", gesamt: "119,00 €", steuer: ["darin 19 % USt: 19,00 €"], positionen: [{ titel: "Kurs <b>A</b>", betrag: "119,00 €" }] },
	anmeldung: { url: "https://shop.example/login?token=abc&x=1" },
	beleg: { test: false },
};

describe("Manifeste", () => {
	it("Mustermail und Commerce-Form sind gültig", () => {
		expect(validateManifest(SAMPLE_MANIFEST)).toEqual([]);
		expect(validateManifest(ORDER)).toEqual([]);
	});

	it("Kund:innen-Mails brauchen die Sie-Form, IDs im Format <plugin>.<name>", () => {
		const m = { ...ORDER, id: "Bestellung", standard: { du: ORDER.standard.du } };
		const issues = validateManifest(m).map((i) => i.at);
		expect(issues).toContain("id");
		expect(issues).toContain("standard.sie");
	});

	it("Registrierung lädt gültige, lehnt ungültige und doppelte ab, Mustermail ist immer da", () => {
		const rejected = registerManifests([ORDER, { ...ORDER }, { id: "x" }]);
		expect(rejected.map((r) => r.id)).toEqual(["commerce.order-confirmation", "x"]);
		expect(getManifest(ORDER.id)?.version).toBe("commerce-0.6.1");
		expect(listManifests().map((m) => m.id)).toContain(SAMPLE_ID);
		registerManifests([]);
		expect(getManifest(ORDER.id)).toBeNull();
	});

	it("Manifest übersteht JSON (wie options in astro.config)", () => {
		expect(validateManifest(JSON.parse(JSON.stringify(ORDER)))).toEqual([]);
	});
});

describe("Prüfung der Vorlage", () => {
	const at = (issues: { at: string; message: string }[]) => issues.map((i) => `${i.at}: ${i.message}`).join("\n");

	it("lehnt unbekannte Platzhalter ab und nennt den Ort", () => {
		const content = { ...ORDER.standard.du, bloecke: [...ORDER.standard.du.bloecke, { type: "text" as const, content: [{ text: "Hallo {kunde.nachname}" }] }] };
		expect(at(validateContent(content, ORDER))).toMatch(/bloecke\[7\]\.content\[0\]: Unbekannter Platzhalter \{kunde\.nachname\}/);
	});

	it("Firmendaten-Platzhalter nur mit bekanntem Feld", () => {
		const content = { ...ORDER.standard.du, betreff: "{undt.gibtsnicht}" };
		expect(at(validateContent(content, ORDER, { undtKeys: ["phone"] }))).toMatch(/kein Feld der Firmendaten/);
		expect(validateContent(ORDER.standard.du, ORDER, { undtKeys: ["phone"] })).toEqual([]);
	});

	it("Ja/Nein-Werte und Positionen nicht als Text", () => {
		const content = { ...ORDER.standard.du, bloecke: [...ORDER.standard.du.bloecke, { type: "text" as const, content: [{ text: "{beleg.test} {bestellung.positionen}" }] }] };
		const msg = at(validateContent(content, ORDER));
		expect(msg).toMatch(/nur als Bedingung/);
		expect(msg).toMatch(/nur im Baustein Positionen/);
	});

	it("Pflichtbausteine genau einmal, Positionen-Baustein nur im Pflichtinhalt", () => {
		const missing = { ...ORDER.standard.du, bloecke: ORDER.standard.du.bloecke.filter((b) => b.type !== "required") };
		expect(at(validateContent(missing, ORDER))).toMatch(/Bestellübersicht“ fehlt/);
		const twice = { ...ORDER.standard.du, bloecke: [...ORDER.standard.du.bloecke, { type: "required" as const, id: "anmeldung" }] };
		expect(at(validateContent(twice, ORDER))).toMatch(/2-mal/);
		const items = { ...ORDER.standard.du, bloecke: [...ORDER.standard.du.bloecke, { type: "items" as const, from: "bestellung.positionen", label: "{.titel}" }] };
		expect(at(validateContent(items, ORDER))).toMatch(/„items“ ist hier nicht erlaubt/);
	});

	it("Links nur https/http/mailto, Bilder nur https, Alt-Text Pflicht", () => {
		const blocks = [
			{ type: "button", label: "X", url: "javascript:alert(1)" },
			{ type: "text", content: [{ text: "a", link: "ftp://x" }] },
			{ type: "image", src: "http://x/y.png", alt: "" },
			{ type: "button", label: "ok", url: "https://shop.example/{bestellung.nummer}" },
			{ type: "button", label: "ok", url: "{anmeldung.url}" },
		];
		const msg = at(validateBlocks(blocks, ORDER));
		expect(msg).toMatch(/bloecke\[0\]\.url: Link muss/);
		expect(msg).toMatch(/bloecke\[1\]\.content\[0\]\.link: Link muss/);
		expect(msg).toMatch(/bloecke\[2\]\.src: Bildadresse muss mit https/);
		expect(msg).toMatch(/bloecke\[2\]\.alt: Darf nicht leer/);
		expect(msg).not.toMatch(/bloecke\[3\]|bloecke\[4\]/);
	});

	it("Bedingungen nur auf bekannte Variablen oder Gruppen", () => {
		expect(validateBlocks([{ type: "divider", when: "!anmeldung" }], ORDER)).toEqual([]);
		expect(validateBlocks([{ type: "divider", when: "kunde.alter" }], ORDER)[0]?.message).toMatch(/Unbekannte Bedingung/);
	});

	it("Betreff einzeilig und nicht leer", () => {
		expect(at(validateContent({ ...ORDER.standard.du, betreff: " " }, ORDER))).toMatch(/betreff: Darf nicht leer/);
		expect(at(validateContent({ ...ORDER.standard.du, betreff: "a\nb" }, ORDER))).toMatch(/Kein Zeilenumbruch/);
	});
});

describe("Variablen", () => {
	it("prüft Pflicht und Typ, optionale Gruppe darf null sein, nennt keine Werte", () => {
		expect(checkVars(ORDER, VARS)).toEqual([]);
		expect(checkVars(ORDER, { ...VARS, anmeldung: null })).toEqual([]);
		const problems = checkVars(ORDER, { ...VARS, kunde: {}, bestellung: { ...VARS.bestellung, steuer: "x" } });
		expect(problems).toEqual(["kunde.vorname fehlt", "bestellung.steuer hat den falschen Typ (textlist erwartet)"]);
	});

	it("Beispieldaten aus dem Manifest", () => {
		const ex = exampleVars(ORDER) as { bestellung: { positionen: unknown[] }; seite: { name: string } };
		expect(ex.bestellung.positionen).toEqual([{ titel: "Kurs", betrag: "119,00 €" }]);
		expect(ex.seite.name).toBe("Muster-Shop");
	});
});

describe("Renderer", () => {
	const render = (vars: unknown = VARS, extra: Record<string, unknown> = {}) =>
		renderTemplate(ORDER.id, vars, { manifest: ORDER, brand: BRAND, settings: SETTINGS, ...extra });

	it("escaped alle Werte, setzt Bedingungen und Pflichtbausteine ein", async () => {
		const r = await render();
		expect(r.subject).toBe("Deine Bestellung 2026-00042");
		expect(r.html).toContain("Muster &lt;GmbH&gt;");
		expect(r.html).toContain("Kurs &lt;b&gt;A&lt;/b&gt;");
		expect(r.html).not.toMatch(/<b>A<\/b>/);
		expect(r.html).toContain("Hallo Kim,");
		expect(r.html).not.toContain("Testbestellung");
		expect(r.html).toContain('href="https://shop.example/login?token=abc&amp;x=1"');
		expect(r.html).toContain("Fragen? +49 123 4567");
		expect(r.templateVersion).toBe("standard");
		expect(r.manifestVersion).toBe("commerce-0.6.1");
		expect(r.layoutVersion).toBe(LAYOUT_VERSION);
	});

	it("ohne Anmeldelink und ohne Vorname: andere Zeilen, kein Button", async () => {
		const r = await render({ ...VARS, kunde: { vorname: "" }, anmeldung: null, beleg: { test: true } });
		expect(r.html).toContain("Hallo,");
		expect(r.html).not.toContain("Anmelden");
		expect(r.html).toContain("Testbestellung");
	});

	it("Sie-Form nutzt den Sie-Inhalt der Pflichtbausteine", async () => {
		const r = await render(VARS, { anrede: "sie" });
		expect(r.subject).toBe("Ihre Bestellung 2026-00042");
		expect(r.html).toContain("Jetzt anmelden");
		expect(r.anrede).toBe("sie");
	});

	it("Layout: Outlook-Button, Vorschautext, Dunkelmodus, Logo, Fußzeile, kein Flex/Grid, unter 100 KB", async () => {
		const r = await render();
		expect(r.html).toMatch(/<!--\[if mso\]><v:roundrect[^>]*href="https:\/\/shop\.example\/login\?token=abc&amp;x=1"/);
		expect(r.html).toContain("Danke, Kim!");
		expect(r.html).toContain("prefers-color-scheme: dark");
		expect(r.html).toContain("[data-ogsc]");
		expect(r.html).toContain('src="https://shop.example/logo.png"');
		expect(r.html).toContain("em-logo-dark");
		expect(r.html).toContain("Registergericht Musterstadt, HRB 123");
		expect(r.html).not.toMatch(/display:\s*(flex|grid)|<link |<script/i);
		expect(new TextEncoder().encode(r.html).length).toBeLessThan(100_000);
	});

	it("Logo mittig und getönter Hintergrund", async () => {
		const light = await render();
		const tinted = await render(VARS, { settings: { ...SETTINGS, logo: "center", background: "tinted" } });
		expect(tinted.html).toMatch(/<td align="center" class="em-text"/);
		expect(tinted.html.match(/class="em-body" style="[^"]*background:(#[0-9a-f]{6})/)?.[1]).not.toBe(light.html.match(/class="em-body" style="[^"]*background:(#[0-9a-f]{6})/)?.[1]);
	});

	it("Textversion aus den Bausteinen: Positionen, Button mit Adresse, Fußzeile", async () => {
		const r = await render();
		expect(r.text).toContain("Hallo Kim,");
		expect(r.text).toContain("Kurs <b>A</b>: 119,00 €");
		expect(r.text).toContain("Gesamt: 119,00 €");
		expect(r.text).toContain("Anmelden: https://shop.example/login?token=abc&x=1");
		expect(r.text).toContain("--\nMuster GmbH");
		expect(r.text).not.toContain("<td");
	});

	it("Link aus Variablen nur, wenn er sicher ist", async () => {
		expect(safeUrl("javascript:alert(1)")).toBeNull();
		expect(safeUrl("https://a.example/x y")).toBeNull();
		expect(safeUrl("mailto:a@b.example")).toBe("mailto:a@b.example");
		const r = await render({ ...VARS, anmeldung: { url: "javascript:alert(1)" } });
		expect(r.html).not.toContain("javascript:");
	});

	it("falsche Variablen: Fehler nennt Namen, nicht Werte", async () => {
		await expect(render({ ...VARS, kunde: {} })).rejects.toMatchObject({ kind: "template", detail: "kunde.vorname fehlt" });
	});

	it("Zusätze werden angehängt, ungültige übersprungen", async () => {
		const warnings: string[] = [];
		const r = await renderTemplate(ORDER.id, VARS, {
			manifest: ORDER,
			brand: BRAND,
			settings: SETTINGS,
			extras: [[{ type: "text", content: [{ text: "Zusatz zum Kurs" }] }], [{ type: "text", content: [{ text: "{gibts.nicht}" }] }]],
			log: { info: () => {}, warn: (m) => warnings.push(m) },
		});
		expect(r.html).toContain("Zusatz zum Kurs");
		expect(warnings).toEqual(["Zusatz übersprungen (ungültig)"]);
	});

	it("Mustermail rendert mit allen Bausteinen", async () => {
		const r = await previewTemplate(SAMPLE_ID, { brand: BRAND, settings: SETTINGS });
		for (const s of ["em-notice-info", "em-notice-success", "em-notice-warning", "v:roundrect", "Onlinekurs Grundlagen", "Konto öffnen", "Video: Willkommen", "border-top:1px solid"]) expect(r.html).toContain(s);
		expect(r.subject).toBe("Mustermail: Layout von Muster-Shop");
		// Jeder Text-Container bekommt im Dunkelmodus die helle Schriftfarbe
		expect(r.html).toMatch(/class="em-notice em-notice-info em-text"/);
	});
});

describe("Versand", () => {
	const sent: Array<{ subject: string; html?: string; text: string }> = [];
	const connect = async () => ({ send: async (m: { subject: string; html?: string; text: string }) => void sent.push(m), close: async () => {} }) as unknown as Mailer;
	const CFG = { host: "smtp.example", port: 465, user: "u", pass: "p", from: "a@shop.example", fromName: "", replyTo: "" };

	it("schickt die Vorlage und gibt die Versionen zurück", async () => {
		const s = createSession(CFG, { connect });
		const r = await sendTemplateWith(s, ORDER.id, { to: "kim@example.org", vars: VARS }, { manifest: ORDER, brand: BRAND, settings: SETTINGS });
		await s.close();
		expect(r).toMatchObject({ templateId: ORDER.id, templateVersion: "standard", manifestVersion: "commerce-0.6.1", layoutVersion: LAYOUT_VERSION, usedFallback: false });
		expect(sent.at(-1)?.subject).toBe("Deine Bestellung 2026-00042");
	});

	it("Fallback, wenn die Variablen nicht passen; Log ohne Werte", async () => {
		const warnings: unknown[] = [];
		const s = createSession(CFG, { connect });
		const r = await sendTemplateWith(
			s,
			ORDER.id,
			{ to: "kim@example.org", vars: { ...VARS, kunde: {} }, fallback: { subject: "Fallback", text: "Text" } },
			{ manifest: ORDER, brand: BRAND, settings: SETTINGS, log: { info: () => {}, warn: (m, d) => warnings.push({ m, d }) } },
		);
		await s.close();
		expect(r.usedFallback).toBe(true);
		expect(r.templateVersion).toBe("fallback");
		expect(sent.at(-1)?.subject).toBe("Fallback");
		expect(JSON.stringify(warnings)).not.toContain("kim@");
		expect(JSON.stringify(warnings)).toContain("kunde.vorname fehlt");
	});

	it("ohne Fallback: Fehler, nichts verschickt", async () => {
		const before = sent.length;
		const s = createSession(CFG, { connect });
		await expect(sendTemplateWith(s, "commerce.gibts-nicht", { to: "kim@example.org", vars: {} }, { brand: BRAND, settings: SETTINGS })).rejects.toMatchObject({ kind: "template" });
		await s.close();
		expect(sent.length).toBe(before);
	});
});

describe("Marke", () => {
	it("Textfarbe auf dem Button immer lesbar", () => {
		expect(readableOn("#ffeb3b", "#ffffff")).toBe("#111111");
		expect(readableOn("#1f4fd1", "#ffffff")).toBe("#ffffff");
		expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 0);
	});

	it("Fußzeile mit Pflichtangaben aus den Verkäuferangaben", () => {
		expect(
			footerLines(
				{
					name: "Muster GmbH & Co. KG",
					address: { lines: ["Musterstraße 1", "12345 Musterstadt"] },
					representatives: ["Muster Verwaltungs GmbH"],
					representativesLabel: "Vertreten durch",
					register: { label: "HRA", court: "Musterstadt", number: "4711" },
					complementary: { name: "Muster Verwaltungs GmbH", register: { label: "HRB", court: "Musterstadt", number: "815" } },
					tax: { vatId: "DE123456789" },
					contact: { email: "info@muster.example", phone: "+49 1", website: "" },
				},
				"Muster",
			),
		).toEqual([
			"Muster GmbH & Co. KG",
			"Musterstraße 1, 12345 Musterstadt",
			"Vertreten durch: Muster Verwaltungs GmbH",
			"Registergericht Musterstadt, HRA 4711",
			"Persönlich haftende Gesellschafterin: Muster Verwaltungs GmbH, Registergericht Musterstadt, HRB 815",
			"USt-IdNr.: DE123456789",
			"info@muster.example · +49 1",
		]);
		expect(footerLines(null, "Muster-Shop")).toEqual(["Muster-Shop"]);
	});
});

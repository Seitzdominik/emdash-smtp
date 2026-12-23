import { describe, expect, it } from "vitest";
import { contrast, countryLabel, footerLines, neutralBrand, readableOn, type MailBrand } from "../templates/brand";
import { previewTemplate, renderTemplate, sendTemplateWith } from "../templates/api";
import { getManifest, listManifests, registerManifests } from "../templates/registry";
import { LAYOUT_VERSION, renderMail, safeUrl } from "../templates/render";
import { SAMPLE_ID, SAMPLE_MANIFEST } from "../templates/sample";
import type { MailManifest } from "../templates/types";
import { validateBlocks, validateContent, validateManifest } from "../templates/validate";
import { checkVars, exampleVars } from "../templates/vars";
import type { Mailer } from "../engine/transport";
import { createSession } from "../engine/transport";

import { BRAND, ORDER, SETTINGS, VARS } from "./fixtures";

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
		// ab 0.5.6: Platzhalter in Links nur als ganze Adresse oder hinter {seite.url}/
		expect(msg).toMatch(/bloecke\[3\]\.url: Platzhalter in Links nur/);
		expect(msg).not.toMatch(/bloecke\[4\]/);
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

	it("lange Adressen und Links umbrechen: alle drei Zellen des Rahmens, feste äußere Tabellen (layout-3)", async () => {
		const { html } = await render();
		const styles = (cls: string) => html.match(new RegExp(`class="${cls}"[^>]*style="([^"]*)"`))?.[1] ?? "";
		const cells = [html.match(/<td align="left" class="em-text" style="([^"]*)"/)?.[1] ?? "", styles("em-card em-pad"), html.match(/<td class="em-muted" style="([^"]*)"/)?.[1] ?? ""];
		for (const c of cells) expect(c).toContain("word-wrap:break-word;word-break:break-word");
		expect(styles("em-outer")).toContain("table-layout:fixed");
		expect(styles("em-container")).toContain("table-layout:fixed");
	});

	it("Layout: Vorschautext, Dunkelmodus, Logo, Fußzeile, kein Flex/Grid, unter 100 KB", async () => {
		const r = await render();
		expect(r.html).toContain("Danke, Kim!");
		expect(r.html).toContain("prefers-color-scheme: dark");
		expect(r.html).toContain("[data-ogsc]");
		expect(r.html).toContain('src="https://shop.example/logo.png"');
		expect(r.html).toContain("em-logo-dark");
		expect(r.html).toContain("Registergericht Musterstadt, HRB 123");
		expect(r.html).not.toMatch(/display:\s*(flex|grid)|<link |<script/i);
		expect(new TextEncoder().encode(r.html).length).toBeLessThan(100_000);
	});

	it("nichts steht nur in [if !mso] (T-Online löscht es): Button und dunkles Logo stehen frei", async () => {
		const { html } = await render();
		expect(html).not.toMatch(/\[if\s*!\s*mso/i);
		// Was übrig bleibt, wenn ein Programm alle bedingten Kommentare samt Inhalt löscht
		const rest = html.replace(/<!--\[if[\s\S]*?<!\[endif\]-->/g, "");
		expect(rest).not.toContain("<!--");
		expect(rest).toMatch(/<a href="https:\/\/shop\.example\/login\?token=abc&amp;x=1" class="em-btn-a"[^>]*>Anmelden<\/a>/);
		expect(rest).toContain('src="https://shop.example/logo-dark.png"');
		// In Outlook (Windows) zusätzlich über mso-hide ausgeblendet
		expect(rest).toMatch(/<div class="em-logo-dark" style="mso-hide:all;display:none[^>]*><img [^>]*mso-hide:all/);
	});

	it("Button: eine Tabelle für alle Programme, kein VML (Outlook färbt im Dunkelmodus sonst nur die Schrift um)", async () => {
		const { html } = await render();
		expect(html).not.toMatch(/<v:|<w:/);
		expect(html.match(/class="em-btn-a"/g)).toHaveLength(1);
		// Fläche als bgcolor an derselben Zelle wie der Link, nirgends vor Outlook versteckt
		const button = html.match(/<td[^>]*class="em-btn"[^>]*>[\s\S]*?<\/a>/)![0];
		expect(button).toMatch(/^<td align="center" bgcolor="#[0-9a-f]{6}"/i);
		expect(button).toContain("mso-padding-alt:0");
		expect(button).not.toContain("mso-hide");
		// Der ganze Rand für Outlook liegt im Link, also klickbar, und fehlt in allen anderen Programmen
		expect(button).toContain('><!--[if mso]><span style="mso-text-raise:10pt">&emsp;&ensp;</span><![endif]-->Anmelden<!--[if mso]><span style="mso-text-raise:-10pt">&ensp;&emsp;&#8203;</span><![endif]--></a>');
	});

	it("Logo mittig und getönter Hintergrund", async () => {
		const light = await render();
		const tinted = await render(VARS, { settings: { ...SETTINGS, logo: "center", background: "tinted" } });
		expect(tinted.html).toMatch(/<td align="center" class="em-text"/);
		expect(tinted.html.match(/class="em-body" style="[^"]*background:(#[0-9a-f]{6})/)?.[1]).not.toBe(light.html.match(/class="em-body" style="[^"]*background:(#[0-9a-f]{6})/)?.[1]);
	});

	it("Textversion einer Liste ohne Betrag: „Label: Wert“ (Formular), mit Betrag weiter „Label (Detail): Betrag“", () => {
		const vars = {
			...VARS,
			antworten: [{ frage: "Name", antwort: "Koordination Testlauf" }, { frage: "Leer", antwort: "" }],
			positionen: [{ titel: "Kurs", option: "Jahr", betrag: "119,00 €" }],
		};
		const content = {
			betreff: "Test",
			bloecke: [
				{ type: "items" as const, from: "antworten", label: "{.frage}", detail: "{.antwort}" },
				{ type: "items" as const, from: "positionen", label: "{.titel}", detail: "{.option}", amount: "{.betrag}" },
			],
		};
		const r = renderMail({ content, manifest: ORDER, brand: BRAND, settings: SETTINGS, vars, anrede: "du" } as never);
		expect(r.text).toContain("Name: Koordination Testlauf");
		expect(r.text).not.toContain("Name (Koordination Testlauf)");
		expect(r.text).toMatch(/^Leer$/m);
		expect(r.text).toContain("Kurs (Jahr): 119,00 €");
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
		for (const s of ["em-notice-info", "em-notice-success", "em-notice-warning", "em-btn-a", "Onlinekurs Grundlagen", "Konto öffnen", "Video: Willkommen", "border-top:1px solid"]) expect(r.html).toContain(s);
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

	it("Land in der Fußzeile: ausgeschrieben, Deutschland weggelassen (0.3.3)", () => {
		const addr = (country: string, countryCode: string) =>
			footerLines({ name: "Muster GmbH", address: { lines: ["Musterstraße 1", "10115 Berlin", country], street: "Musterstraße 1", postalCode: "10115", city: "Berlin", country, countryCode } }, "Muster")[1];
		expect(addr("DE", "DE")).toBe("Musterstraße 1, 10115 Berlin");
		expect(addr("Deutschland", "DE")).toBe("Musterstraße 1, 10115 Berlin");
		expect(addr("", "DE")).toBe("Musterstraße 1, 10115 Berlin");
		expect(addr("AT", "AT")).toBe("Musterstraße 1, 10115 Berlin, Österreich");
		expect(addr("Schweiz", "CH")).toBe("Musterstraße 1, 10115 Berlin, Schweiz");
		expect(countryLabel("Atlantis", "")).toBe("Atlantis");
		expect(countryLabel("germany", "")).toBe("");
	});
});

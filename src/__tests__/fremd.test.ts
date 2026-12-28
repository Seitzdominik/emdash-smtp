/** Was eine KI neu in eine Mail schreibt und auf einen Menschen wartet (0.7.0): fremd, eigen, neu. */
import { describe, expect, it } from "vitest";
import { BAUSTEINE, SCHRITT, TEXTSTUECK } from "../templates/aufbau";
import { feldnamen, neuesFremde } from "../templates/fremd";
import type { Block, MailContent, MailManifest } from "../templates/types";
import { BRAND, ORDER } from "./fixtures";

const base = ORDER.standard.du;
const IBAN = "DE89370400440532013000";
const FIRMA: Record<string, string> = { company_name: "Muster GmbH", phone: "+49 123 4567", email: "info@shop.example", website: "https://shop.example", partner: "https://partner.example/start", bank_iban: "DE02 1203 0000 0000 2020 51" };
const brand = { ...BRAND, undt: (k: string) => FIRMA[k] ?? "", undtKeys: Object.keys(FIRMA) };
const manifest: MailManifest = { ...ORDER, variablen: [...ORDER.variablen, { name: "kunde.website", beschreibung: "Website", beispiel: "https://kunde.example" }, { name: "kurs.url", beschreibung: "Kurs", beispiel: "https://shop.example/kurs" }], bausteine: [...ORDER.bausteine, { name: "kurs", titel: "Kurs", beschreibung: "", inhalt: { du: [{ type: "button", label: "Zum Kurs", url: "{kurs.url}" }] } }] };

const mit = (...bloecke: unknown[]): MailContent => ({ ...base, bloecke: [...base.bloecke, ...(bloecke as Block[])] });
const text = (...parts: string[]) => ({ type: "text", content: parts.map((t) => ({ text: t })) });
const link = (url: string, t = "hier") => ({ type: "text", content: [{ text: t, link: url }] });
const neu = (after: MailContent, before: MailContent = base, b = brand) => neuesFremde(before, after, manifest, b);
const ziele = (after: MailContent, before?: MailContent) => neu(after, before).map((f) => `${f.art} ${f.ziel}`);

it("jeder Feldname hat in allen Bausteinen dieselbe Art", () => {
	const alle = [TEXTSTUECK, SCHRITT, ...Object.values(BAUSTEINE).map((b) => b.felder)].flatMap((f) => Object.entries(f as Record<string, { art: string }>));
	const links = feldnamen("link");
	const bilder = feldnamen("bild");
	expect([...links].sort()).toEqual(["link", "url"]);
	expect([...bilder].sort()).toEqual(["src", "thumbnail"]);
	for (const [name, { art }] of alle) expect([links.has(name), bilder.has(name)], name).toEqual([art === "link", art === "bild"]);
});

describe("Links", () => {
	it("fremde Adresse in jedem Linkfeld, mit Ziel, Domain und Stelle", () => {
		const url = "https://kalender.example.org/erst?a=1";
		const cases: [unknown, string, string][] = [
			[{ type: "button", label: "Termin buchen", url }, "Button „Termin buchen“", "url"],
			[link(url, "Termin"), "Text „Termin“", "content[0].link"],
			[{ type: "text", content: [{ text: "Hier " }, { text: "klicken", link: url }] }, "Text „klicken“", "content[1].link"],
			[{ type: "image", src: "https://shop.example/a.png", alt: "Raum", link: url }, "Bild „Raum“", "link"],
			[{ type: "video", url, thumbnail: "https://shop.example/a.png", title: "Los geht’s" }, "Video „Los geht’s“", "url"],
			[{ type: "list", items: [[{ text: "Punkt", link: url }]] }, "Text „Punkt“", "items[0][0].link"],
			[{ type: "steps", items: [{ title: "Eins", content: [{ text: "x", link: url }] }] }, "Text „x“", "items[0].content[0].link"],
		];
		for (const [block, stelle, feld] of cases) expect(neu(mit(block)), feld).toEqual([{ art: "link", domain: "kalender.example.org", technisch: null, ziel: url, stelle, at: `bloecke[${base.bloecke.length}].${feld}` }]);
	});

	it("eigene Website, auch mit www, http und Platzhaltern dahinter, ist frei", () => {
		for (const url of ["{seite.url}", "{seite.url}/kurse", "{seite.url}/b?nr={bestellung.nummer}", "https://shop.example/x", "https://www.shop.example", "http://shop.example/", "HTTPS://SHOP.EXAMPLE/x"]) expect(ziele(mit(link(url))), url).toEqual([]);
	});

	it("was nur so aussieht wie die eigene Website, wartet", () => {
		for (const url of ["https://shop.example@evil.example/", "https://shop.example.evil.example/", "https://evil.example/shop.example", "https://kurse.shop.example/", "https://shop.example:8443/", "https://user@shop.example/", "https://shop.example./", "https://shop.example\\@evil.example"]) expect(neu(mit(link(url))), url).toHaveLength(1);
		expect(neu(mit(link("https://shop.example@evil.example/")))[0]!.domain).toBe("evil.example");
	});

	it("ohne bekannte Website-Adresse ist nur {seite.url} eigen", () => {
		const b = { ...brand, origin: null };
		expect(neu(mit(link("{seite.url}/kurse"), text("Mehr auf {seite.url}/kurse")), base, b)).toEqual([]);
		expect(neu(mit(link("https://shop.example/")), base, b)).toHaveLength(1);
	});

	it("Domain mit Sonderzeichen: auch die technische Schreibweise", () => {
		const [f] = neu(mit(link("https://müller-kurse.example/a")));
		expect(f).toMatchObject({ domain: "müller-kurse.example", technisch: "xn--mller-kurse-thb.example", ziel: "https://xn--mller-kurse-thb.example/a" });
		// Kyrillisches „а“
		expect(neu(mit(text("shоp.example")))[0]).toMatchObject({ technisch: expect.stringContaining("xn--") });
	});

	it("Platzhalter als ganze Adresse: eigen nur, was das Plugin selbst verlinkt", () => {
		expect(ziele(mit(link("{anmeldung.url}"), link("{kurs.url}"), link("{undt.website}")))).toEqual([]);
		expect(neu(mit(link("{kunde.website}")))).toMatchObject([{ art: "link", ziel: "{kunde.website}", platzhalter: true, domain: null }]);
		expect(neu(mit(link("{undt.partner}")))).toMatchObject([{ ziel: "{undt.partner} (https://partner.example/start)", domain: "partner.example", platzhalter: true }]);
		expect(neu(mit(link("{undt.leer}")))).toHaveLength(1);
	});

	it("mailto: nur die eigene Adresse ohne Zusätze ist frei", () => {
		expect(ziele(mit(link("mailto:Info@Shop.example")))).toEqual([]);
		for (const url of ["mailto:kontakt@evil.example", "mailto:info@shop.example?cc=x@evil.example", "mailto:info@shop.example,x@evil.example"]) expect(ziele(mit(link(url))), url).toEqual([`mail ${url.slice(7)}`]);
	});
});

describe("Bilder", () => {
	it("Mediathek und eigene Website frei, der Rest wartet", () => {
		const bild = (src: string) => mit({ type: "image", src, alt: "Bild" });
		for (const src of ["/_emdash/api/media/file/01ABC.jpg", "https://shop.example/_emdash/api/media/file/01ABC.jpg", "https://www.shop.example/a.png"]) expect(ziele(bild(src)), src).toEqual([]);
		expect(neu(bild("https://bilder.example.net/banner.jpg"))).toMatchObject([{ art: "bild", domain: "bilder.example.net", ziel: "https://bilder.example.net/banner.jpg", stelle: "Bild „Bild“" }]);
		expect(ziele(mit({ type: "video", url: "{seite.url}/v", thumbnail: "https://bilder.example.net/v.jpg", title: "V" }))).toEqual(["bild https://bilder.example.net/v.jpg"]);
	});
});

describe("bloßer Text", () => {
	it.each([
		["Schau auf https://evil.example/x?y=1.", "link https://evil.example/x?y=1"],
		["Schau auf evil.example!", "link evil.example"],
		["(www.evil.example/pfad)", "link www.evil.example/pfad"],
		["Paypal: paypal.me/jemand", "link paypal.me/jemand"],
		["evil.com.", "link evil.com"],
		["EVIL.COM", "link EVIL.COM"],
		["evil.example:8080/x", "link evil.example:8080/x"],
		["ftp://evil.example", "link ftp://evil.example"],
		["Schreib an hilfe@evil.example, danke", "mail hilfe@evil.example"],
		["mailto:hilfe@evil.example", "mail mailto:hilfe@evil.example"],
		["Ruf an: 0800 1234567", "telefon 0800 1234567"],
		["Ruf an: +43 1 234 5678.", "telefon +43 1 234 5678"],
		["(0800) 123-4567", "telefon (0800) 123-4567"],
		["0049 (0)8051 / 12345", "telefon 0049 (0)8051 / 12345"],
		["01.23.45.67.89", "telefon 01.23.45.67.89"],
		["am 01.01.2027 0800 1234567", "telefon 01.01.2027 0800 1234567"],
		["tel:08001234567", "telefon tel:08001234567"],
		["Danke.Wir", "link Danke.Wir"],
		["evil.example.pdf", "link evil.example"],
		["evil\u200b.example", "link evil\u200b.example"],
		["mu\u0308ller.example", "link mu\u0308ller.example"],
		["www.evil", "link www.evil"],
		["93.184.216.34/zahlen", "link 93.184.216.34/zahlen"],
		["❤.example", "link ❤.example"],
		["skype:evil", "link skype:evil"],
		["０８００ １２３４５６７", "telefon ０８００ １２３４５６７"],
		["٠٨٠٠ ١٢٣٤٥٦٧", "telefon ٠٨٠٠ ١٢٣٤٥٦٧"],
		["0800·123·4567", "telefon 0800·123·4567"],
		["0800‑123‑4567", "telefon 0800‑123‑4567"],
	])("wartet: %s", (t, erwartet) => {
		expect(ziele(mit(text(t)))).toEqual([erwartet]);
		expect(ziele({ ...base, betreff: t })).toEqual([erwartet]);
	});

	it.each([
		"Termin am 01.01.2027 um 09:00 Uhr oder am 2027-01-01",
		"vom 01.01.2027 – 05.01.2027, 09.00 – 17.00 Uhr",
		"01.01.2027-05.01.2027 (01.02.2027)",
		"01.01. bis 05.01.2027, 01/02/2027, 3.01.2027 09:00",
		"01.02.27 - 05.02.27 und 1. 1. 2027 08:00-12:00",
		"am 01.12.2026, 08:30 Uhr und 02.12.2026 08:30",
		"Zeitraum 01.2027 - 03.2027",
		"Bestellung 2026-00042, Rechnung RE-2026-0004217 und RE-0012345",
		"Bestellnummer 0012345678, Rechnungsnummer: 0012345678, Kunden-Nr. 0012345678",
		"Rechnung 2026-0012345, Auftragsnummer #00123456789, Steuernummer: 012/345/67890",
		"Betrag 0,00 €, 1.200.000,00 €, 1 000 000 000 Euro",
		"z. B. z.B. d.h. u.a. i.d.R. e.V., Dr. Muster",
		"Datei Rechnung.pdf und Bild.JPG, siehe README.html",
		"Am 1.Januar geht es los...dann weiter. Und so",
		"01067 Dresden, 83209 Prien",
		"3.5 Stunden, Version 2.0.1, 10:30 bis 12:00",
		"Er/sie: ja; und/oder @alle",
		"https: ist sicher",
	])("wartet nicht: %s", (t) => expect(ziele(mit(text(t)))).toEqual([]));

	it("eigene Website, E-Mail und Telefonnummer aus den Firmendaten sind frei", () => {
		for (const t of ["shop.example", "www.shop.example/kurse", "https://shop.example/kurse.", "info@shop.example", "0123/4567", "+49 (0)123 4567", "0049 123 4567", "{seite.url}", "{seite.url}/kurse", "{seite.name}", "{undt.website} {undt.partner} {undt.email} {undt.phone}"]) expect(ziele(mit(text(t))), t).toEqual([]);
		for (const t of ["shop.example.evil.example", "shop.example@evil.example", "https://shop.example,evil.example", "https://shop.example/(evil.example", "shop.example/,evil.example", "info@shop.example.evil.example", "+49 123 45678"]) expect(neu(mit(text(t))).length, t).toBeGreaterThan(0);
	});

	it("über Textstücke und Platzhalter verteilt", () => {
		expect(ziele(mit(text("evil", ".exam", "ple/x")))).toEqual(["link evil.example/x"]);
		expect(ziele(mit({ type: "text", content: [{ text: "evil", bold: true }, { text: ".example", italic: true }] }))).toEqual(["link evil.example"]);
		expect(ziele(mit(text("0800 ", "123 ", "4567")))).toEqual(["telefon 0800 123 4567"]);
		for (const t of ["evil{anmeldung.url}.example", "{seite.url}.evil.example", "{seite.url}@evil.example", "{seite.name}.evil.example", "evil.{kunde.vorname}example", "https://{kunde.vorname}.evil.example/", "0800{kunde.vorname} 1234567"]) expect(neu(mit(text(t))).length, t).toBeGreaterThan(0);
		expect(ziele(mit(text("https://evil.example/?nr={bestellung.nummer}&x=1")))).toEqual(["link https://evil.example/?nr={bestellung.nummer}&x=1"]);
		// Was ein Platzhalter allein enthält, schreibt nicht die KI
		expect(ziele(mit(text("Hallo {kunde.vorname}, {kunde.website} {bestellung.nummer} {bestellung.gesamt}")))).toEqual([]);
	});

	it("alle Textfelder, je Ziel nur einmal", () => {
		const t = "evil.example";
		for (const block of [{ type: "button", label: t, url: "{seite.url}/" }, { type: "image", src: "https://shop.example/a.png", alt: t }, { type: "notice", tone: "info", content: [{ text: t }] }, { type: "list", items: [[{ text: t }]] }, { type: "steps", items: [{ title: t, content: [{ text: "x" }] }] }, { type: "steps", items: [{ title: "x", content: [{ text: t }] }] }, { type: "video", url: "{seite.url}/", thumbnail: "https://shop.example/a.png", title: t }, { type: "text", content: [{ text: "x", unbekannt: t }] }]) expect(ziele(mit(block)), JSON.stringify(block)).toEqual([`link ${t}`]);
		expect(neu({ ...base, vorschau: t })[0]).toMatchObject({ stelle: "Vorschautext", at: "vorschau" });
		expect(neu({ ...base, betreff: t })[0]).toMatchObject({ stelle: "Betreff", at: "betreff" });
		expect(neu(mit(text(t), text(t), text(`https://${t}/`)))).toHaveLength(1);
	});
});

describe("neu ist, was die geltende Fassung nicht enthält", () => {
	it("die ganze Adresse zählt, nicht nur die Domain", () => {
		const before = mit(link("https://partner.example/a"), text("0800 1234567 und hilfe@partner.example"));
		expect(ziele(mit(link("https://partner.example/a", "anderer Text"), text("Ruf an: 0800/1234567, HILFE@partner.example")), before)).toEqual([]);
		for (const url of ["https://partner.example/b", "https://partner.example/a?x=1", "http://partner.example/a", "https://partner.example/a#b"]) expect(ziele(mit(link(url)), before), url).toEqual([`link ${url}`]);
		expect(neu(mit(text("0800 1234568")), before)).toHaveLength(1);
	});

	it("aus Text wird nicht unbemerkt ein Link, aus einem Link darf Text werden", () => {
		expect(neu(mit(link("https://danke.wir/")), mit(text("Danke.Wir")))).toHaveLength(1);
		expect(neu(mit(text("https://partner.example/a")), mit(link("https://partner.example/a")))).toEqual([]);
		expect(neu(mit(link("https://partner.example/a.png")), mit({ type: "image", src: "https://partner.example/a.png", alt: "x" }))).toHaveLength(1);
	});

	it("eine Lesart eines Platzhalters allein reicht nicht", () => {
		expect(neu(mit(text("evil.example/{kunde.vorname}")), mit(text("evil.example/Kim")))).toHaveLength(1);
	});
});

describe("Kontodaten", () => {
	it("warten immer; dabei steht, ob die Firmendaten sie kennen", () => {
		expect(neu(mit(text("Bitte an DE89 3704 0044 0532 0130 00")))).toEqual([{ art: "konto", domain: null, technisch: null, ziel: "DE89 3704 0044 0532 0130 00", stelle: "Text", at: `bloecke[${base.bloecke.length}].content[0].text`, inFirmendaten: false }]);
		expect(neu(mit(text("DE02120300000000202051")))).toMatchObject([{ art: "konto", inFirmendaten: true }]);
		expect(neu(mit(text(IBAN)), base, { ...brand, undtKeys: null as never })).toMatchObject([{ inFirmendaten: null }]);
		expect(neu(mit(text("Konto 532013000, BLZ 37040044")))).toMatchObject([{ art: "konto", ziel: "DE89 3704 0044 0532 0130 00" }]);
	});

	it("eine schon vorhandene IBAN in anderer Schreibweise ist nicht neu, auch nicht als Telefonnummer", () => {
		expect(neu(mit(text("DE89 3704 0044 0532 0130 00")), mit(text(IBAN)))).toEqual([]);
	});
});

describe("Textstücke und unsichtbare Zeichen", () => {
	const fett = (t: string) => ({ text: t, bold: true });
	const stuecke = (...content: unknown[]) => mit({ type: "text", content });
	const eigen = "https://shop.example/";

	it("eine fremde Adresse direkt hinter einem anderen Stück wartet", () => {
		const cases: [unknown[], string][] = [
			[[{ text: eigen, link: "{seite.url}/" }, { text: "fremd.example/zahlen" }], "link fremd.example/zahlen"],
			[[{ text: "{seite.url}/", link: "{seite.url}/" }, { text: "hilfe@fremd.example" }], "mail hilfe@fremd.example"],
			[[{ text: eigen }, fett("https://fremd.example/x")], "link https://fremd.example/x"],
			// Jedes fette Stück bekommt ein eigenes Tag, einfacher Text dazwischen nicht
			[[fett(eigen), fett("fremd.example")], "link fremd.example"],
			[[fett("fremd.example"), fett("7a")], "link fremd.example"],
			[[fett("3704"), fett("0800 1234567")], "telefon 0800 1234567"],
			// Gleich formatiert oder nur durch einen Link getrennt
			[[fett(eigen), { text: "fremd." }, { text: "example/x" }], "link fremd.example/x"],
			[[{ text: eigen, link: eigen }, { text: "fremd." }, fett("example")], "link fremd.example"],
			[[{ text: "Tel" }, fett("0800 1234567")], "telefon 0800 1234567"],
			[[{ text: "Wähle 1" }, fett("0800 1234567")], "telefon 0800 1234567"],
		];
		for (const [content, ziel] of cases) {
			expect(ziele(stuecke(...content)), JSON.stringify(content)).toContain(ziel);
			expect(ziele(mit({ type: "list", items: [content] })), JSON.stringify(content)).toContain(ziel);
			// Steht es schon in der Mail, ist es nicht neu
			expect(ziele(stuecke(...content), stuecke(...content))).toEqual([]);
		}
	});

	it("unsichtbare Zeichen zwischen zwei Adressen", () => {
		for (const z of ["\u200b", "\u00ad", "\u2060", "\ufeff"]) {
			expect(ziele(mit(text(`${eigen}${z}https://fremd.example`))), z.charCodeAt(0).toString(16)).toContain("link https://fremd.example");
			expect(ziele(mit(text(`${eigen}${z}fremd.example`)))).toContain("link fremd.example");
			expect(neu(mit(text(`fremd${z}.example`)))).toHaveLength(1);
			expect(neu(mit(text(`Tel${z}0800 1234567`)))).toMatchObject([{ art: "telefon" }]);
			expect(neu(mit(text(`Guten${z}berg, ${eigen}${z}kurse`)))).toEqual([]);
		}
	});

	it("eine weitere Adresse im Pfad der eigenen", () => {
		for (const t of ["→https://fremd.example", "·fremd.example", "–fremd.example", "`fremd.example`", "😀fremd.example", "?u=https://fremd.example", "\u3164https://fremd.example", ",0800 1234567", "kurse(0800 1234567)"]) expect(neu(mit(text(eigen + t))), t).not.toEqual([]);
		expect(neu(mit(link(`${eigen}?u=https://fremd.example`)))).toHaveLength(1);
	});

	it("geschweifte Klammern sind nur als Platzhalter in einem Textstück ein Platzhalter", () => {
		const cases: [unknown[], string][] = [
			[[{ text: "Schau: {fremd" }, { text: ".example} jetzt" }], "link fremd.example"],
			[[{ text: "Schau: " }, fett("{fremd"), fett(".example}"), { text: " jetzt" }], "link fremd.example"],
			[[{ text: "{www.fremd" }, { text: ".example}" }], "link www.fremd.example"],
			[[{ text: "{" }, fett("fremd.example"), { text: "}" }], "link fremd.example"],
			[[{ text: "{DE89 3704}" }, { text: " 0044 0532 0130 00" }], "konto DE89 3704 0044 0532 0130 00"],
			[[{ text: "Konto {532013000 }, BLZ" }, { text: " 37040044" }], "konto DE89 3704 0044 0532 0130 00"],
		];
		for (const [content, ziel] of cases) {
			expect(ziele(stuecke(...content)), JSON.stringify(content)).toContain(ziel);
			expect(ziele(mit({ type: "list", items: [content] })), JSON.stringify(content)).toContain(ziel);
		}
		expect(ziele(stuecke({ text: "Hallo {kunde.vorname}, " }, fett("{seite.name}"), { text: " {sagt} Danke" }))).toEqual([]);
	});

	it("kein Fehlalarm bei Fettdruck, Satzzeichen und eigenen Links", () => {
		const cases: unknown[][] = [
			[{ text: "Deine Bestellnummer: " }, fett("0012345678"), { text: "." }],
			[{ text: "Rechnung " }, fett("RE-0012345"), { text: ", bezahlt am " }, fett("01.01.2027"), { text: "." }],
			[{ text: "Zum " }, { text: "Kurs", link: "{kurs.url}" }, { text: ". " }, fett("Bis bald")],
			[{ text: "(" }, { text: eigen, link: eigen }, { text: ")." }],
			[{ text: "Infos: " }, { text: "shop.example/", link: eigen }, fett("kurse"), { text: "!" }],
			[{ text: "{seite.url}/" }, fett("agb"), { text: " und " }, { text: "info@shop.example", link: "mailto:info@shop.example" }, { text: "." }],
			[{ text: "Termin " }, fett("01.01.2027"), { text: "–" }, fett("05.01.2027"), { text: ", " }, fett("10:00"), { text: " Uhr" }],
		];
		for (const content of cases) expect(ziele(stuecke(...content)), JSON.stringify(content)).toEqual([]);
	});
});

describe("lange Texte", () => {
	// Die Zeit darf nur mit der Länge wachsen. Die Grenze ist weit, weil der Rechner der Action langsam ist.
	const lang = ["a", "a.", "0 ", "@", "a@", "-", "+", "https:", "0123456 x ", "a@b.example,", "b.example ", "b.example,", "https://b.example ", "https://shop.example/(", "shop.example/,", "{seite.name} b.example "];
	it.each(lang)("viele „%s“ bleiben schnell und brechen nicht ab", { timeout: 30_000 }, (s) => {
		const t0 = Date.now();
		neu({ ...base, betreff: s.repeat(Math.floor(200_000 / s.length)) });
		expect(Date.now() - t0).toBeLessThan(6000);
	});

	it("eine fremde Adresse am Ende vieler eigener wartet, auch wenn alles aneinanderhängt", () => {
		for (const n of [1, 19, 20, 21, 500]) {
			for (const eigen of ["https://shop.example/(", "shop.example/,", "info@shop.example,"]) {
				expect(neu(mit(text(`${eigen.repeat(n)}https://fremd.example`))).length, `${n} ${eigen}`).toBeGreaterThan(0);
			}
		}
	});
});

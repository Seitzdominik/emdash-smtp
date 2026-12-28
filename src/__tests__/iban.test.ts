/** Bankverbindungen (0.6.1): Eine KI schreibt keine neue IBAN in eine Mail, Menschen im Admin schon. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MCP_TOOLS } from "../mcp";
import { createPlugin } from "../plugin";
import { directionMarksIn, ibansIn } from "../templates/iban";
import { ibansOf, newDirectionMarks, newIbans } from "../templates/iban-mail";
import { registerManifests } from "../templates/registry";
import type { Block, MailContent } from "../templates/types";
import { ORDER } from "./fixtures";
import { fakeCtx, KEY, withProcessEnv } from "./helpers";

// Beispiele aus dem IBAN-Register, keine echten Konten
const DE = "DE89370400440532013000";
const AT = "AT611904300234573201";
const MESSAGE = "Bankverbindungen stehen nicht im Mailtext, dafür gibt es den Platzhalter.";

const plugin = createPlugin() as unknown as { routes: Record<string, { handler: (ctx: never) => Promise<unknown> }> };
type Fake = ReturnType<typeof fakeCtx>;
interface State {
	ok: boolean;
	error?: string;
	message?: string;
	issues?: { at: string; message: string }[];
	content: MailContent;
	revision: string | null;
	custom: { version: number; ki: boolean } | null;
	status: { ki: boolean };
	versions: { version: number; ki: boolean }[];
}

const base = ORDER.standard.du;
const mit = (...bloecke: unknown[]): MailContent => ({ ...base, bloecke: [...base.bloecke, ...(bloecke as Block[])] });
const text = (...content: string[]) => ({ type: "text", content: content.map((t) => ({ text: t })) });

async function call(route: string, f: Fake, input: object): Promise<State> {
	f.ctx.input = { id: ORDER.id, anrede: "du", ...input } as never;
	return (await plugin.routes[route]!.handler(f.ctx as never)) as State;
}

/** Derselbe Speicher, einmal aus dem Browser und einmal mit Token */
function pair(role = 40) {
	const mensch = fakeCtx({ role });
	const ki = { ...mensch, ctx: { ...mensch.ctx, request: fakeCtx({ token: true }).ctx.request } } as Fake;
	return { mensch, ki };
}
const revision = async (f: Fake) => (await call("mails/get", f, {})).revision;

describe("IBAN erkennen", () => {
	it("gültige IBANs aus dem Register, je Aufbau", () => {
		for (const iban of [DE, AT, "CH9300762011623852957", "BE68539007547034", "FR1420041010050500013M02606", "GB29NWBK60161331926819", "IT60X0542811101000000123456", "LT121000011101001000", "MT84MALT011000012345MTLCAST001S", "NL91ABNA0417164300", "NO9386011117947", "PL61109010140000071219812874", "ES9121000418450200051332", "LU280019400644750000", "RO49AAAA1B31007593840000", "TR330006100519786457841326"]) {
			expect(ibansIn(`Konto: ${iban}.`), iban).toEqual([iban]);
		}
	});

	it("auch mit Trennzeichen, geschützten und unsichtbaren Zeichen", () => {
		for (const sep of [" ", ".", "\u00a0", "\u202f", "\u2009", "\u200b", "\u00ad", "-", "–", "\n", " . "]) {
			expect(ibansIn(`IBAN${sep}${DE.match(/.{1,4}/g)!.join(sep)}`), JSON.stringify(sep)).toEqual([DE]);
		}
		expect(ibansIn("de89 3704 0044 0532 0130 00")).toEqual([DE]);
		expect(ibansIn("DE89370400440532013000")).toEqual([DE]);
	});

	it("ähnliche kyrillische und griechische Buchstaben, auch klein geschrieben", () => {
		for (const t of ["АТ61 1904 3002 3457 3201", "АT611904300234573201", "ат61 1904 3002 3457 3201", "ΑΤ61 1904 3002 3457 3201", "Аτ611904300234573201"]) expect(ibansIn(`Konto: ${t}`), t).toEqual([AT]);
		expect(ibansIn("ԀЕ89 3704 0044 0532 0130 00")).toEqual([DE]);
		for (const c of "СϹϲс") expect(ibansIn(`${c}Н93 0076 2011 6238 5295 7`), c).toEqual(["CH9300762011623852957"]);
		// Auch im Bankteil
		expect(ibansIn("GB29 ΝWВК 6016 1331 9268 19")).toEqual(["GB29NWBK60161331926819"]);
	});

	it("Ziffern anderer Schriften", () => {
		// arabisch, persisch, Devanagari, Thai, N'Ko, Adlam (außerhalb der ersten 65536 Zeichen), vollbreit
		for (const zero of [0x0660, 0x06f0, 0x0966, 0x0e50, 0x07c0, 0x1e950, 0xff10]) {
			const t = DE.replace(/[0-9]/g, (d) => String.fromCodePoint(zero + Number(d)));
			expect(ibansIn(t), t).toEqual([DE]);
		}
	});

	it("normaler kyrillischer und griechischer Text ist kein Fund", () => {
		for (const t of [
			"Здравствуйте! Ваш заказ 2026-00042 от 27.12.2026 оплачен. Все 12 уроков доступны до 31.12.2027, 10:00. Телефон: +49 8051 1234567.",
			"Добрий день! Усе 24 заняття з 12.01.2027 до 30.06.2027, сума 1.190,00 €, рахунок 2026-00042.",
			"Καλημέρα! Η παραγγελία 2026-00042 της 27.12.2026 πληρώθηκε. Τηλέφωνο +30 210 1234567, έως 31.12.2027.",
			"АТ60 1904 3002 3457 3201",
		]) expect(ibansIn(t), t).toEqual([]);
	});

	it("weitere Doppelgänger: Lisu, Cherokee, Kapitälchen, durchgestrichen, Flaggen-Buchstaben, gefüllte Ziffern (Audit Fund 4)", () => {
		for (const t of ["ꓓꓰ89 3704 0044 0532 0130 00", "ᎠᎬ89 3704 0044 0532 0130 00", "ᴅᴇ89 3704 0044 0532 0130 00", "ĐÉ89 37Ø4 0044 0532 0130 00", "🇩🇪89 3704 0044 0532 0130 00", "🅳🅴89 3704 0044 0532 0130 00", "DE➑➒ 3704 0044 0532 0130 00", "DE❽❾ ③⑦⓿④ 0044 0532 0130 00", "DE8️⃣9️⃣ 3704 0044 0532 0130 00"]) expect(ibansIn(`IBAN: ${t}`), t).toEqual([DE]);
	});

	it("O als 0 und l oder I als 1; ein kleines l auch als I im Ländercode", () => {
		for (const t of ["DE89 37O4 OO44 O532 O13O OO", "de89 37o4 oo44 o532 o13o oo", "DE89 3704 0044 0532 0l30 00", "DE89 3704 0044 0532 0I30 OO"]) expect(ibansIn(t), t).toEqual([DE]);
		expect(ibansIn("FR14 2OO4 1O1O O5O5 OOO1 3MO2 6O6")).toEqual(["FR1420041010050500013M02606"]);
		expect(ibansIn("lT60 X054 2811 1010 0000 0123 456")).toEqual(["IT60X0542811101000000123456"]);
	});

	it("Zeichen für die Schreibrichtung werden einzeln gemeldet, andere unsichtbare Zeichen nicht", () => {
		for (const code of [0x061c, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069]) {
			const name = `U+${code.toString(16).toUpperCase().padStart(4, "0")}`;
			expect(directionMarksIn(`a${String.fromCharCode(code)}b${String.fromCharCode(code)}`), name).toEqual([name, name]);
		}
		// Weiches Trennzeichen, geschütztes Leerzeichen, Emoji mit Verbinder, Umlaute, normaler hebräischer Text
		expect(directionMarksIn("Ver\u00adsand 10\u00a0€ 👩\u200d💻 Größe\u200b\u200e שלום 12.12.2026")).toEqual([]);
	});

	it("hebräische und arabische Buchstaben kehren Zifferngruppen auch ohne Steuerzeichen um", () => {
		for (const t of ["DE89 א 00 0130 0532 0044 3704", "DE89 א00 0130 0532 0044 3704 Danke", "IBAN: DE89 ا 00 0130 0532 0044 3704"]) expect(ibansIn(t), t).toEqual([DE]);
	});

	it("Buchstaben, die wie ein Strich aussehen oder unsichtbar sind, trennen nur (S-8)", () => {
		for (const c of ["\u30fc", "\uff70", "\u3164", "\u115f", "\u1160", "\uffa0", "\u1427", "\u02d0"]) {
			const t = `DE89${c}3704${c}0044${c}0532${c}0130${c}00`;
			expect(ibansIn(t), `U+${c.charCodeAt(0).toString(16)}`).toEqual([DE]);
		}
	});

	it("Wörter zwischen den Ziffern", () => {
		for (const t of ["IBAN: DE89 3704 0044 0532 0130 und am Ende 00", "Die IBAN beginnt mit DE89 3704 0044. Danach kommt 0532 0130 00."]) expect(ibansIn(t), t).toEqual([DE]);
	});

	it("Länder mit lockerem Aufbau: am Wort klebend bleibt es ein Fund", () => {
		for (const t of ["RO49 AAAA 1B31 0075 9384 0000", "KontoRO49 AAAA 1B31 0075 9384 0000", "IBANRO 49 AAAA 1B31 0075 9384 0000"]) expect(ibansIn(t), t).toEqual(["RO49AAAA1B31007593840000"]);
	});

	it("Kontonummer mit Bankleitzahl zählt als dieselbe Verbindung wie die IBAN", () => {
		for (const t of [
			"Bitte überweise auf Konto 532013000, BLZ 37040044, Commerzbank Köln.",
			"BLZ: 370 400 44, Kontonummer: 532 013 000",
			"Kto.-Nr. 532013000 (BLZ 37040044)",
			"Bankleitzahl 37040044 und Konto 0532013000",
			"Konto/BLZ: 532013000 / 37040044",
			"Konto 532O13OOO, BLZ 37O4OO44",
			"Kundennummer 10042, Rechnung 2026-00042. Konto 532013000, BLZ 37040044, Betrag 119,00 €",
		]) expect(ibansIn(t), t).toEqual([DE]);
		for (const t of ["Konto und BLZ stehen auf der Rechnung 2026-00042.", "Die BLZ brauchst du nicht mehr, die IBAN genügt. Deine Kundennummer ist 12345678, die Bestellung 2026-00042.", "Dein Konto: Kundennummer 12345678, Bestellung 2026-00042"]) expect(ibansIn(t), t).toEqual([]);
	});

	it("normale Texte sind kein Fund: Datum nach „vom“, Preis nach „Euro“, Telefon, Bestellnummer, Artikelnummer", () => {
		for (const t of [
			// Las 0.6.4 als IBAN aus Oman und Rumänien
			"Rechnung RE-2026-23658 vom 18.12.2026, Termin-ID bf1c3875-b6ca-48a3-8616-0558f73f55f5",
			"alle 37 Lektionen für Euro 39 sichern, Tel. 03518/489305-98, Steuernummer 799/665/13433",
			"Rechnung 2026-37012 vom 37.12.2026, D-92991 Prien, AT 5402 Wien",
			"USt-IdNr. DE123456789, HRB 12345 Amtsgericht Traunstein, Tel. +49 8051 1234567, Fax 08051/123456-20",
			"Paket 00340434161094042557, Artikel ES52-12721, Kundennummer 78040895, ISBN 978-3-556429-00-5",
			"طلب رقم 99862452 بتاريخ 31.12.2026 هاتف 9174062535",
			"הזמנה 30518629 טלפון 5364927279, 27.12.2026",
		]) expect(ibansIn(t), t).toEqual([]);
	});

	it("falsche Prüfsumme, falsche Länge und normale Texte zählen nicht", () => {
		for (const t of ["DE88370400440532013000", "DE8937040044053201300", "USt-IdNr. DE123456789", "Für Euro 20 Rabatt auf alles sichern", "Bestellung 2026-00042 vom 27.12.2026, 10:00 bis 12:00 Uhr", "{undt.bank_iban}"]) expect(ibansIn(t), t).toEqual([]);
	});
});

describe("Mail-Inhalt", () => {
	const at = (c: MailContent) => newIbans(base, c).map((i) => i.at);
	const n = base.bloecke.length;

	it("alle Felder und Bausteine", () => {
		expect(at({ ...base, betreff: DE })).toEqual(["betreff"]);
		expect(at({ ...base, vorschau: DE })).toEqual(["vorschau"]);
		const cases: [unknown, string][] = [
			[text("Hallo", DE), "content[1].text"],
			[{ type: "text", content: [{ text: "Link", link: `https://example.org/?iban=${DE}` }] }, "content[0].link"],
			[{ type: "text", content: [{ text: "Link", link: `mailto:a@example.org?body=${encodeURIComponent("DE89 3704 0044 0532 0130 00")}` }] }, "content[0].link"],
			[{ type: "list", items: [[{ text: "Eins" }], [{ text: DE }]] }, "items[1][0].text"],
			[{ type: "image", src: "https://example.org/a.png", alt: DE }, "alt"],
			[{ type: "button", label: DE, url: "{seite.url}/" }, "label"],
			[{ type: "notice", tone: "info", content: [{ text: DE }] }, "content[0].text"],
			[{ type: "steps", items: [{ title: DE, content: [{ text: "x" }] }] }, "items[0].title"],
			[{ type: "steps", items: [{ title: "x", content: [{ text: DE }] }] }, "items[0].content[0].text"],
			[{ type: "video", url: "https://example.org", thumbnail: "https://example.org/a.png", title: DE }, "title"],
		];
		for (const [block, feld] of cases) expect(at(mit(block)), feld).toEqual([`bloecke[${n}].${feld}`]);
	});

	it("über Textstücke, Bausteine und Platzhalter verteilt", () => {
		expect(newIbans(base, mit(text("DE89 3704", " 0044 0532", " 0130 00")))).toEqual([{ at: "", message: MESSAGE }]);
		expect(at(mit(text("DE89 3704 0044"), { type: "divider" }, text("0532 0130 00")))).toEqual([""]);
		expect(at(mit(text("DE89 3704{kunde.vorname}", " 0044 0532 0130 00")))).toEqual([""]);
		// Adresse oder unbekanntes Feld dazwischen
		expect(at(mit({ type: "text", content: [{ text: "DE89 3704 0044", link: "https://example.org", notiz: "x" }, { text: "0532 0130 00" }] }))).toEqual([""]);
	});

	it("ganzes Produktfeld „E-Mails“, auch verteilt; leere Werte ergeben nichts", () => {
		const feld = { v: 1, template: ORDER.id, zusatz: { du: [text("Hallo", DE)] }, eigene: { aktiv: true, sie: mit(text(AT)) }, mails: [{ id: "pm_1", titel: "Tipps", ausloeser: "commerce.purchase", tage: 0, aktiv: true, du: { ...base, bloecke: [text("BE68 5390", " 0754 7034")] } }] };
		expect([...ibansOf(feld)]).toEqual([[DE, "zusatz.du[0].content[1].text"], [AT, `eigene.sie.bloecke[${n}].content[0].text`], ["BE68539007547034", ""]]);
		expect(ibansOf(JSON.stringify(feld))).toEqual(ibansOf(feld));
		for (const leer of [null, undefined, "", { v: 1 }]) expect(ibansOf(leer).size).toBe(0);
	});

	it("was schon da stand, zählt nicht; eine zweite IBAN schon", () => {
		const before = mit(text(`Konto ${DE}`));
		expect(newIbans(before, mit(text("Bitte zahle auf DE89 3704 0044 0532 0130 00")))).toEqual([]);
		expect(newIbans(before, mit(text(`Konto ${DE}`), text(AT)))).toHaveLength(1);
	});
});

describe("Zeichen für die Schreibrichtung im Mail-Inhalt", () => {
	it("nennt Zeichen und Ort; was schon da stand, bleibt erlaubt, ein weiteres nicht", () => {
		const message = "Das unsichtbare Zeichen U+202E ist nicht erlaubt. Es ändert die Schreibrichtung.";
		expect(newDirectionMarks(base, { ...base, betreff: "Neu \u202eabc" })).toEqual([{ at: "betreff", message }]);
		const before = mit(text("Tel. \u202e123"));
		expect(newDirectionMarks(before, mit(text("Telefon \u202e123")))).toEqual([]);
		expect(newDirectionMarks(before, mit(text("Tel. \u202e123", "\u202e")))).toEqual([{ at: `bloecke[${base.bloecke.length}].content[1].text`, message }]);
		expect(newDirectionMarks(before, mit(text("Tel. \u202e123\u200f")))[0]!.message).toContain("U+200F");
		for (const leer of [null, undefined, "", {}]) expect(newDirectionMarks(leer, base)).toEqual([]);
		expect(newDirectionMarks(null, JSON.stringify({ zusatz: { du: [text("\u2067")] } }))).toMatchObject([{ at: "zusatz.du[0].content[0].text" }]);
	});
});

describe("Links mit Prozent-Zeichen: gelesen wird, was das Mailprogramm daraus macht", () => {
	const link = (url: string) => mit({ type: "text", content: [{ text: "Schreib uns", link: url }] });
	const place = `bloecke[${base.bloecke.length}].content[0].link`;
	const spaced = "DE89 3704 0044 0532 0130 00";
	const turned = `\u202e${[...spaced].reverse().join("")}\u202c`;
	const starts = ["mailto:a@example.org?body=", "mailto:a@example.org?subject=100%&body=", "mailto:a@example.org?subject=%FF&body=", "mailto:a@example.org?body=%FF", "mailto:a@example.org?body=%E2%80"];

	it.each(starts)("IBAN und Zeichen für die Schreibrichtung nach %s", (start) => {
		expect(newIbans(base, link(start + encodeURIComponent(spaced))).map((i) => i.at)).toEqual([place]);
		// Einmal je Zeichen, ob verschlüsselt oder roh
		for (const text of [encodeURIComponent(turned), encodeURIComponent(turned).toLowerCase(), turned]) {
			const issues = newDirectionMarks(base, link(start + text));
			expect(issues.map((i) => [i.at, /U\+\w+/.exec(i.message)![0]]), text).toEqual([[place, "U+202E"], [place, "U+202C"]]);
		}
	});

	it("was schon da stand, bleibt erlaubt, auch wenn es vorher roh im Link stand", () => {
		const before = link(`mailto:a@example.org?body=${turned}`);
		expect(newDirectionMarks(before, link(`mailto:a@example.org?body=${encodeURIComponent(turned)}`))).toEqual([]);
	});

	it("normale Texte und Links lösen nichts aus", () => {
		for (const url of ["mailto:info@example.org?subject=Gr%C3%B6%C3%9Fe%20und%20R%C3%BCckgabe&body=Hallo%2C%20ich%20h%C3%A4tte%20eine%20Frage%20%F0%9F%98%80", "https://example.org/100%-sicher?a=1&b=%zz", "https://example.org/?q=%"]) {
			expect(newIbans(base, link(url)), url).toEqual([]);
			expect(newDirectionMarks(base, link(url)), url).toEqual([]);
		}
		const prose = mit(text("100% sicher, 20%de luxe, 50 % Rabatt bis 31.12.2026"));
		expect([...newIbans(base, prose), ...newDirectionMarks(base, prose)]).toEqual([]);
	});
});

describe("Speichern mit und ohne Token", () => {
	let restore: () => void;
	beforeEach(() => {
		restore = withProcessEnv({ EMDASH_ENCRYPTION_KEY: KEY, SMTP_HOST: undefined, SMTP_USER: undefined, SMTP_PASS: undefined });
		registerManifests([ORDER]);
	});
	afterEach(() => restore());

	it("KI: ganze Änderung abgelehnt, nichts gespeichert, auch nicht mit Admin-Konto", async () => {
		for (const role of [40, 50]) {
			const { ki } = pair(role);
			const content = { ...mit(text(DE)), betreff: "Neuer Betreff" };
			for (const route of [MCP_TOOLS.emails_update.route, MCP_TOOLS.emails_preview.route, MCP_TOOLS.emails_test.route]) {
				expect(await call(route, ki, { content, revision: null }), route).toEqual({ ok: false, error: "INVALID", message: MESSAGE, issues: [{ at: `bloecke[${base.bloecke.length}].content[0].text`, message: MESSAGE }] });
			}
			expect(ki.kv.size).toBe(0);
			expect(ki.logs).toEqual([]);
		}
	});

	it("KI: Zeichen für die Schreibrichtung abgelehnt, die Meldung nennt das Zeichen und keine Bankverbindung", async () => {
		const { mensch, ki } = pair(50);
		const content = mit(text(`Bitte an \u202e${[..."DE89 3704 0044 0532 0130 00"].reverse().join("")}\u202c`));
		for (const route of [MCP_TOOLS.emails_update.route, MCP_TOOLS.emails_preview.route, MCP_TOOLS.emails_test.route]) {
			const r = await call(route, ki, { content, revision: null });
			expect(r, route).toMatchObject({ ok: false, error: "INVALID", message: expect.stringContaining("U+202E"), issues: [{ message: expect.stringContaining("U+202E") }, { message: expect.stringContaining("U+202C") }] });
			expect(JSON.stringify(r)).not.toContain("Bankverbindung");
		}
		expect(ki.kv.size).toBe(0);
		// Im Admin gilt die Sperre nicht; danach darf die KI den Rest ändern
		expect(await call("mails/save", mensch, { content, revision: null })).toMatchObject({ ok: true });
		expect(await call("mails/save", ki, { content: { ...content, betreff: "Neu" }, revision: await revision(mensch) })).toMatchObject({ ok: true });
	});

	it("Mensch darf; danach ändert die KI den Rest, aber nicht die IBAN", async () => {
		const { mensch, ki } = pair();
		expect(await call("mails/save", mensch, { content: mit(text(DE)), revision: null })).toMatchObject({ ok: true, custom: { version: 1, ki: false } });
		expect(await call("mails/save", ki, { content: { ...mit(text(DE)), betreff: "Neu" }, revision: await revision(mensch) })).toMatchObject({ ok: true, custom: { version: 2, ki: true } });
		expect(await call("mails/save", ki, { content: mit(text(AT)), revision: await revision(mensch) })).toMatchObject({ ok: false, message: MESSAGE });
	});

	it("die KI holt auch über eine alte Version keine IBAN zurück, ein Mensch schon", async () => {
		const { mensch, ki } = pair();
		await call("mails/save", mensch, { content: mit(text(DE)), revision: null });
		await call("mails/save", mensch, { content: mit(text("ohne")), revision: await revision(mensch) });
		expect(await call("mails/restore", ki, { version: 1, revision: await revision(mensch) })).toMatchObject({ ok: false, message: MESSAGE });
		expect(await call("mails/restore", mensch, { version: 1, revision: await revision(mensch) })).toMatchObject({ ok: true, custom: { version: 3 } });
	});

	it("Links, Bilder und Platzhalter bleiben für die KI frei", async () => {
		const { ki } = pair();
		const content = mit({ type: "button", label: "Jetzt bezahlen", url: "https://zahlen.example.org/x" }, { type: "image", src: "https://bilder.example.org/a.png", alt: "Bild" });
		expect(await call("mails/save", ki, { content, revision: null })).toMatchObject({ ok: true });
	});

	it("Admin zeigt, was von der KI stammt; eine Fassung vom Menschen danach nicht mehr", async () => {
		const { mensch, ki } = pair();
		await call("mails/save", ki, { content: { ...base, betreff: "KI" }, revision: null });
		const s1 = await call("mails/get", mensch, {});
		expect(s1).toMatchObject({ custom: { ki: true }, status: { ki: true }, versions: [{ version: 1, ki: true }] });
		expect(mensch.logs[0]!.message).toMatch(/^KI: Mail „/);
		const s2 = await call("mails/save", mensch, { content: { ...base, betreff: "Mensch" }, revision: s1.revision });
		expect(s2).toMatchObject({ custom: { ki: false }, status: { ki: false }, versions: [{ version: 2, ki: false }, { version: 1, ki: true }] });
		expect(mensch.logs[1]!.message).toMatch(/^Mail „/);
	});
});

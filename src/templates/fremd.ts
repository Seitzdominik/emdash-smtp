/**
 * Was in einer Mail nach draußen führt (ab 0.7.0): Links, Bilder, E-Mail-Adressen, Telefonnummern und Kontodaten. Schreibt
 * eine KI davon etwas neu in eine Mail, wird die Fassung nur ein Vorschlag (src/vorschlag.ts).
 *
 * - Neu ist, was die geltende Fassung nicht enthält. Es zählt die ganze Adresse, nicht nur die Domain.
 * - Eigen sind die Website, ihre Mediathek und die Kontaktdaten aus den Firmendaten. Kontodaten warten immer.
 * - Was sich nicht sicher einordnen lässt, zählt als fremd.
 */
import { BAUSTEINE, MEDIA_PATH_RE, SCHRITT, TEXTSTUECK, type Feld, type FeldArt } from "./aufbau";
import type { MailBrand } from "./brand";
import { ibansIn } from "./iban";
import { ibansOf, newIbans } from "./iban-mail";
import type { Block, MailContent, MailManifest, Span } from "./types";
import { catalogOf, PLACEHOLDER_RE, placeholdersIn, textOf, type VarCatalog } from "./vars";

export type FremdArt = "link" | "bild" | "mail" | "telefon" | "konto";

/** Ein neues Ziel, wie es die Karte „Vorschlag der KI“ zeigt */
export interface Fremd {
	art: FremdArt;
	/** Domain wie geschrieben; null, wenn es keine gibt */
	domain: string | null;
	/** Technische Schreibweise der Domain (xn--…), wenn sie anders aussieht */
	technisch: string | null;
	/** Ganze Adresse, Nummer oder IBAN */
	ziel: string;
	/** Wo es steht, z. B. „Button „Termin buchen““ */
	stelle: string;
	/** Ort im Inhalt, z. B. `bloecke[2].url` */
	at: string;
	/** Das Ziel ist ein Platzhalter und steht erst beim Versand fest */
	platzhalter?: true;
	/** Nur bei Kontodaten: Steht die Verbindung in den Firmendaten? null = Firmendaten nicht lesbar */
	inFirmendaten?: boolean | null;
}

interface Fund extends Fremd {
	/** Vergleichswert: dieselbe Adresse in derselben Schreibweise */
	key: string;
	eigen: boolean;
	/** Stelle im Text: Beide Lesarten eines Platzhalters ergeben dort nur einen Eintrag */
	wo?: string;
}

type Marke = Pick<MailBrand, "origin" | "siteName" | "undt" | "undtKeys">;

interface Umfeld {
	brand: Marke;
	catalog: VarCatalog;
	host: string;
	/** Platzhalter, die das Plugin selbst als Linkziel nutzt */
	linkziele: ReadonlySet<string>;
	mails: ReadonlySet<string>;
	telefone: ReadonlySet<string>;
}

// ------------------------------------------------------------------ Felder

/** Feldnamen nach Art, aus der Tabelle in aufbau.ts: Ein neues Link- oder Bildfeld ist damit von selbst dabei */
export function feldnamen(...arten: FeldArt[]): Set<string> {
	const tabellen: Record<string, Feld>[] = [TEXTSTUECK, SCHRITT, ...Object.values(BAUSTEINE).map((b) => b.felder as Record<string, Feld>)];
	return new Set(tabellen.flatMap((felder) => Object.entries(felder).filter(([, f]) => arten.includes(f.art)).map(([name]) => name)));
}
const LINKS = feldnamen("link");
const BILDER = feldnamen("bild");
/** Stehen nie in der Mail */
const TECHNIK: ReadonlySet<string> = new Set(["type", "when", "id", "from", "tone"]);

const kurz = (text: string) => {
	const t = text.replace(/\s+/g, " ").trim();
	return t.length > 60 ? `${t.slice(0, 59)}…` : t;
};

/** Beschriftung einer Stelle aus dem Baustein oder Textstück, in dem sie steht */
function stelleVon(o: Record<string, unknown>): string {
	for (const [feld, name] of [["label", "Button"], ["alt", "Bild"], ["title", "url" in o ? "Video" : "Schritt"], ["text", "Text"]] as const) {
		if (typeof o[feld] === "string" && o[feld].trim()) return `${name} „${kurz(o[feld])}“`;
	}
	return "Text";
}

interface Besuch {
	link(url: string, at: string, stelle: string): void;
	bild(url: string, at: string, stelle: string): void;
	/** `ab`: wenn `text` nur ein Teil des Textes an dieser Stelle ist. `grenzen`: wo im ganzen Text ein Textstück endet */
	text(text: string, at: string, stelle: string, ab?: Ausschnitt, grenzen?: ReadonlySet<number>): void;
}

interface Ausschnitt {
	von: number;
	/** Was mit Abstand davor steht, z. B. „Bestellnummer: “ */
	davor: string;
}

const ABSTAND = /[^\S\uFEFF]/;

type Trennt = (a: Partial<Span>, b: Partial<Span>) => boolean;
const formatiert = (s: Partial<Span>) => Boolean(s.bold || s.italic);
/** Wo ein Programm neu zu lesen beginnt: an jedem Tag, wo sich das Aussehen ändert oder nur an Links */
const TRENNER: readonly Trennt[] = [(a, b) => formatiert(a) || formatiert(b), (a, b) => Boolean(a.bold) !== Boolean(b.bold) || Boolean(a.italic) !== Boolean(b.italic), () => false];

/** Teile, die in der Mail für sich stehen können. Was ringsum Abstand hat, liest schon der ganze Text richtig. */
function ausschnitte(stuecke: readonly Partial<Span>[], ganz: string): (Ausschnitt & { text: string })[] {
	const out = new Map<string, Ausschnitt & { text: string }>();
	for (const trennt of TRENNER) {
		let von = 0;
		let bis = 0;
		stuecke.forEach((s, i) => {
			bis += s.text!.length;
			const danach = stuecke[i + 1];
			if (danach && !s.link && !danach.link && !trennt(s, danach)) return;
			const vorn = von === 0 || ABSTAND.test(ganz[von - 1]!);
			const hinten = bis === ganz.length || ABSTAND.test(ganz[bis]!);
			if (bis > von && !(vorn && hinten)) out.set(`${von} ${bis}`, { von, text: ganz.slice(von, bis), davor: vorn ? ganz.slice(Math.max(0, von - 40), von) : "" });
			von = bis;
		});
	}
	return [...out.values()];
}

function besuche(value: unknown, at: string, besuch: Besuch, stelle = "Text"): void {
	if (Array.isArray(value)) {
		// Textstücke stehen in der Mail direkt hintereinander: zusammen lesen und so, wie Links und Fettdruck sie trennen
		const texte = value.map((v) => (v && typeof v === "object" ? (v as { text?: unknown }).text : null));
		const zusammen = value.length > 1 && texte.every((t) => typeof t === "string");
		if (zusammen) {
			const ganz = texte.join("");
			let ende = 0;
			const grenzen = new Set(texte.map((t) => (ende += (t as string).length)));
			besuch.text(ganz, at, stelle, undefined, grenzen);
			for (const { text, ...ab } of ausschnitte(value as Partial<Span>[], ganz)) besuch.text(text, at, stelle, ab, grenzen);
		}
		value.forEach((v, i) => besuche(zusammen ? { ...(v as object), text: undefined, [STELLE]: stelleVon(v as Record<string, unknown>) } : v, `${at}[${i}]`, besuch, stelle));
		return;
	}
	if (typeof value === "string") return besuch.text(value, at, stelle);
	if (!value || typeof value !== "object") return;
	const o = value as Record<string, unknown>;
	const hier = (o as { [STELLE]?: string })[STELLE] ?? stelleVon(o);
	for (const [name, v] of Object.entries(o)) {
		const ort = at ? `${at}.${name}` : name;
		if (typeof v !== "string") besuche(v, ort, besuch, name === "bloecke" ? "Text" : stelle);
		else if (LINKS.has(name)) besuch.link(v, ort, hier);
		else if (BILDER.has(name)) besuch.bild(v, ort, hier);
		else if (!TECHNIK.has(name)) besuch.text(v, ort, name === "betreff" ? "Betreff" : name === "vorschau" ? "Vorschautext" : name === "text" ? stelle : hier);
	}
}
const STELLE = Symbol("stelle");

// ------------------------------------------------------------------ Adressen

/** Host mit Port, ohne „www.“ */
const hostVon = (url: URL) => url.host.replace(/^www\./, "");

function parse(url: string): URL | null {
	try {
		return new URL(url);
	} catch {
		return null;
	}
}

/** Domain, wie sie dasteht, ohne Benutzerteil und Port. Nur für die Anzeige; verglichen wird immer die technische. */
function domainVon(roh: string, url: URL): Pick<Fremd, "domain" | "technisch"> {
	const technisch = url.hostname;
	if (!technisch.includes("xn--")) return { domain: technisch || null, technisch: null };
	const gelesen = /^(?:[a-z][a-z0-9+.-]*:[/\\]*)?([^/\\?#]*)/i.exec(roh.trim())?.[1] ?? "";
	const domain = gelesen.slice(gelesen.lastIndexOf("@") + 1).replace(/:\d*$/, "");
	// Nur zeigen, wenn wirklich genau diese Domain gemeint ist
	return parse(`https://${domain}`)?.hostname === technisch && domain.toLowerCase() !== technisch ? { domain, technisch } : { domain: technisch, technisch: null };
}

/** Führt die Adresse sicher auf die eigene Website? Mit „\“ lesen Programme sie verschieden. */
function eigeneAdresse(roh: string, url: URL, host: string): boolean {
	return !roh.includes("\\") && /^https?:$/.test(url.protocol) && !url.username && !url.password && hostVon(url) === host;
}

const mailAdresse = (text: string) => text.trim().toLowerCase();

/** Nummer ohne Trennzeichen, deutsche Vorwahl als 0 */
function nummer(text: string): string {
	const n = text.replace(/\(0\)/g, "").replace(/[^\d+]/g, "").replace(/^00/, "+");
	return n.replace(/^\+49/, "0");
}

type Treffer = Pick<Fund, "art" | "key" | "eigen" | "domain" | "technisch">;

function mailZiel(ziel: string, u: Umfeld): Treffer {
	const adresse = mailAdresse(ziel);
	return { art: "mail", key: `mailto:${adresse}`, eigen: u.mails.has(adresse), domain: null, technisch: null };
}

/** Eine feste Adresse einordnen, wie das Mailprogramm sie öffnet */
function webZiel(roh: string, u: Umfeld): Treffer {
	const schema = /^\s*(mailto|tel):(.*)$/is.exec(roh);
	if (schema) {
		// Zusätze wie Kopie oder Text sind nie eigen, die Adresse mit „?“ steht in keiner Liste
		if (schema[1]!.toLowerCase() === "mailto") return mailZiel(schema[2]!, u);
		const n = nummer(schema[2]!);
		return { art: "telefon", key: `tel:${n || schema[2]!.trim()}`, eigen: u.telefone.has(n), domain: null, technisch: null };
	}
	const url = parse(roh.trim());
	if (!url) return { art: "link", key: roh.trim().toLowerCase(), eigen: false, domain: null, technisch: null };
	// Steht dahinter noch eine Adresse, ist das Ziel nicht sicher
	const weitere = /(?:https?|ftp):|:\/\//i.test(url.pathname + url.search + url.hash);
	return { art: "link", key: url.href, eigen: !weitere && eigeneAdresse(roh, url, u.host), ...domainVon(roh, url) };
}

// ------------------------------------------------------------------ Bloßer Text, den Mailprogramme verlinken

/**
 * Endungen, die wie eine Domain aussehen, aber keine sind: Dateien und Monate („1.Januar“). Hier steht nur, was es als
 * Domainendung nicht gibt (.zip und .mov gibt es).
 */
const KEINE_DOMAIN: ReadonlySet<string> = new Set(
	"pdf doc docx xls xlsx ppt pptx odt ods odp rtf txt csv ics jpg jpeg png gif webp svg heic mp3 mp4 wav epub html htm php js css json xml exe dmg januar jänner februar märz april mai juni juli august september oktober november dezember jan feb mär mrz apr jun jul aug sep sept okt nov dez".split(" "),
);
const PUNKTE = /[.。．｡]/;

const IP = /^(?:\d{1,3}\.){3}\d{1,3}(?![\d.])/;
/** Ohne bekannte Endung verlinken manche Programme schon wegen „www.“ */
const WWW = /^www\.[\p{L}\p{N}][\p{L}\p{M}\p{N}.-]*/iu;

/** Länge der Domain am Anfang von `text` (nur Buchstaben, Ziffern, Punkte und Striche), 0 = keine */
function domainLaenge(text: string): number {
	const fest = (IP.exec(text) ?? WWW.exec(text))?.[0].replace(/[.-]+$/, "");
	if (fest) return fest.length;
	const teile = text.split(PUNKTE);
	let bis = 0;
	let ende = teile[0]!.length;
	for (let i = 1; i < teile.length; i++) {
		if (!teile[i - 1] || !teile[i]) break;
		ende += 1 + teile[i]!.length;
		const endung = teile[i]!.replace(/[-_]+$/, "");
		if ((/^\p{L}[\p{L}\p{M}]+$/u.test(endung) && !KEINE_DOMAIN.has(endung.toLowerCase())) || /^xn--[a-z0-9-]+$/i.test(endung)) bis = ende - (teile[i]!.length - endung.length);
	}
	return bis;
}

interface Stueck {
	von: number;
	bis: number;
	treffer: Treffer;
}

const SATZENDE = /[.,;:!?'’)\]}*_…]+$/;

/** Ein Teil eines Worts, der noch zu lesen ist */
interface Offen {
	wort: string;
	start: number;
	/** Hier steht sicher keine Adresse mit „https:“ und Ähnlichem mehr */
	ohneSchema?: boolean;
	/** So oft ging es schon hinter einer eigenen Adresse weiter */
	tiefe: number;
}
const MAX_TIEFE = 20;

/** Ein Wort ohne Leerzeichen nach Adressen absuchen */
function imWort(wort: string, start: number, u: Umfeld, out: Stueck[]): void {
	// Eine Liste statt Rekursion: Ein Wort kann aus sehr vielen Adressen bestehen
	const offen: Offen[] = [{ wort, start, tiefe: 0 }];
	for (let teil = offen.pop(); teil; teil = offen.pop()) teilLesen(teil, u, out, offen);
}

function teilLesen({ wort, start, ohneSchema, tiefe }: Offen, u: Umfeld, out: Stueck[], offen: Offen[]): void {
	/** Manche Programme lassen eine Adresse an Klammern, Kommas oder Symbolen enden und lesen dahinter neu. Fremde warten ohnehin. */
	const dazu = (adresse: string, treffer: Treffer, von: number) => {
		const rest = treffer.eigen ? /[^\p{L}\p{M}\p{N}/?#=&%._~:@$+-]/u.exec(adresse) : null;
		if (rest && tiefe < MAX_TIEFE) offen.push({ wort: adresse.slice(rest.index + rest[0].length), start: von + rest.index + rest[0].length, tiefe: tiefe + 1 });
		// Zu verschachtelt, um sie sicher einzuordnen: wartet
		if (rest && tiefe >= MAX_TIEFE) out.push({ von, bis: von + adresse.length, treffer: { ...treffer, eigen: false } });
		else out.push({ von, bis: von + (rest ? rest.index : adresse.length), treffer });
	};
	const schema = ohneSchema ? null : /(?:https?|ftp):(?=[^.,;:!?)])|[a-z][a-z0-9+-]{0,30}:\/\/|(?:mailto|tel|sms|callto|facetime|whatsapp|skype|sips?):(?=.)/i.exec(wort);
	if (schema) {
		offen.push({ wort: wort.slice(0, schema.index), start, ohneSchema: true, tiefe });
		const adresse = wort.slice(schema.index).replace(SATZENDE, "");
		dazu(adresse, webZiel(adresse, u), start + schema.index);
		return;
	}
	const at = wort.indexOf("@");
	if (at > 0) {
		const lokal = /[\p{L}\p{N}._%+'&/=?^~!#$*{}|-]+$/u.exec(wort.slice(Math.max(0, at - 64), at))?.[0] ?? "";
		const hinter = /^[\p{L}\p{M}\p{N}_.。．｡-]+/u.exec(wort.slice(at + 1))?.[0] ?? "";
		const domain = domainLaenge(hinter);
		if (lokal && domain) {
			const von = at - lokal.length;
			const bis = at + 1 + domain;
			out.push({ von: start + von, bis: start + bis, treffer: mailZiel(wort.slice(von, bis), u) });
			offen.push({ wort: wort.slice(0, von), start, ohneSchema: true, tiefe }, { wort: wort.slice(bis), start: start + bis, ohneSchema: true, tiefe });
			return;
		}
	}
	// Domains aus Symbolen („❤.example“)
	for (const m of wort.matchAll(/\p{So}\p{M}?\.\p{L}{2,}/gu)) out.push({ von: start + m.index, bis: start + m.index + m[0].length, treffer: webZiel(`https://${m[0]}`, u) });
	let bisher = 0;
	for (const m of wort.matchAll(/[\p{L}\p{M}\p{N}_.。．｡-]+/gu)) {
		if (m.index < bisher) continue;
		// Leere Teile („Warte...dann“) trennen
		let ort = m.index;
		for (const teil of m[0].split(/([.。．｡]{2,}|^[-_.。．｡]+)/)) {
			const laenge = domainLaenge(teil);
			if (laenge) {
				const pfad = ort + laenge === m.index + m[0].length ? (/^(?::\d+)?(?:[/?#].*)?/s.exec(wort.slice(ort + laenge))![0].replace(SATZENDE, "")) : "";
				const roh = teil.slice(0, laenge) + pfad;
				dazu(roh, webZiel(`https://${roh}`, u), start + ort);
				bisher = ort + roh.length;
			}
			ort += teil.length;
		}
	}
}

const TELEFON = /(?<![\p{L}\p{N}]|\d{4}[-_/.])(?:\+|\(?0)(?:[\d()/.·•−*\p{Pd}]|[^\S\n])*\d/gu;
const TAG = "(?:0?[1-9]|[12]\\d|3[01])";
const MONAT = "(?:0?[1-9]|1[0-2])";
const JAHR = "(?:19|20)\\d\\d";
const ZEIT = `(?:${TAG}\\.[^\\S\\n]?${MONAT}\\.(?:[^\\S\\n]?${JAHR}|\\d\\d)?|${TAG}/${MONAT}/${JAHR}|${JAHR}-${MONAT}-${TAG}|${MONAT}[./]${JAHR}|(?:[01]?\\d|2[0-4])[.:][0-5]\\d)`;
/** Nur Daten und Uhrzeiten, auch als Zeitraum („01.01.2027 – 05.01.2027“); am Ende darf eine Uhrzeit angeschnitten sein */
const NUR_ZEIT = new RegExp(`^\\(?${ZEIT}(?:[\\s()/–-]+${ZEIT})*(?:[\\s()/–-]+\\d{1,2})?$`);
/** Davor steht, dass es eine andere Nummer ist („Bestellnummer 0012345678“, „RE-0012345“) */
const ANDERE_NUMMER = /(?:bestell|auftrags?|rechnungs?|kunden|artikel|beleg|vertrags?|mitglieds?|sendungs?|teilnehmer|kurs|steuer)[-\s]?(?:nummer|nr\.?)\s?[:#]?\s?$/i;
const KUERZEL = /(?<!\p{L})(?:RE|RG|AR|GS|ST|AB|AN|LS|BE|KD|INV|ORD)[-_/]$/u;

const istZiffer = (code: number) => /\p{Nd}/u.test(String.fromCharCode(code));
/** Ziffern anderer Schriften als 0–9, Länge bleibt gleich */
const ziffern = (text: string) =>
	text.replace(/＋/g, "+").replace(/(?![0-9])\p{Nd}/gu, (z) => {
		if (z.length > 1) return z;
		let n = 0;
		while (istZiffer(z.charCodeAt(0) - n - 1)) n++;
		return String(n % 10);
	});

function telefonnummern(roh: string, u: Umfeld, out: Stueck[], kontext: string): void {
	const text = ziffern(roh);
	for (const m of text.matchAll(TELEFON)) {
		const n = nummer(m[0]);
		if (n.replace(/\D/g, "").length < 7 || /^\(?000/.test(m[0]) || NUR_ZEIT.test(m[0])) continue;
		const davor = (m.index < 40 ? kontext : "") + text.slice(Math.max(0, m.index - 40), m.index);
		if (/^[\d/]+$/.test(m[0]) && (ANDERE_NUMMER.test(davor) || KUERZEL.test(davor))) continue;
		out.push({ von: m.index, bis: m.index + m[0].length, treffer: { art: "telefon", key: `tel:${n}`, eigen: u.telefone.has(n), domain: null, technisch: null } });
	}
}

/** Adressen und Nummern in einem fertigen Text; `davor` steht mit Abstand davor */
function imText(text: string, u: Umfeld, davor = ""): Stueck[] {
	const out: Stueck[] = [];
	for (const m of text.matchAll(/[^\s<>"„“”«»‹›\u0001]+/g)) imWort(m[0], m.index, u, out);
	out.sort((a, b) => a.von - b.von);
	// Gefundene Adressen ausblenden, darin steckt keine eigene Telefonnummer
	let rest = "";
	for (const s of out) {
		if (s.von > rest.length) rest += text.slice(rest.length, s.von);
		if (s.bis > rest.length) rest += "\u0001".repeat(s.bis - rest.length);
	}
	telefonnummern(rest + text.slice(rest.length), u, out, davor);
	return out;
}

// ------------------------------------------------------------------ Platzhalter

interface Eingesetzt {
	text: string;
	/** Woher jedes Stück kommt: fester Text oder Wert eines Platzhalters */
	teile: { von: number; bis: number; quelle: number; laenge: number; wert: boolean }[];
}

/** Platzhalter durch `wert(name)` und unsichtbare Zeichen durch `unsichtbar` ersetzen, mit Rückweg zum ursprünglichen Text */
function einsetzen(text: string, wert: (name: string) => string, unsichtbar = "", geteilt = (_von: number, _bis: number) => false): Eingesetzt {
	const teile: Eingesetzt["teile"] = [];
	let out = "";
	const dazu = (s: string, quelle: number, laenge: number, istWert: boolean) => {
		if (!laenge) return;
		teile.push({ von: out.length, bis: out.length + s.length, quelle, laenge, wert: istWert });
		out += s;
	};
	let ende = 0;
	for (const m of text.matchAll(new RegExp(`${PLACEHOLDER_RE.source}|\\p{Cf}+`, "gu"))) {
		// Die Mail ersetzt Platzhalter je Textstück, alles andere bleibt als Text stehen
		if (m[1] && geteilt(m.index, m.index + m[0].length)) continue;
		dazu(text.slice(ende, m.index), ende, m.index - ende, false);
		dazu(m[1] ? wert(m[1]) : unsichtbar, m.index, m[0].length, true);
		ende = m.index + m[0].length;
	}
	dazu(text.slice(ende), ende, text.length - ende, false);
	return { text: out, teile };
}

/** Ursprünglicher Text einer Fundstelle; null, wenn sie ganz aus dem Wert eines Platzhalters kommt */
function urspruenglich(text: string, e: Eingesetzt, s: Stueck): { von: number; text: string } | null {
	// Die Stücke sind sortiert: das erste suchen, das hinter dem Anfang endet
	let ab = 0;
	for (let bis = e.teile.length; ab < bis; ) {
		const mitte = (ab + bis) >> 1;
		if (e.teile[mitte]!.bis > s.von) bis = mitte;
		else ab = mitte + 1;
	}
	let nach = ab;
	while (nach < e.teile.length && e.teile[nach]!.von < s.bis) nach++;
	const dabei = e.teile.slice(ab, nach);
	if (dabei.length === 1 && dabei[0]!.wert) return null;
	const von = dabei[0]!;
	const bis = dabei[dabei.length - 1]!;
	const start = von.wert ? von.quelle : von.quelle + s.von - von.von;
	const stop = bis.wert ? bis.quelle + bis.laenge : bis.quelle + s.bis - bis.von;
	return { von: start, text: text.slice(start, stop) };
}

const EIGENE = "https://eigene-website.invalid";

/** Wert eines Platzhalters für die zweite Lesart: Website und Firmendaten echt, der Rest als Beispiel */
function werte(u: Umfeld): (name: string) => string {
	return (name) => {
		if (name === "seite.url") return u.brand.origin ?? EIGENE;
		if (name === "seite.name") return u.brand.siteName;
		if (name.startsWith("undt.")) return u.brand.undt(name.slice(5));
		return textOf(u.catalog.vars.get(name)?.beispiel);
	};
}

// ------------------------------------------------------------------ Alles zusammen

function umfeld(manifest: MailManifest, brand: Marke): Umfeld {
	const origin = parse(brand.origin ?? EIGENE)!;
	const u: Umfeld = { brand, catalog: catalogOf(manifest, brand.undtKeys), host: hostVon(origin), linkziele: new Set(), mails: new Set(), telefone: new Set() };
	const linkziele = new Set(["seite.url", ...manifest.variablen.filter((v) => v.secret === true).map((v) => v.name)]);
	const plugin: Besuch = {
		link: (url) => {
			const [name] = placeholdersIn(url);
			if (name && url === `{${name}}`) linkziele.add(name);
		},
		bild: () => {},
		text: () => {},
	};
	const bausteine: (readonly Block[] | undefined)[] = manifest.bausteine.flatMap((b) => [b.inhalt?.du, b.inhalt?.sie]);
	besuche([manifest.standard, ...bausteine], "", plugin);
	const mails = new Set<string>();
	const telefone = new Set<string>();
	for (const key of brand.undtKeys ?? []) {
		for (const { treffer } of imText(brand.undt(key), u)) {
			if (treffer.art === "mail") mails.add(treffer.key.slice("mailto:".length));
			if (treffer.art === "telefon") telefone.add(treffer.key.slice("tel:".length));
		}
	}
	return { ...u, linkziele, mails, telefone };
}

function linkFund(url: string, u: Umfeld): Omit<Fund, "at" | "stelle"> {
	const [name] = placeholdersIn(url);
	if (name && url === `{${name}}`) {
		// Was aus den Daten kommt, kann von Kund:innen stammen. Eigen ist nur, was das Plugin selbst als Link einsetzt.
		const wert = name.startsWith("undt.") ? u.brand.undt(name.slice(5)) : "";
		const fest = wert ? webZiel(wert, u) : null;
		return { art: fest?.art ?? "link", key: url, eigen: u.linkziele.has(name) || fest?.eigen === true, domain: fest?.domain ?? null, technisch: fest?.technisch ?? null, ziel: wert ? `${url} (${wert})` : url, platzhalter: true };
	}
	const text = einsetzen(url, werte(u)).text;
	const t = webZiel(text, u);
	// Die technische Adresse zeigen, wie das Mailprogramm sie öffnet; mit Platzhaltern so, wie sie in der Vorlage steht
	return { ...t, ziel: name || t.art !== "link" ? url.trim().replace(/^(?:mailto|tel):/i, "") : t.key };
}

function bildFund(url: string, u: Umfeld): Omit<Fund, "at" | "stelle"> {
	if (MEDIA_PATH_RE.test(url)) return { art: "bild", key: url, eigen: true, domain: null, technisch: null, ziel: url };
	return { ...webZiel(url, u), art: "bild", ziel: parse(url)?.href ?? url };
}

/** Alle Ziele eines Inhalts. `feld` = Link- oder Bildfeld, `text` = bloßer Text. */
function sammle(content: MailContent, u: Umfeld): { feld: Fund[]; text: Fund[] } {
	const feld: Fund[] = [];
	const text: Fund[] = [];
	besuche(content, "", {
		link: (url, at, stelle) => feld.push({ ...linkFund(url, u), at, stelle }),
		bild: (url, at, stelle) => feld.push({ ...bildFund(url, u), at, stelle }),
		text: (t, at, stelle, ab, grenzen) => {
			const geteilt = (von: number, bis: number) => {
				if (grenzen) for (let i = von + 1; i < bis; i++) if (grenzen.has((ab?.von ?? 0) + i)) return true;
				return false;
			};
			// Platzhalter können leer sein: einmal mit und einmal ohne Wert lesen
			const voll = werte(u);
			const leer = (name: string) => (name === "seite.url" ? voll(name) : "");
			// Unsichtbare Zeichen verbinden in manchen Programmen und trennen in anderen
			const lesarten = (/\p{Cf}/u.test(t) ? ["", " "] : [""]).flatMap((z) => [einsetzen(t, voll, z, geteilt), einsetzen(t, leer, z, geteilt)]);
			for (const e of lesarten) {
				for (const s of imText(e.text, u, ab?.davor)) {
					const quelle = urspruenglich(t, e, s);
					if (!quelle) continue;
					const { domain, technisch } = s.treffer;
					// Eine Domain, in der ein Beispielwert steckt, nicht als Ziel ausgeben
					const steht = domain !== null && quelle.text.toLowerCase().includes(domain.toLowerCase());
					text.push({ ...s.treffer, domain: steht ? domain : null, technisch: steht ? technisch : null, ziel: quelle.text, stelle, at, wo: `${at} ${(ab?.von ?? 0) + quelle.von}` });
				}
			}
		},
	});
	return { feld, text };
}

/** Kommt ein Bild von der eigenen Website? Für die Vorschau, die fremde Bilder nicht lädt. */
export function eigenesBild(src: string, origin: string | null): boolean {
	const eigen = parse(origin ?? "");
	const url = parse(src);
	return Boolean(eigen && url && eigeneAdresse(src, url, hostVon(eigen)));
}

/**
 * Was `after` neu enthält und nicht sicher eigen ist, je Ziel einmal. Leer = nichts, das auf einen Menschen warten muss.
 */
export function neuesFremde(before: MailContent, after: MailContent, manifest: MailManifest, brand: Marke): Fremd[] {
	const u = umfeld(manifest, brand);
	const alt = sammle(before, u);
	const neu = sammle(after, u);
	const idVon = (f: Fund) => `${f.art} ${f.key}`;
	const imFeld = new Set(alt.feld.map(idVon));
	// Als Text zählt eine Adresse auch dann als bekannt, wenn sie bisher ein Link war. Umgekehrt nicht.
	const ueberall = new Set([...imFeld, ...alt.text.map(idVon)]);
	const out = new Map<string, Fremd>();
	const gezeigt = new Set<string>();
	const dazu = ({ key, eigen, wo, ...fremd }: Fund, bekannt: ReadonlySet<string>) => {
		const id = `${fremd.art} ${key}`;
		if (eigen || bekannt.has(id) || out.has(id) || (wo && gezeigt.has(wo))) return;
		if (wo) gezeigt.add(wo);
		out.set(id, fremd);
	};
	for (const f of neu.feld) dazu(f, imFeld);
	for (const f of neu.text) dazu(f, ueberall);

	const firmenkonten = brand.undtKeys ? new Set(brand.undtKeys.flatMap((k) => ibansIn(brand.undt(k)))) : null;
	const konten = newIbans(before, after).map(({ at, iban }): Fremd => ({ art: "konto", domain: null, technisch: null, ziel: iban.replace(/(.{4})(?=.)/g, "$1 "), stelle: "Text", at, inFirmendaten: firmenkonten ? firmenkonten.has(iban) : null }));
	// Ein Teil einer IBAN sieht auch wie eine Telefonnummer aus
	const ziffern = [...ibansOf(after).keys()].map((iban) => iban.replace(/\D/g, ""));
	return [...[...out.values()].filter((f) => f.art !== "telefon" || !ziffern.some((z) => z.includes(f.ziel.replace(/\D/g, "")))), ...konten];
}

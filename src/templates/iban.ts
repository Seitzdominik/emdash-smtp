/**
 * Bankverbindungen in Mail-Inhalten finden (ab 0.6.1). Eine KI darf Texte frei ändern, aber keine neue IBAN hineinschreiben.
 *
 * Gesucht wird in allen Texten zusammen und in jedem Feld einzeln, damit weder Trennzeichen noch verteilte Textstücke
 * eine IBAN verstecken. Als Fund zählt nur, was Land, Länge, Aufbau und Prüfsumme erfüllt.
 */
import type { MailContent } from "./types";

/** Aufbau nach Land und Prüfziffern: n = Ziffern, a = Buchstaben, c = beides (IBAN-Register) */
const BBAN: Record<string, string> = {
	AD: "8n12c", AE: "19n", AL: "8n16c", AT: "16n", AZ: "4a20c", BA: "16n", BE: "12n", BG: "4a6n8c", BH: "4a14c", BI: "23n", BR: "23n1a1c", BY: "4c4n16c",
	CH: "5n12c", CR: "18n", CY: "8n16c", CZ: "20n", DE: "18n", DJ: "23n", DK: "14n", DO: "4c20n", EE: "16n", EG: "25n", ES: "20n", FI: "14n", FK: "2a12n", FO: "14n",
	FR: "10n11c2n", GB: "4a14n", GE: "2a16n", GI: "4a15c", GL: "14n", GR: "7n16c", GT: "24c", HN: "4a20n", HR: "17n", HU: "24n", IE: "4a14n", IL: "19n", IQ: "4a15n",
	IS: "22n", IT: "1a10n12c", JO: "4a4n18c", KW: "4a22c", KZ: "3n13c", LB: "4n20c", LC: "4a24c", LI: "5n12c", LT: "16n", LU: "3n13c", LV: "4a13c", LY: "21n",
	MC: "10n11c2n", MD: "20c", ME: "18n", MK: "3n10c2n", MN: "16n", MR: "23n", MT: "4a5n18c", MU: "4a19n3a", NI: "4a20n", NL: "4a10n", NO: "11n", OM: "3n16c",
	PK: "4a16c", PL: "24n", PS: "4a21c", PT: "21n", QA: "4a21c", RO: "4a16c", RS: "18n", RU: "14n15c", SA: "2n18c", SC: "4a20n3a", SD: "14n", SE: "20n", SI: "15n",
	SK: "20n", SM: "1a10n12c", SO: "19n", ST: "21n", SV: "4a20n", TL: "19n", TN: "20n", TR: "6n16c", UA: "6n19c", VA: "18n", VG: "4a16n", XK: "16n", YE: "4a4n18c",
};

const CLASSES = { n: "[0-9]", a: "[A-Z]", c: "[A-Z0-9]" } as const;
const PATTERNS = new Map(Object.entries(BBAN).map(([land, bban]) => [land, new RegExp(`${land}[0-9]{2}${bban.replace(/(\d+)([nac])/g, (_, n: string, k: keyof typeof CLASSES) => `${CLASSES[k]}{${n}}`)}`, "y")]));

/** Weniger Ziffern hat keine echte Kontonummer. Sonst träfe „Euro 20 Rabatt auf …“ zufällig den Aufbau rumänischer IBANs. */
const MIN_DIGITS = 8;

/** Prüfziffer nach ISO 13616 (Modulo 97) */
function checksumOk(iban: string): boolean {
	let rest = 0;
	for (const ch of iban.slice(4) + iban.slice(0, 4)) rest = Number(`${rest}${parseInt(ch, 36)}`) % 97;
	return rest === 1;
}

/** Kyrillische und griechische Großbuchstaben, die wie lateinische aussehen (ab 0.6.2) */
const LOOKALIKES = new Map(
	["АA ВB ЕE КK МM НH ОO РP СC ТT УY ҮY ХX ІI ӀI ЈJ ЅS ԀD ԌG ԚQ ԜW ҺH ѴV", "ΑA ΒB ΕE ϜF ΗH ΙI ͿJ ΚK ΜM ΝN ΟO ΡP ΤT ΥY ΧX ΖZ"].flatMap((s) => s.split(" ")).map((p) => [p[0]!, p[1]!]),
);

/** Ziffern jeder Schrift stehen in Unicode lückenlos in Zehnergruppen, beginnend mit der Null */
function digitOf(ch: string): string {
	let n = 0;
	for (let code = ch.codePointAt(0)! - 1; /\p{Nd}/u.test(String.fromCodePoint(code)); code--) n++;
	return String(n % 10);
}

/** Ein Zeichen außerhalb von A bis Z und 0 bis 9 umwandeln. Übrige kyrillische und griechische Buchstaben trennen, damit normaler Text keine IBAN ergibt. */
function plainChar(ch: string): string {
	const latin = LOOKALIKES.get(ch);
	if (latin) return latin;
	if (/\p{Nd}/u.test(ch)) return digitOf(ch);
	// Trennzeichen aller Art weg: Leerzeichen, geschützte und unsichtbare Zeichen, Punkte, Striche
	return /(?=\p{L})[\p{Script=Cyrillic}\p{Script=Greek}]/u.test(ch) ? "|" : "";
}

/** Alle gültigen IBANs in einem Text, ohne Trennzeichen und in Großbuchstaben */
export function ibansIn(text: string): string[] {
	// Das griechische Ϲ macht NFKC zu Σ, deshalb vorher
	const plain = text.replace(/[Ϲϲ]/g, "C").normalize("NFKC").toUpperCase().replace(/[^A-Z0-9]/gu, plainChar);
	const found = new Set<string>();
	for (const { index } of plain.matchAll(/(?=[A-Z]{2}[0-9]{2})/g)) {
		const pattern = PATTERNS.get(plain.slice(index, index + 2));
		if (!pattern) continue;
		pattern.lastIndex = index;
		const iban = pattern.exec(plain)?.[0];
		if (iban && iban.slice(4).replace(/[^0-9]/g, "").length >= MIN_DIGITS && checksumOk(iban)) found.add(iban);
	}
	return [...found];
}

/** Felder, die in der Mail als Text stehen. Alle anderen, auch unbekannte, unterbrechen den gelesenen Text nicht. */
const VISIBLE: ReadonlySet<string> = new Set(["betreff", "vorschau", "text", "label", "title", "alt"]);

function decoded(text: string): string {
	try {
		return decodeURIComponent(text);
	} catch {
		return text;
	}
}

/** Das Produktfeld kann als JSON-Text ankommen (wie in `asProductEmails`) */
function parsed(value: unknown): unknown {
	if (typeof value !== "string") return value;
	try {
		return JSON.parse(value);
	} catch {
		return value;
	}
}

/** Jeden Text eines Inhalts mit Ort besuchen, in Lesereihenfolge */
function walk(value: unknown, at: string, key: string, visit: (at: string, text: string, visible: boolean) => void): void {
	if (typeof value === "string") visit(at, value, VISIBLE.has(key));
	else if (Array.isArray(value)) value.forEach((v, i) => walk(v, `${at}[${i}]`, key, visit));
	else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) walk(v, at ? `${at}.${k}` : k, k, visit);
}

/**
 * IBANs eines Mail-Inhalts oder eines ganzen Produktfelds „E-Mails“, mit dem Ort des ersten Fundes (leer, wenn sie über
 * mehrere Felder verteilt ist)
 */
export function ibansOf(content: unknown): Map<string, string> {
	const found = new Map<string, string>();
	const add = (at: string, text: string) => {
		for (const iban of ibansIn(text)) if (!found.has(iban)) found.set(iban, at);
	};
	let visible = "";
	walk(parsed(content), "", "", (at, text, isVisible) => {
		add(at, text);
		add(at, decoded(text));
		// Platzhalter können leer sein und trennen dann nicht
		if (isVisible) visible += text.replace(/\{[^{}]*\}/g, "");
	});
	add("", visible);
	return found;
}

export const BANK_MESSAGE = "Bankverbindungen stehen nicht im Mailtext, dafür gibt es den Platzhalter.";

/** IBANs, die `after` neu enthält. Was schon in `before` stand, zählt nicht. */
export function newIbans(before: MailContent, after: MailContent): { at: string; message: string }[] {
	const known = ibansOf(before);
	return [...ibansOf(after)].filter(([iban]) => !known.has(iban)).map(([, at]) => ({ at, message: BANK_MESSAGE }));
}

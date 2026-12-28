/**
 * Bankverbindungen in Texten finden: IBANs und deutsche Kontonummern mit Bankleitzahl.
 *
 * Diese Datei ist die Vorlage: emdash-forms und emdash-firmendaten übernehmen sie unverändert, gepflegt wird sie nur
 * in emdash-smtp. Sie importiert deshalb nichts.
 *
 * Als IBAN zählt nur, was Land, Länge, Aufbau und Prüfsumme erfüllt. Gelesen wird so, wie es Menschen in der Mail sehen:
 * ohne Trennzeichen, mit ähnlich aussehenden Zeichen, mit O als 0 und in der angezeigten Schreibrichtung. Es bleibt eine
 * Hürde, keine Garantie: Ein ausgeschriebenes „null null“, ein Bild oder ein Zahlungslink fällt hier nicht auf.
 */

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

/** Buchstaben, die in einer Zahl als Ziffer gelesen werden (das kleine l kommt hier als L oder I an) */
const AS_DIGIT: Record<string, string> = { O: "0", I: "1", L: "1" };
const CLASSES = { n: "[0-9OIL]", a: "[A-Z]", c: "[A-Z0-9]" } as const;
type Kind = keyof typeof CLASSES;

/** Je Land: Art jeder Stelle nach dem Ländercode, z. B. „nn“ (Prüfziffern) und 18-mal „n“ */
const KINDS = new Map(Object.entries(BBAN).map(([land, bban]) => [land, `nn${bban.replace(/(\d+)([nac])/g, (_, n: string, k: string) => k.repeat(Number(n)))}`]));
const PATTERNS = new Map([...KINDS].map(([land, kinds]) => [land, new RegExp(land + kinds.replace(/(.)\1*/g, (run, k: Kind) => `${CLASSES[k]}{${run.length}}`), "y")]));

/** Weniger Ziffern hat keine echte Kontonummer. Sonst träfe „Euro 20 Rabatt auf …“ zufällig den Aufbau rumänischer IBANs. */
const MIN_DIGITS = 8;

/** Rest nach ISO 13616 (Modulo 97) */
function mod97(text: string): number {
	let rest = 0;
	for (const ch of text) rest = Number(`${rest}${parseInt(ch, 36)}`) % 97;
	return rest;
}
const checksumOk = (iban: string): boolean => mod97(iban.slice(4) + iban.slice(0, 4)) === 1;

/**
 * Zeichen, die wie ein lateinischer Buchstabe oder eine Ziffer aussehen. Aus der Unicode-Liste „confusables“ (UTS 39),
 * dazu Kapitälchen; ohne Schriften, die von rechts nach links laufen.
 */
const LOOKALIKES = new Map(
	Object.entries({
		"2": "ƧƻϨᒿꙄꛯꝚ",
		"3": "ƷȜЗҘӠⲜⳄⳌꝪꞫ𑣊𖼻",
		"4": "Ꮞᔯᔰ𑢯",
		"5": "Ƽ𑢻",
		"6": "ϬбᏮⳒⳓⳜ𑣕",
		"7": "𐓒𑣆",
		"8": "Ȣȣ𐌚",
		"9": "ⳊⳋꝮ𑢬𑣌𑣖",
		A: "ɑΑαАаᎪᗅꓮ𐊠𖽀ᴀ",
		B: "ƀƁƂƃƄɓΒБВЬѢѣҌҍᏏᏴᑲᑳᑾᑿᒀᒁᒈᖯᗷⲂꓐꞴ𐊂𐊡𐌁𖺶ʙ",
		C: "ϹϲƇȼСсҪҫငၚᏟᴄⲤⲥꓚꮯ𐊢𐌂𐐕𐐽𐔜𑣲",
		D: "ÐĐđƉƊƌɖɗԁᎠᏧᑯᑺᑻᒇᗞᗪꓒꓓᴅ",
		E: "ɆɇΕЕеҽҿᎬⴹꓰꬲ𐊆𑢦𑢮ᴇ",
		F: "ƑƒϜքᖴᵮẝꓝꞘꞙꬵ𐊇𐊥𐔥𑢢𑣂",
		G: "ƍƓǤǥɠɡԌցᏀᏳᶃꓖɢ",
		H: "ĦħɦΗНћҢһӇӉհᎻᏂᏲᕼⱧⲎꓧꚕ𐋏ʜ",
		I: "ıłƖƗƚǀɨɩɪɫɭΙιІіӀӏւᎥᒷᛁᵻᵼⲒⲓⵏꓲꙇꭵ𐊊𐌉𐌠𑣃𑷚𖺪𖼨",
		J: "ɈɉͿϳЈјᎫᒍᒘᒙꓙꞲᴊ",
		K: "ƘƙΚКҚҞᏦᛕⱩⲔꓗꝀ𐔘ᴋ",
		L: "ŁᏞᒪᒶⳐꓡ𐐛𐔦𑢣𑢲𖼖ʟ",
		M: "ɱΜϺМӍᎷᗰᛖᵯⲘꓟ𐊰𐌑𑜀ᴍ",
		N: "ŋƝƞɳΝηղոռᵰⲚꓠ𐔓ɴ",
		O: "ØøƟɵΘΟθοσϭОоѲѳӨөՕօଠഠတဝთჿዐᎤᎾᏫᴏᴑⲐⲑⲞⲟⴱⵁⵔ〇ꓳꝊꝋꬽꬾꭴꮎꮻ𐊒𐊫𐐄𐐬𐓂𐓪𐔖𑢵𑣈𑣗",
		P: "þƤƥƿΡρϸРрᏢᑭᑶᑷᒆᵽⲢⲣⳎⳏꓑ𐊕ᴘ",
		Q: "ʠԛգզⵕ",
		R: "ƦɍɼɽгґғᎡᏒᖇᴦᵲⲅꓣꭇꭈꮁ𐒴𖼵ʀ",
		S: "ƽʂЅѕՏടᏕᏚᵴꓢꜱꮪ𐊖𐐠𐑈𑣁𖼺",
		T: "ŦŧƬƭƮȾΤТҬᎢᵵⲦꓔ𐊗𐊱𐌕𑢼𖼊ᴛ",
		U: "ɄʋυџՍսሀᏌᑌᑗᑘᑧᴜᵾꓴꞟꭎꭒꮜ𐓎𐓶𑢸𑣘𖽂",
		V: "νѴѵᏙᐯᐺᐻᴠⴸꓦꛟꮩ𐔝𑜆𑢠𑣀𖼈",
		W: "ɯшѡѽԜԝաᎳᏔᴡⲽꓪꝡꮃ𑓅𑜊𑜎𑜏𑣯",
		X: "ΧХхҲᕁᕽᚷⲬⵝꓫꞳ𐊐𐊴𐌗𐌢𐔧𑣬",
		Y: "ƳƴɎɏɣʏΥγУуҮүҰұყᎩᎽᶌỿⲨⲩꓬꭚ𐊲𑢤𑣜𖽃",
		Z: "ƵƶȤȥʐΖᏃᴢᵶꓜꮓ𐋵𑢩𑣄",
	}).flatMap(([to, chars]) => [...chars].map((c) => [c, to] as const)),
);

/** Umrandete und gefüllte Ziffern und Buchstaben, die Unicode nicht selbst auf das einfache Zeichen zurückführt: erstes Zeichen, Anzahl, Wert */
const RANGES: readonly (readonly [number, number, (i: number) => string])[] = [
	[0x24eb, 10, (i) => String(i + 11)],
	[0x24f5, 10, (i) => String(i + 1)],
	[0x24ff, 1, () => "0"],
	[0x2776, 10, (i) => String(i + 1)],
	[0x2780, 10, (i) => String(i + 1)],
	[0x278a, 10, (i) => String(i + 1)],
	[0x1f10b, 2, () => "0"],
	...[0x1f150, 0x1f170, 0x1f1e6].map((from) => [from, 26, (i: number) => String.fromCharCode(65 + i)] as const),
];

/** Ziffern jeder Schrift stehen in Unicode lückenlos in Zehnergruppen, beginnend mit der Null */
function digitOf(ch: string): string {
	let n = 0;
	for (let code = ch.codePointAt(0)! - 1; /\p{Nd}/u.test(String.fromCodePoint(code)); code--) n++;
	return String(n % 10);
}

/** Was ein Zeichen bedeutet: A bis Z, 0 bis 9, " " (gliedert eine Nummer), "," (übrige Trennzeichen), "|" (fremder Buchstabe) oder nichts */
function plainChar(ch: string): string {
	if (/[A-Za-z0-9]/.test(ch)) return ch.toUpperCase();
	// Unsichtbares, Akzente
	if (/[\p{Cf}\p{M}]/u.test(ch)) return "";
	if (/\p{Nd}/u.test(ch)) return digitOf(ch);
	const like = LOOKALIKES.get(ch) ?? LOOKALIKES.get(ch.toUpperCase()) ?? LOOKALIKES.get(ch.toLowerCase());
	if (like) return like;
	const code = ch.codePointAt(0)!;
	for (const [from, count, value] of RANGES) if (code >= from && code < from + count) return value(code - from);
	const parts = ch.normalize("NFKD");
	if (parts !== ch) return [...parts].map(plainChar).join("");
	// Übrige Buchstaben (kyrillisch, griechisch, hebräisch …) trennen wie ein lateinisches Wort, damit normaler Text keine IBAN ergibt
	return /\p{L}/u.test(ch) ? "|" : /[^\S\n\r]|[._-]/.test(ch) ? " " : ",";
}

const digits = (text: string): string => text.replace(/[OIL]/g, (c) => AS_DIGIT[c]!);

/** Länder, deren Aufbau so viel erlaubt, dass auch „vom 18.12.2026 …“ (OM) oder „Euro 39 sichern …“ (RO) passt */
const LOOSE = new Set([...KINDS].filter(([, kinds]) => kinds.replace(/[^n]/g, "").length <= 10).map(([land]) => land).filter((land) => KINDS.get(land)!.includes("c")));

/** Prüft ab `index` in einem Text ohne Trennzeichen. `inWord`: Der Ländercode ist das Ende eines Wortes („vom 18…“). */
function ibanAt(plain: string, index: number, inWord: boolean): string | null {
	const land = plain.slice(index, index + 2);
	const pattern = PATTERNS.get(land);
	if (!pattern) return null;
	pattern.lastIndex = index;
	const hit = pattern.exec(plain)?.[0];
	if (!hit || (inWord && LOOSE.has(land) && /[A-Z]/.test(hit.slice(2).replace(/[OIL]/g, "")))) return null;
	const kinds = KINDS.get(land)!;
	const iban = land + [...hit.slice(2)].map((ch, i) => (kinds[i] === "n" ? digits(ch) : ch)).join("");
	if (iban.slice(4).replace(/[^0-9]/g, "").length < MIN_DIGITS) return null;
	if (checksumOk(iban)) return iban;
	// Wo Buchstaben und Ziffern erlaubt sind, kann ein O oder I beides sein
	const other = land + [...iban.slice(2)].map((ch, i) => (kinds[i] === "c" && ch !== "L" ? digits(ch) : ch)).join("");
	return checksumOk(other) ? other : null;
}

/** Ziffern mit Wörtern dazwischen, z. B. „DE89 3704 0044. Danach kommt 0532 0130 00.“ Nur Länder mit reinen Ziffern, der Anfang muss allein stehen. */
function scattered(spaced: string): string[] {
	const found: string[] = [];
	for (const m of spaced.matchAll(/(?<![A-Z0-9])([A-Z]{2})([0-9OIL]{2})(?![A-Z0-9])/g)) {
		const kinds = KINDS.get(m[1]!);
		if (!kinds || /[^n]/.test(kinds)) continue;
		// Ohne ein Wort wie „IBAN“ in der Nähe sind es Artikelnummern, Telefonnummern und Datumsangaben
		if (!/IBAN|KONTO|KTO|BANK|UBERWEIS|UEBERWEIS|ACCOUNT/.test(spaced.slice(Math.max(0, m.index - 200), m.index + 260))) continue;
		let number = m[2]!;
		const rest = spaced.slice(m.index + 4, m.index + 204);
		for (const [group] of rest.matchAll(/(?<![A-Z0-9])(?:[OIL]*[0-9][0-9OIL]*|O{2,4})(?![A-Z0-9])/g)) {
			if (number.length >= kinds.length) break;
			number += group;
		}
		const iban = m[1] + digits(number);
		if (number.length === kinds.length && checksumOk(iban)) found.push(iban);
	}
	return found;
}

/** Deutsche Kontonummer mit Bankleitzahl, als IBAN: So zählt dieselbe Verbindung in beiden Schreibweisen als eine */
function germanAccounts(spaced: string): string[] {
	const found: string[] = [];
	const text = spaced.replace(/ +/g, " ").replace(/(?<![A-Z0-9])[OIL]*[0-9][0-9OIL]*(?![A-Z0-9])/g, digits);
	for (const { index } of text.matchAll(/BLZ|BANKLEITZAHL/g)) {
		const from = Math.max(0, index - 100);
		const numbers = [...text.slice(from, index + 120).matchAll(/[0-9](?: ?[0-9])*/g)].map((m) => ({ at: from + m.index, value: m[0].replace(/ /g, "") }));
		const distance = (n: { at: number }) => (n.at > index ? n.at - index : (index - n.at) * 2);
		const nearest = (list: typeof numbers) => list.sort((a, b) => distance(a) - distance(b))[0];
		const bank = nearest(numbers.filter((n) => /^[1-8][0-9]{7}$/.test(n.value) && distance(n) <= 40));
		if (!bank) continue;
		const others = numbers.filter((n) => n !== bank && n.value.length <= 10);
		const labelled = others.filter((n) => /(?:KONTO|KTO|ACCOUNT)[A-Z ,]{0,30}$/.test(text.slice(Math.max(0, n.at - 40), n.at)));
		const account = nearest(labelled) ?? nearest(others.filter((n) => n.value.length >= 5));
		if (!account) continue;
		const bban = bank.value + account.value.padStart(10, "0");
		found.push(`DE${String(98 - mod97(`${bban}DE00`)).padStart(2, "0")}${bban}`);
	}
	return found;
}

const RTL = /[\u0590-\u08ff\u200f\u202a-\u202e\u2066-\u2069\ufb1d-\ufdff\ufe70-\ufefe\u{10800}-\u{10fff}\u{1e800}-\u{1efff}]/u;

type Bidi = "L" | "R" | "AL" | "EN" | "AN" | "ES" | "CS" | "ET" | "N";
function bidiType(ch: string): Bidi {
	if (/[0-9\u06f0-\u06f9]/.test(ch)) return "EN";
	if (/[\u0660-\u0669\u066b\u066c]/.test(ch)) return "AN";
	if (/[+-]/.test(ch)) return "ES";
	if (/[,./:\u00a0\u202f]/.test(ch)) return "CS";
	if (/[#$%°€£¥]/.test(ch)) return "ET";
	if (/[\u061c\u0600-\u07bf\u0860-\u08ff\ufb50-\ufdff\ufe70-\ufefe\u{1ec70}-\u{1eeff}]/u.test(ch) && !/\p{P}/u.test(ch)) return "AL";
	if (ch === "\u200f" || (RTL.test(ch) && /[\p{L}\p{N}\p{P}]/u.test(ch))) return "R";
	return ch === "\u200e" || /[\p{L}\p{Nd}]/u.test(ch) ? "L" : "N";
}

/** Richtung nach dem ersten Buchstaben in den nächsten 500 Zeichen, ohne innere Isolate (für U+2068) */
function startsRtl(chars: string[], from: number): boolean {
	for (let i = from, depth = 0; i < Math.min(chars.length, from + 500) && depth >= 0; i++) {
		if (/[\u2066-\u2068]/.test(chars[i]!)) depth++;
		else if (chars[i] === "\u2069") depth--;
		else if (!depth && /^(?:L|R|AL)$/.test(bidiType(chars[i]!))) return bidiType(chars[i]!) !== "L";
	}
	return false;
}

/**
 * Ein Absatz in der Reihenfolge, in der ihn Mailprogramme anzeigen (Unicode-Regeln für die Schreibrichtung, UAX 9, ohne
 * Sonderregeln für Klammern). Zeichen wie U+202E drehen den Text um, schon U+200F vertauscht Zifferngruppen.
 */
function displayed(paragraph: string, base: 0 | 1): string {
	type Item = { ch: string; type: Bidi; level: number };
	type Run = { level: number; sos: number; eos: number; items: Item[] };
	const all: Item[] = [];
	const runs: Run[] = [];
	// Ein Rahmen je Isolat (U+2066 bis U+2069): Was darin steht, unterbricht den Text außen herum nicht
	const stack: { level: number; force: Bidi | null; isolate: boolean; frame: { run?: Run } }[] = [{ level: base, force: null, isolate: false, frame: {} }];
	const put = (ch: string, type: Bidi) => {
		const { level, force, frame } = stack.at(-1)!;
		const last = frame.run;
		if (last?.level !== level) {
			if (last) last.eos = Math.max(last.level, level);
			frame.run = { level, sos: Math.max(level, last?.level ?? base), eos: level, items: [] };
			runs.push(frame.run);
		}
		const item = { ch, type: force ?? type, level };
		frame.run!.items.push(item);
		all.push(item);
	};
	const chars = [...paragraph];
	chars.forEach((ch, i) => {
		const top = stack.at(-1)!;
		const push = (rtl: boolean, force: Bidi | null, isolate: boolean) => {
			const level = rtl ? (top.level + 1) | 1 : (top.level + 2) & ~1;
			if (level <= 125) stack.push({ level, force, isolate, frame: isolate ? {} : top.frame });
		};
		if (/[\u202a\u202b\u202d\u202e]/.test(ch)) push(/[\u202b\u202e]/.test(ch), ch === "\u202d" ? "L" : ch === "\u202e" ? "R" : null, false);
		else if (ch === "\u202c") {
			if (stack.length > 1 && !top.isolate) stack.pop();
		} else if (/[\u2066-\u2068]/.test(ch)) {
			put(ch, "N");
			push(ch === "\u2067" || (ch === "\u2068" && startsRtl(chars, i + 1)), null, true);
		} else if (ch === "\u2069") {
			if (stack.some((e) => e.isolate)) while (!stack.pop()!.isolate);
			put(ch, "N");
		} else if (/[\u200e\u200f\u061c]/.test(ch) || !/[\p{M}\p{Cf}]/u.test(ch)) put(ch, bidiType(ch));
	});
	for (const { level, sos, eos, items } of runs) {
		const side = (l: number): Bidi => (l & 1 ? "R" : "L");
		let strong = side(sos);
		for (const it of items) {
			if (it.type === "L" || it.type === "R" || it.type === "AL") strong = it.type;
			else if (it.type === "EN" && strong === "AL") it.type = "AN";
			if (it.type === "AL") it.type = "R";
		}
		items.forEach((it, i) => {
			const [a, b] = [items[i - 1]?.type, items[i + 1]?.type];
			if (a === b && ((a === "EN" && (it.type === "ES" || it.type === "CS")) || (a === "AN" && it.type === "CS"))) it.type = a;
		});
		for (const list of [items, [...items].reverse()]) list.forEach((it, i) => it.type === "ET" && list[i - 1]?.type === "EN" && (it.type = "EN"));
		strong = side(sos);
		for (const it of items) {
			if (it.type === "L" || it.type === "R") strong = it.type;
			else if (it.type === "EN" && strong === "L") it.type = "L";
			else if (it.type !== "EN" && it.type !== "AN") it.type = "N";
		}
		const dir = (t: Bidi | undefined, edge: number): Bidi => (t === undefined ? side(edge) : t === "L" ? "L" : "R");
		for (let i = 0; i < items.length; i++) {
			if (items[i]!.type !== "N") continue;
			let end = i;
			while (items[end]?.type === "N") end++;
			const before = dir(items[i - 1]?.type, sos);
			const type = before === dir(items[end]?.type, eos) ? before : side(level);
			for (; i < end; i++) items[i]!.type = type;
			i--;
		}
		for (const it of items) it.level += it.type === "R" ? (level & 1 ? 0 : 1) : it.type === "L" ? (level & 1 ? 1 : 0) : level & 1 ? 1 : 2;
	}
	const order = [...all];
	for (let level = all.reduce((max, it) => Math.max(max, it.level), 0); level > 0; level--) {
		for (let i = 0; i < order.length; i++) {
			let end = i;
			while (end < order.length && order[end]!.level >= level) end++;
			for (let a = i, b = end - 1; a < b; a++, b--) [order[a], order[b]] = [order[b]!, order[a]!];
			i = end;
		}
	}
	return order.map((it) => it.ch).join("");
}

/**
 * Alle Bankverbindungen in einem Text, ohne Trennzeichen und in Großbuchstaben. Kontonummer und Bankleitzahl kommen als
 * die IBAN zurück, die daraus entsteht.
 */
export function ibansIn(text: string): string[] {
	const found = new Set<string>();
	const read = [text];
	if (RTL.test(text)) for (const base of [0, 1] as const) read.push(text.split(/[\n\r\u2029]/).map((p) => displayed(p, base)).join("\n"));
	// Ein kleines l sieht aus wie ein großes I
	for (const t of [...read]) if (t.includes("l")) read.push(t.replaceAll("l", "I"));
	for (const t of new Set(read)) {
		const spaced = t.replace(/[^A-Z0-9]/gu, plainChar);
		const plain = spaced.replace(/[ ,]/g, "");
		// Stellen in `plain`, an denen ein Wort beginnt
		const starts = new Set<number>();
		let at = 0;
		for (const word of spaced.split(/[ ,]/)) {
			starts.add(at);
			at += word.length;
		}
		for (const { index } of plain.matchAll(/(?=[A-Z]{2}[0-9OIL]{2})/g)) {
			const iban = ibanAt(plain, index, !starts.has(index) && starts.has(index + 2) && !/(?:IBAN|\|)$/.test(plain.slice(Math.max(0, index - 4), index)));
			if (iban) found.add(iban);
		}
		for (const iban of [...scattered(spaced), ...germanAccounts(spaced)]) found.add(iban);
	}
	return [...found];
}

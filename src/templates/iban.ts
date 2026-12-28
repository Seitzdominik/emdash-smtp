/**
 * Bankverbindungen in Texten finden: IBANs und deutsche Kontonummern mit Bankleitzahl.
 *
 * Diese Datei ist die Vorlage: emdash-forms und emdash-firmendaten übernehmen sie unverändert, gepflegt wird sie nur
 * in emdash-smtp. Sie importiert deshalb nichts.
 *
 * Als IBAN zählt nur, was Land, Länge, Aufbau und Prüfsumme erfüllt. Gelesen wird so, wie es Menschen in der Mail sehen:
 * ohne Trennzeichen, mit ähnlich aussehenden Zeichen und mit O als 0. Zeichen, die die Schreibrichtung ändern, findet
 * `directionMarksIn`. Es bleibt eine Hürde, keine Garantie: Kontonummern ohne das Wort BLZ, ausgeschriebene Zahlen, Bilder
 * und Zahlungslinks (PayPal) fallen hier nicht auf.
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
	if (/[\p{Lm}\u115f\u1160\u3164\uffa0\u1427]/u.test(ch)) return " ";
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

/**
 * Hebräische und arabische Buchstaben kehren die Reihenfolge der Zifferngruppen dahinter um: „DE89 א 00 0130 …“ zeigt die
 * Mail als „DE89 … 0130 00 א“. Deshalb werden diese Gruppen zusätzlich von hinten gelesen.
 */
const RTL_RUN = /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}](?:[^\p{L}\n]|[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}])*/gu;
const groupsReversed = (text: string): string => text.replace(RTL_RUN, (run) => ` ${(run.match(/\p{Nd}+|\p{L}+/gu) ?? []).reverse().join(" ")} `);

/**
 * Unsichtbare Zeichen, die die Schreibrichtung ändern, z. B. „U+202E“; jedes Vorkommen einzeln. Damit zeigt ein Text etwas
 * anderes, als gespeichert ist. `ibansIn` rechnet das nicht nach: Wer Texte einer KI prüft, lehnt neue solche Zeichen ab.
 */
export function directionMarksIn(text: string): string[] {
	return [...text.matchAll(/[\u061c\u200f\u202a-\u202e\u2066-\u2069]/g)].map(([ch]) => `U+${ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}`);
}

/**
 * Alle Bankverbindungen in einem Text, ohne Trennzeichen und in Großbuchstaben. Kontonummer und Bankleitzahl kommen als
 * die IBAN zurück, die daraus entsteht.
 */
export function ibansIn(text: string): string[] {
	const found = new Set<string>();
	const read = [text];
	const reversed = groupsReversed(text);
	if (reversed !== text) read.push(reversed);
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

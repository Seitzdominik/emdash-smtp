/**
 * Vergleicht die Erkennung (templates/fremd.ts) mit der fertigen Mail: Steht im HTML sichtbar eine fremde Domain, Mailadresse,
 * Telefonnummer oder IBAN, muss die Fassung warten. Die Mails sind zufällig zusammengesetzt, durch den festen Startwert aber
 * bei jedem Lauf dieselben. Zum Suchen nach neuen Fehlern START ändern und ANZAHL erhöhen.
 */
import { expect, it } from "vitest";
import { previewTemplate } from "../templates/api";
import { neuesFremde } from "../templates/fremd";
import { ibansIn } from "../templates/iban";
import type { MailContent, MailManifest, Span } from "../templates/types";
import { validateContent } from "../templates/validate";
import { BRAND, ORDER } from "./fixtures";

const START = 1;
const ANZAHL = 6000;

/** Kurze Mail, damit der Test schnell bleibt */
const base: MailContent = { betreff: "Test", vorschau: "", bloecke: [{ type: "text", content: [{ text: "Hallo" }] }] };
const MANIFEST: MailManifest = { ...ORDER, bausteine: [], standard: { du: base, sie: base } };
const STUECKE = [
	["fremd", ".example", "fremd.example", "www.", "https://", "hilfe@fremd.example", "/x"],
	["0800 1234567", "Tel ", "7", "3704"],
	["DE89 3704", "0044 0532 0130 00", "{DE89 3704}", "DE89", " 0044", " 0532 0130 00"],
	["https://shop.example/", "{seite.url}/", "{seite.name}", "{kunde.vorname}"],
	["{", "}", "{fremd", ".example}", "(", ")", ",", ".", "→", "\u200b", "\ufeff"],
	[" ", " ", "Schau", ": ", ""],
];

/** Gleichmäßig verteilte Zufallszahlen aus einem Startwert (mulberry32) */
function zufall(start: number): (n: number) => number {
	let s = start;
	return (n) => {
		s = (s + 0x6d2b79f5) | 0;
		let t = Math.imul(s ^ (s >>> 15), 1 | s);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n);
	};
}

/** Der sichtbare Text, getrennt an jedem Tag. So lesen ihn Programme, die Adressen selbst verlinken. */
const sichtbar = (html: string): string[] =>
	html
		.replace(/<style[\s\S]*?<\/style>/g, "")
		.split(/<[^>]*>/)
		.map((t) => t.replace(/&(amp|lt|gt|quot|#39);/g, (_, z: string) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" })[z]!));

const IBAN = "DE89370400440532013000";
const DOMAIN = /(?<![\p{L}\p{N}.@/_-])(?:https?:\/\/)?(?:www\.)?fremd\.example(?![\p{L}\p{N}_-]|\.\p{L})/u;
const MAIL = /(?<![\p{L}\p{N}.@/_:-])hilfe@fremd\.example(?![\p{L}\p{N}_-]|\.\p{L})/u;
const TELEFON = /(?<![\p{L}\p{N}@./_{}-])0800 1234567(?![\p{L}\p{N}])/u;

it("was in der fertigen Mail fremd ist, wartet", { timeout: 60_000 }, async () => {
	const r = zufall(START);
	const oft = { link: 0, telefon: 0, konto: 0 };
	const fehlt: string[] = [];
	for (let i = 0; i < ANZAHL; i++) {
		const spans: Span[] = Array.from({ length: 2 + r(3) }, () => ({
			text: Array.from({ length: 1 + r(2) }, () => { const art = STUECKE[r(STUECKE.length)]!; return art[r(art.length)]!; }).join(""),
			...(r(3) ? {} : { bold: true }),
			...(r(6) ? {} : { italic: true }),
			...(r(6) ? {} : { link: "https://shop.example/a" }),
		}));
		const content: MailContent = { ...base, bloecke: [...base.bloecke, r(4) ? { type: "text", content: spans } : { type: "list", items: [spans] }] };
		if (validateContent(content, MANIFEST, { undtKeys: BRAND.undtKeys }).length) continue;
		const { html } = await previewTemplate(ORDER.id, { manifest: MANIFEST, brand: BRAND, anrede: "du", draft: content } as never);
		const teile = sichtbar(html);
		const neu = neuesFremde(base, content, MANIFEST, BRAND);
		const steht = (re: RegExp) => teile.some((t) => re.test(t) || re.test(t.replace(/\p{Cf}/gu, "")));
		const pruefe = (art: keyof typeof oft, da: boolean, wartet: boolean) => {
			if (da) oft[art]++;
			if (da && !wartet) fehlt.push(`${art}: ${JSON.stringify(spans)}`);
		};
		pruefe("link", steht(DOMAIN) || steht(MAIL), neu.length > 0);
		pruefe("telefon", steht(TELEFON), neu.length > 0);
		pruefe("konto", ibansIn(teile.join("")).includes(IBAN), neu.some((f) => f.art === "konto"));
	}
	expect(fehlt).toEqual([]);
	// Der Test sagt nur etwas aus, wenn genug davon vorkommt
	expect(Math.min(...Object.values(oft))).toBeGreaterThan(20);
});

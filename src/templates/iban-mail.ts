/**
 * Bankverbindungen (ab 0.6.1) und Zeichen für die Schreibrichtung (ab 0.6.5) in Mail-Inhalten finden. Schreibt eine KI eine
 * neue Bankverbindung, wartet die Mail auf einen Menschen (ab 0.7.0); die Zeichen darf sie nicht hineinschreiben.
 *
 * Gesucht wird in allen Texten zusammen und in jedem Feld einzeln, damit auch verteilte Textstücke eine IBAN nicht
 * verstecken. Was als Bankverbindung zählt, steht in iban.ts.
 */
import { directionMarksIn, ibansIn } from "./iban";
import type { MailContent } from "./types";
import { PLACEHOLDER_RE } from "./vars";

/** Felder, die in der Mail als Text stehen. Alle anderen, auch unbekannte, unterbrechen den gelesenen Text nicht. */
const VISIBLE: ReadonlySet<string> = new Set(["betreff", "vorschau", "text", "label", "title", "alt"]);

/** Prozent-Zeichen in Links auflösen wie das Mailprogramm. Kaputte Stellen bleiben stehen und halten den Rest nicht auf. */
const decoded = (text: string): string => text.replace(/(?:%[0-9a-f]{2})+/gi, (run) => new TextDecoder().decode(Uint8Array.from(run.slice(1).split("%"), (hex) => parseInt(hex, 16))));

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
		// Platzhalter können leer sein und trennen dann nicht. Andere Klammern stehen so in der Mail.
		if (isVisible) visible += `${text.replace(PLACEHOLDER_RE, "")} `;
	});
	add("", visible);
	return found;
}

/** IBANs, die `after` neu enthält. Was schon in `before` stand, zählt nicht. */
export function newIbans(before: MailContent, after: MailContent): { at: string; iban: string }[] {
	const known = ibansOf(before);
	return [...ibansOf(after)].filter(([iban]) => !known.has(iban)).map(([iban, at]) => ({ at, iban }));
}

/**
 * Zeichen für die Schreibrichtung, die `after` zusätzlich enthält. Gezählt wird je Zeichen: Eines, das schon in `before`
 * stand, darf bleiben, ein weiteres kommt nicht dazu.
 */
export function newDirectionMarks(before: unknown, after: unknown): { at: string; message: string }[] {
	const known = new Map<string, number>();
	walk(parsed(before), "", "", (_, text) => directionMarksIn(decoded(text)).forEach((mark) => known.set(mark, (known.get(mark) ?? 0) + 1)));
	const issues: { at: string; message: string }[] = [];
	walk(parsed(after), "", "", (at, text) => {
		for (const mark of directionMarksIn(decoded(text))) {
			const left = known.get(mark) ?? 0;
			if (left) known.set(mark, left - 1);
			else issues.push({ at, message: `Das unsichtbare Zeichen ${mark} ist nicht erlaubt. Es ändert die Schreibrichtung.` });
		}
	});
	return issues;
}

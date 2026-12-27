/**
 * Renderer: Vorlage + Variablen + Marke → Betreff, Vorschautext, HTML und Textversion.
 *
 * Festes Layout für Mailprogramme: Tabellen, Inline-Styles, Breite 600 px, ein Button für alle Programme,
 * versteckter Vorschautext, Dunkelmodus über `prefers-color-scheme` (Apple Mail, Outlook.com via data-ogsc).
 * Alle Werte werden escaped; Links nur https:, http:, mailto:. Die Textversion entsteht aus den Bausteinen,
 * nicht aus dem HTML.
 */
import { absoluteMediaUrl } from "./aufbau";
import { mix, readableOn, type MailBrand, type Palette } from "./brand";
import type { Anrede, Block, MailContent, MailManifest, NoticeTone, Span, TemplateSettings } from "./types";
import { conditionHolds, fill, getPath, type ValueSource } from "./vars";

/** Steigt bei jeder Änderung am Layout (dann neue Sichtprüfung im Testdienst). */
export const LAYOUT_VERSION = "layout-4";

const WIDTH = 600;
const PAD = 32;
export const INNER = WIDTH - 2 * PAD;
/**
 * Lange E-Mail-Adressen und Links umbrechen, sonst wird die Mail am Handy breiter als der Bildschirm (layout-3).
 * `overflow-wrap` allein reicht nicht: Tabellen richten sich weiter nach der längsten Zeichenkette, erst
 * `word-break` hebt das auf. Programme ohne `word-break` brechen über `word-wrap` und die feste Tabelle um. Vererbt
 * sich von den drei Zellen des Rahmens auf alle Bausteine außer `items`, siehe breakLong().
 */
const WRAP = "word-wrap:break-word;word-break:break-word";
/** Nur in Outlook (Windows) ausgeblendet. Kein `[if !mso]` verwenden, T-Online löscht den Inhalt. */
const MSO_HIDE = "mso-hide:all";
/** Ab dieser Länge darf ein Wort in einer Spalte von `items` mitten drin umbrechen; kürzere passen bei 320 px hinein */
export const LONG_WORD = 18;

export interface RenderInput {
	manifest: MailManifest;
	content: MailContent;
	vars: unknown;
	brand: MailBrand;
	settings: Pick<TemplateSettings, "logo" | "background">;
	anrede: Anrede;
	/** Zusätzliche Bausteine am Ende (z. B. Zusätze der Produkte), schon geprüft */
	/** Zusätze nach dem Inhalt; mit `vars` gelten für diesen Zusatz eigene Werte (z. B. `produkt.*`) */
	extras?: Array<Block[] | ExtraGroup>;
	/** Werbung (ab 0.3.0): Hinweis auf das Widerspruchsrecht und Abmeldelink in der Fußzeile */
	unsubscribe?: { text: string; linkText: string; url: string };
}

export interface RenderedMail {
	subject: string;
	preheader: string;
	html: string;
	text: string;
	layoutVersion: string;
}

// ------------------------------------------------------------------ Hilfen

export function escapeHtml(s: string): string {
	return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}

/**
 * Bild- und Medienadresse: Platzhalter werden nie eingesetzt (ab 0.5.6), damit kein Einmal-Link als Bildaufruf an
 * einen fremden Server geht. Adresse mit Platzhalter → kein Bild.
 */
function mediaUrl(url: string, origin: string | null): string | null {
	if (/[{}]/.test(url)) return null;
	// Im Produktfeld bleibt der Pfad aus der Medienbibliothek stehen, das Speichern übernimmt dort der Shop
	const absolute = absoluteMediaUrl(url, origin);
	return absolute && safeUrl(absolute);
}

/** Link nach dem Einsetzen der Platzhalter: nur https:, http:, mailto:; sonst null (Link entfällt) */
export function safeUrl(url: string): string | null {
	const u = url.trim();
	if (!u || /[\s<>"]/.test(u)) return null;
	if (/^mailto:/i.test(u)) return u;
	try {
		const p = new URL(u);
		return p.protocol === "https:" || p.protocol === "http:" ? p.href : null;
	} catch {
		return null;
	}
}

/** Zahl und Währung bzw. Prozent bleiben in einer Zeile („1.200,00 €“) */
function keepAmounts(s: string): string {
	return s.replace(/(\d)[ \u00a0](?=€|%|EUR\b|CHF\b)/g, "$1\u00a0");
}

/** Text für HTML: escaped, Beträge zusammengehalten, Zeilenumbrüche als <br> */
function textHtml(s: string): string {
	return escapeHtml(keepAmounts(s)).replace(/\n/g, "<br>");
}

/**
 * Text einer Spalte von `items`: Nur Adressen, Links und überlange Wörter dürfen mitten drin umbrechen. Gälte das
 * für die ganze Zelle, würde die linke Spalte neben langen Beträgen bis auf einen Buchstaben schmal.
 */
function columnHtml(s: string): string {
	return keepAmounts(s)
		.split(/(\s+)/)
		.map((w) => (w.split("-").some((part) => part.length > LONG_WORD) ? `<span style="${WRAP}">${escapeHtml(w)}</span>` : escapeHtml(w)))
		.join("")
		.replace(/\n/g, "<br>");
}

function oneLine(s: string): string {
	return s.replace(/[\r\n]+/g, " ").trim();
}

export interface ExtraGroup {
	blocks: Block[];
	vars?: Record<string, unknown>;
}

interface Ctx {
	src: ValueSource;
	brand: MailBrand;
	c: Palette;
	link: string;
	font: string;
}

const TONES: Record<NoticeTone, string> = { info: "", success: "#1a7f37", warning: "#b35900" };

function toneColor(ctx: Ctx, tone: NoticeTone): string {
	return tone === "info" ? ctx.c.brand : TONES[tone];
}

// ------------------------------------------------------------------ Text

function spanHtml(ctx: Ctx, s: Span): string {
	const text = textHtml(fill(s.text, ctx.src));
	let out = s.bold ? `<strong>${text}</strong>` : text;
	if (s.italic) out = `<em>${out}</em>`;
	if (s.link) {
		const href = safeUrl(fill(s.link, ctx.src));
		if (href) out = `<a href="${escapeHtml(href)}" class="em-link" style="color:${ctx.link};text-decoration:underline">${out}</a>`;
	}
	return out;
}

function spansHtml(ctx: Ctx, spans: Span[]): string {
	return spans.map((s) => spanHtml(ctx, s)).join("");
}

function spanText(ctx: Ctx, s: Span): string {
	const text = fill(s.text, ctx.src);
	if (!s.link) return text;
	const href = safeUrl(fill(s.link, ctx.src));
	if (!href) return text;
	const shown = href.replace(/^mailto:/i, "");
	return text.trim() === shown || text.trim() === href ? text : `${text} (${shown})`;
}

function spansText(ctx: Ctx, spans: Span[]): string {
	return spans.map((s) => spanText(ctx, s)).join("");
}

// ------------------------------------------------------------------ Bausteine

const P = (ctx: Ctx) => `margin:0 0 16px 0;font-family:${ctx.font};font-size:16px;line-height:1.55;color:${ctx.c.text}`;

/**
 * Abstand um einen Baustein. Outlook (Windows) ignoriert margin an Tabellen; deshalb Padding an einer
 * umschließenden Zelle (layout-2).
 */
function gap(html: string, bottom: number, top = 0): string {
	return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td style="padding:${top}px 0 ${bottom}px 0">${html}</td></tr></table>`;
}

/**
 * Ein Button für alle Programme (layout-4). Outlook (Windows) färbt im Dunkelmodus jede Schrift um, Flächen aber nur
 * in Tabellen, nicht in VML: Mit VML stand dort dunkle Schrift auf Blau und helle auf Gelb. Dafür sind die Ecken in
 * Outlook eckig, wie bei Karte und Hinweisboxen. Outlook ignoriert Padding am Link; dort kommt der Rand aus
 * Leerzeichen im Link: Ihre Breite macht ihn links und rechts, das erste hebt die oberste Zeile an, das letzte senkt
 * die unterste (`mso-text-raise`). So füllt der Link den ganzen Button und nicht nur die Schrift.
 */
function button(ctx: Ctx, label: string, href: string): string {
	const r = ctx.brand.radius.button;
	const { brand, onBrand } = ctx.c;
	return gap(
		`<table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td align="center" bgcolor="${brand}" class="em-btn" style="border-radius:${r}px;background:${brand};mso-padding-alt:0">` +
			`<a href="${escapeHtml(href)}" class="em-btn-a" style="display:inline-block;padding:13px 26px;font-family:${ctx.font};font-size:16px;font-weight:600;line-height:20px;mso-line-height-rule:at-least;color:${onBrand};text-decoration:none;border-radius:${r}px;background:${brand}">` +
			`<!--[if mso]><span style="mso-text-raise:10pt">&emsp;&ensp;</span><![endif]-->${escapeHtml(label)}<!--[if mso]><span style="mso-text-raise:-10pt">&ensp;&emsp;&#8203;</span><![endif]--></a>` +
			`</td></tr></table>`,
		24,
		8,
	);
}

function blockHtml(ctx: Ctx, b: Block): string {
	switch (b.type) {
		case "text":
			return `<p class="em-text" style="${P(ctx)}">${spansHtml(ctx, b.content)}</p>`;
		case "list": {
			const items = b.from
				? (getPath(ctx.src.vars, b.from) as unknown[] | undefined ?? []).filter((x): x is string => typeof x === "string").map((x) => textHtml(x))
				: (b.items ?? []).map((i) => spansHtml(ctx, i));
			if (!items.length) return "";
			// Als Tabelle statt <ul>: Outlook (Windows) setzt die Punkte sonst links neben den Textbereich (layout-1)
			const cell = `font-family:${ctx.font};font-size:16px;line-height:1.55;color:${ctx.c.text}`;
			return gap(
				`<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">${items.map((i) => `<tr><td valign="top" width="20" class="em-text" style="${cell};padding:0 0 6px 2px;width:20px">&bull;</td><td valign="top" class="em-text" style="${cell};padding:0 0 6px 0">${i}</td></tr>`).join("")}</table>`,
				10,
			);
		}
		case "image": {
			const src = mediaUrl(b.src, ctx.brand.origin);
			if (!src) return "";
			const width = Math.min(b.width ?? INNER, INNER);
			const img = `<img src="${escapeHtml(src)}" width="${width}" alt="${escapeHtml(oneLine(fill(b.alt, ctx.src)))}" style="display:block;width:100%;max-width:${width}px;height:auto;border:0;border-radius:${ctx.brand.radius.card / 2}px">`;
			const href = b.link ? safeUrl(fill(b.link, ctx.src)) : null;
			return gap(href ? `<a href="${escapeHtml(href)}">${img}</a>` : img, 20);
		}
		case "button": {
			const href = safeUrl(fill(b.url, ctx.src));
			return href ? button(ctx, oneLine(fill(b.label, ctx.src)), href) : "";
		}
		case "notice": {
			const tone = toneColor(ctx, b.tone);
			const bg = mix(tone, ctx.c.surface, 0.9);
			return gap(`<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td class="em-notice em-notice-${b.tone} em-text" style="background:${bg};border-left:4px solid ${tone};border-radius:${Math.min(ctx.brand.radius.card, 8)}px;padding:14px 16px;font-family:${ctx.font};font-size:15px;line-height:1.5;color:${ctx.c.text}">${spansHtml(ctx, b.content)}</td></tr></table>`, 16);
		}
		case "steps": {
			const rows = b.items
				.map(
					(s, i) =>
						`<tr><td valign="top" width="40" style="padding:0 12px 14px 0"><table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td align="center" valign="middle" width="28" height="28" class="em-btn" style="width:28px;height:28px;border-radius:14px;background:${ctx.c.brand};color:${ctx.c.onBrand};font-family:${ctx.font};font-size:14px;font-weight:700;line-height:28px">${i + 1}</td></tr></table></td>` +
						`<td valign="top" class="em-text" style="padding:3px 0 14px 0;font-family:${ctx.font};font-size:16px;line-height:1.5;color:${ctx.c.text}"><strong>${textHtml(oneLine(fill(s.title, ctx.src)))}</strong><br>${spansHtml(ctx, s.content)}</td></tr>`,
				)
				.join("");
			return gap(`<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">${rows}</table>`, 8);
		}
		case "video": {
			const href = safeUrl(fill(b.url, ctx.src));
			const thumb = mediaUrl(b.thumbnail, ctx.brand.origin);
			if (!href) return "";
			const title = oneLine(fill(b.title, ctx.src));
			const img = thumb
				? `<a href="${escapeHtml(href)}"><img src="${escapeHtml(thumb)}" width="${INNER}" alt="${escapeHtml(`Video: ${title}`)}" style="display:block;width:100%;max-width:${INNER}px;height:auto;border:0;border-radius:${ctx.brand.radius.card / 2}px"></a>`
				: "";
			return gap(`<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td>${img}</td></tr><tr><td class="em-text" style="padding:10px 0 0 0;font-family:${ctx.font};font-size:16px;line-height:1.5;color:${ctx.c.text}">&#9654;&nbsp;<a href="${escapeHtml(href)}" class="em-link" style="color:${ctx.link};text-decoration:underline;font-weight:600">${escapeHtml(title)}</a></td></tr></table>`, 20);
		}
		case "divider":
			return gap(`<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td class="em-border" style="border-top:1px solid ${ctx.c.border};font-size:0;line-height:0;height:1px">&nbsp;</td></tr></table>`, 24, 8);
		case "items": {
			const list = (getPath(ctx.src.vars, b.from) as unknown[] | undefined) ?? [];
			const wrap = "word-wrap:normal;word-break:normal";
			const cell = `${wrap};font-family:${ctx.font};font-size:15px;line-height:1.45;color:${ctx.c.text};padding:10px 0;border-bottom:1px solid ${ctx.c.border}`;
			const rows = list
				.map((item) => {
					const src = { ...ctx.src, item };
					const detail = b.detail ? fill(b.detail, src) : "";
					return `<tr><td valign="top" class="em-text em-border" style="${cell}">${columnHtml(fill(b.label, src))}${detail ? `<br><span class="em-muted" style="color:${ctx.c.muted};font-size:14px">${columnHtml(detail)}</span>` : ""}</td><td align="right" valign="top" class="em-text em-border" style="${cell};padding-left:16px">${columnHtml(b.amount ? fill(b.amount, src) : "")}</td></tr>`;
				})
				.join("");
			const totals = (b.totals ?? [])
				.map((t) => {
					const value = fill(t.value, ctx.src);
					if (!value.trim()) return "";
					const w = t.strong ? "font-weight:700;" : `color:${ctx.c.textSecondary};font-size:14px;`;
					const base = `${wrap};font-family:${ctx.font};font-size:15px;line-height:1.45;color:${ctx.c.text};padding:8px 0 0 `;
					const label = fill(t.label, ctx.src);
					// Ohne Beschriftung (z. B. Steuerzeile) über beide Spalten, sonst bricht der Text unnötig um
					const left = label.trim() ? `<td valign="top" class="em-text" style="${base}0;${w}">${columnHtml(label)}</td>` : "";
					return `<tr>${left}<td${left ? "" : ' colspan="2"'} align="right" valign="top" class="em-text" style="${base}${left ? 16 : 0}px;${w}">${columnHtml(value)}</td></tr>`;
				})
				.join("");
			return gap(`<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">${rows}${totals}</table>`, 20);
		}
		case "required":
			return "";
	}
}

function blockText(ctx: Ctx, b: Block): string {
	switch (b.type) {
		case "text":
			return spansText(ctx, b.content);
		case "list": {
			const items = b.from
				? ((getPath(ctx.src.vars, b.from) as unknown[] | undefined) ?? []).filter((x): x is string => typeof x === "string")
				: (b.items ?? []).map((i) => spansText(ctx, i));
			return items.map((i) => `- ${i}`).join("\n");
		}
		case "image": {
			const href = b.link ? safeUrl(fill(b.link, ctx.src)) : null;
			return href ? `${oneLine(fill(b.alt, ctx.src))}: ${href}` : "";
		}
		case "button": {
			const href = safeUrl(fill(b.url, ctx.src));
			return href ? `${oneLine(fill(b.label, ctx.src))}: ${href}` : "";
		}
		case "notice":
			return spansText(ctx, b.content);
		case "steps":
			return b.items.map((s, i) => `${i + 1}. ${oneLine(fill(s.title, ctx.src))}\n   ${spansText(ctx, s.content).replace(/\n/g, "\n   ")}`).join("\n");
		case "video": {
			const href = safeUrl(fill(b.url, ctx.src));
			return href ? `Video: ${oneLine(fill(b.title, ctx.src))}\n${href}` : "";
		}
		case "divider":
			return "----------";
		case "items": {
			const list = (getPath(ctx.src.vars, b.from) as unknown[] | undefined) ?? [];
			const lines = list.map((item) => {
				const src = { ...ctx.src, item };
				const detail = b.detail ? fill(b.detail, src) : "";
				const amount = b.amount ? fill(b.amount, src) : "";
				// Ohne Betrags-Spalte ist detail der Wert (z. B. Frage und Antwort eines Formulars): „Label: Wert“.
				// Mit Betrag bleibt es eine Position: „Label (Detail): Betrag“.
				if (!b.amount) return `${fill(b.label, src)}${detail ? `: ${detail}` : ""}`;
				return `${fill(b.label, src)}${detail ? ` (${detail})` : ""}${amount ? `: ${amount}` : ""}`;
			});
			for (const t of b.totals ?? []) {
				const value = fill(t.value, ctx.src);
				if (value.trim()) lines.push(`${fill(t.label, ctx.src)}${t.label ? ": " : ""}${value}`);
			}
			return lines.join("\n");
		}
		case "required":
			return "";
	}
}

/** Pflichtbausteine durch ihren Inhalt ersetzen, Bedingungen auswerten */
export function expandBlocks(manifest: MailManifest, blocks: Block[], anrede: Anrede, src: ValueSource): Block[] {
	const out: Block[] = [];
	for (const b of blocks) {
		if (!conditionHolds(b.when, src)) continue;
		if (b.type === "required") {
			const r = manifest.bausteine.find((x) => x.name === b.id);
			const inner = r ? (r.inhalt[anrede] ?? r.inhalt.du) : [];
			for (const x of inner) if (conditionHolds(x.when, src) && x.type !== "required") out.push(x);
		} else out.push(b);
	}
	return out;
}

// ------------------------------------------------------------------ Layout

function logoHtml(brand: MailBrand, align: "left" | "center"): string {
	const img = (l: NonNullable<MailBrand["logo"]>, cls: string, extra = "") =>
		`<img src="${escapeHtml(l.url)}" width="${l.width}"${l.height ? ` height="${l.height}"` : ""} alt="${escapeHtml(l.alt)}" class="${cls}" style="display:${align === "center" ? "inline-block" : "block"};border:0;outline:none;width:${l.width}px;max-width:100%;height:auto${extra}">`;
	if (brand.logo) {
		const light = img(brand.logo, "em-logo-light");
		const dark = brand.logoDark ? `<div class="em-logo-dark" style="${MSO_HIDE};display:none;max-height:0;overflow:hidden">${img(brand.logoDark, "", `;${MSO_HIDE}`)}</div>` : "";
		return light + dark;
	}
	return brand.siteName ? `<span class="em-text" style="font-size:20px;font-weight:700;color:inherit">${escapeHtml(brand.siteName)}</span>` : "";
}

function darkCss(brand: MailBrand, outerDark: string): string {
	const d = brand.colors.dark;
	const link = readableOn(d.surface, d.brand);
	const notice = (tone: NoticeTone) => {
		const t = tone === "info" ? d.brand : TONES[tone];
		return `.em-notice-${tone}{background:${mix(t, d.surface, 0.82)} !important}`;
	};
	const rules = [
		`.em-body,.em-outer{background:${outerDark} !important}`,
		`.em-card{background:${d.surface} !important}`,
		`.em-text,.em-text td{color:${d.text} !important}`,
		`.em-muted{color:${d.muted} !important}`,
		`.em-link{color:${link} !important}`,
		`.em-border{border-color:${d.border} !important}`,
		`.em-btn,.em-btn-a{background:${d.brand} !important;color:${d.onBrand} !important}`,
		notice("info"),
		notice("success"),
		notice("warning"),
	];
	const logo = brand.logoDark ? `.em-logo-light{display:none !important}.em-logo-dark{display:block !important;max-height:none !important;overflow:visible !important}` : "";
	return (
		`@media (prefers-color-scheme: dark){${rules.join("")}${logo}}` +
		// Outlook.com (Web) setzt im Dunkelmodus data-ogsc / data-ogsb
		`[data-ogsc] .em-text{color:${d.text} !important}[data-ogsc] .em-muted{color:${d.muted} !important}[data-ogsc] .em-link{color:${link} !important}` +
		`[data-ogsb] .em-outer{background:${outerDark} !important}[data-ogsb] .em-card{background:${d.surface} !important}` +
		(brand.logoDark ? `[data-ogsc] .em-logo-light{display:none !important}[data-ogsc] .em-logo-dark{display:block !important;max-height:none !important;overflow:visible !important}` : "")
	);
}

/** Ganze Mail rendern */
export function renderMail(input: RenderInput): RenderedMail {
	const { brand, settings, manifest, anrede } = input;
	const c = brand.colors.light;
	const src: ValueSource = { vars: input.vars, undt: brand.undt };
	const ctx: Ctx = { src, brand, c, link: readableOn(c.surface, c.brand), font: brand.font.stack };

	const groups: { ctx: Ctx; blocks: Block[] }[] = [{ ctx, blocks: expandBlocks(manifest, input.content.bloecke, anrede, src) }];
	for (const x of input.extras ?? []) {
		const g = Array.isArray(x) ? { blocks: x, vars: undefined } : x;
		const gsrc: ValueSource = g.vars ? { ...src, vars: { ...(input.vars as Record<string, unknown>), ...g.vars } } : src;
		groups.push({ ctx: { ...ctx, src: gsrc }, blocks: expandBlocks(manifest, g.blocks, anrede, gsrc) });
	}
	const subject = oneLine(fill(input.content.betreff, src));
	const preheader = oneLine(fill(input.content.vorschau ?? "", src));

	const outerLight = settings.background === "tinted" ? mix(c.brand, "#ffffff", 0.9) : c.bg;
	const outerDark = settings.background === "tinted" ? mix(brand.colors.dark.brand, brand.colors.dark.bg, 0.88) : brand.colors.dark.bg;
	const align = settings.logo === "center" ? "center" : "left";

	const body = groups.flatMap((g) => g.blocks.map((b) => blockHtml(g.ctx, b))).join("");
	const unsubUrl = input.unsubscribe ? safeUrl(input.unsubscribe.url) : null;
	const unsubHtml =
		input.unsubscribe && unsubUrl
			? `${escapeHtml(input.unsubscribe.text)} <a href="${escapeHtml(unsubUrl)}" class="em-link" style="color:${c.muted};text-decoration:underline">${escapeHtml(input.unsubscribe.linkText)}</a>`
			: "";
	const footer = [brand.footer.map((l) => escapeHtml(l)).join("<br>"), unsubHtml].filter(Boolean).join("<br><br>");
	// Vorschautext auffüllen, damit Postfächer keinen Text aus der Mail dahinter zeigen
	const filler = "&#8199;&#847;&zwnj;&nbsp;".repeat(40);

	const html =
		`<!DOCTYPE html><html lang="de" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"><head>` +
		`<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="X-UA-Compatible" content="IE=edge">` +
		`<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><meta name="x-apple-disable-message-reformatting">` +
		`<title>${escapeHtml(subject)}</title>` +
		`<!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]-->` +
		`<style>${brand.fontCss}:root{color-scheme:light dark;supported-color-schemes:light dark}body{margin:0;padding:0;width:100%;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}table{border-collapse:collapse}img{-ms-interpolation-mode:bicubic}a[x-apple-data-detectors]{color:inherit !important;text-decoration:none !important}` +
		`@media (max-width:620px){.em-container{width:100% !important}.em-pad{padding:24px 20px !important}}${darkCss(brand, outerDark)}</style></head>` +
		`<body class="em-body" style="margin:0;padding:0;background:${outerLight}">` +
		(preheader ? `<div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all">${escapeHtml(preheader)}${filler}</div>` : "") +
		`<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" class="em-outer" style="table-layout:fixed;background:${outerLight}"><tr><td align="center" style="padding:24px 12px">` +
		`<!--[if mso]><table role="presentation" width="${WIDTH}" align="center" cellspacing="0" cellpadding="0" border="0"><tr><td><![endif]-->` +
		`<table role="presentation" class="em-container" width="100%" cellspacing="0" cellpadding="0" border="0" style="table-layout:fixed;max-width:${WIDTH}px;width:100%">` +
		`<tr><td align="${align}" class="em-text" style="padding:8px ${PAD}px 20px ${PAD}px;${WRAP};font-family:${ctx.font};color:${c.text}">${logoHtml(brand, align)}</td></tr>` +
		`<tr><td class="em-card em-pad" style="background:${c.surface};border-radius:${brand.radius.card}px;padding:${PAD}px;${WRAP};font-family:${ctx.font};color:${c.text}">${body}</td></tr>` +
		`<tr><td class="em-muted" style="padding:20px ${PAD}px 8px ${PAD}px;${WRAP};font-family:${ctx.font};font-size:12px;line-height:1.5;color:${c.muted};text-align:${align}">${footer}</td></tr>` +
		`</table><!--[if mso]></td></tr></table><![endif]--></td></tr></table></body></html>`;

	const textParts = groups.flatMap((g) => g.blocks.map((b) => blockText(g.ctx, b))).filter((t) => t.trim());
	const unsubText = input.unsubscribe && unsubUrl ? `${input.unsubscribe.text}\n${input.unsubscribe.linkText}: ${unsubUrl}` : "";
	const text = [...textParts, brand.footer.length ? `--\n${brand.footer.join("\n")}` : "", unsubText].filter(Boolean).join("\n\n").replace(/\n{3,}/g, "\n\n");

	return { subject, preheader, html, text, layoutVersion: LAYOUT_VERSION };
}

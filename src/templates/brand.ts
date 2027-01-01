/**
 * Marke und Pflichtangaben für das Mail-Layout: Farben, Schrift, Rundungen und Logos aus emdash-design-system,
 * Fußzeile und `{undt.*}` aus emdash-firmendaten. Beide werden nur gelesen. Fehlt etwas (Plugin nicht
 * eingerichtet, Datenbank nicht erreichbar), gilt ein neutraler Rückfall, damit Mails immer rausgehen.
 */

export interface Palette {
	brand: string;
	onBrand: string;
	text: string;
	textSecondary: string;
	muted: string;
	border: string;
	surface: string;
	bg: string;
}

export interface MailLogo {
	url: string;
	alt: string;
	width: number;
	height: number | null;
}

export interface MailBrand {
	siteName: string;
	/** https://… ohne Pfad; null = unbekannt (dann kein Logo, keine Webfonts) */
	origin: string | null;
	colors: { light: Palette; dark: Palette };
	font: { family: string; stack: string };
	/** @font-face für Programme, die Webfonts laden (Apple Mail) */
	fontCss: string;
	radius: { button: number; card: number };
	logo: MailLogo | null;
	logoDark: MailLogo | null;
	/** Pflichtangaben, eine Zeile je Eintrag, schon aufgelöst */
	footer: string[];
	undt: (key: string) => string;
	/** Bekannte Firmendaten-Felder (für die Prüfung), null = keine Firmendaten */
	undtKeys: string[] | null;
}

export const FONT_FALLBACK = "Arial, Helvetica, sans-serif";

export const NEUTRAL_LIGHT: Palette = {
	brand: "#1f4fd1",
	onBrand: "#ffffff",
	text: "#1d1d1f",
	textSecondary: "#424245",
	muted: "#6e6e73",
	border: "#e3e3e8",
	surface: "#ffffff",
	bg: "#f4f4f6",
};

export const NEUTRAL_DARK: Palette = {
	brand: "#7aa2ff",
	onBrand: "#0b1020",
	text: "#f2f2f4",
	textSecondary: "#d0d0d6",
	muted: "#a1a1aa",
	border: "#34343a",
	surface: "#1c1c1f",
	bg: "#111113",
};

export function neutralBrand(siteName = "", origin: string | null = null): MailBrand {
	return {
		siteName,
		origin,
		colors: { light: NEUTRAL_LIGHT, dark: NEUTRAL_DARK },
		font: { family: "", stack: FONT_FALLBACK },
		fontCss: "",
		radius: { button: 8, card: 12 },
		logo: null,
		logoDark: null,
		footer: siteName ? [siteName] : [],
		undt: () => "",
		undtKeys: null,
	};
}

// ------------------------------------------------------------------ Farben

const HEX_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

export function normalizeHex(value: unknown, fallback: string): string {
	if (typeof value !== "string" || !HEX_RE.test(value.trim())) return fallback;
	const v = value.trim().toLowerCase();
	return v.length === 4 ? `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}` : v;
}

function rgb(hex: string): [number, number, number] {
	const n = Number.parseInt(hex.slice(1), 16);
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function luminance(hex: string): number {
	const [r, g, b] = rgb(hex).map((c) => {
		const s = c / 255;
		return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
	}) as [number, number, number];
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Kontrastverhältnis nach WCAG */
export function contrast(a: string, b: string): number {
	const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p) as [number, number];
	return (x + 0.05) / (y + 0.05);
}

/** Textfarbe auf `bg`: `preferred`, wenn lesbar (≥ 4,5:1), sonst Weiß oder fast Schwarz */
export function readableOn(bg: string, preferred: string): string {
	if (contrast(preferred, bg) >= 4.5) return preferred;
	return contrast("#ffffff", bg) >= contrast("#111111", bg) ? "#ffffff" : "#111111";
}

/** `a` mit Anteil `t` von `b` mischen (0..1) */
export function mix(a: string, b: string, t: number): string {
	const [x, y] = [rgb(a), rgb(b)];
	const c = x.map((v, i) => Math.round(v + (y[i]! - v) * t));
	return `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** Markenfarbe für den Dunkelmodus aus der hellen ableiten: Kontrast zur dunklen Fläche mindestens 3:1 */
export function darkBrandFrom(lightBrand: string, darkSurface: string): string {
	let c = lightBrand;
	for (let i = 0; i < 8 && contrast(c, darkSurface) < 3; i++) c = mix(c, "#ffffff", 0.2);
	return c;
}

function palette(source: Partial<Record<keyof Palette, unknown>> | undefined, fallback: Palette): Palette {
	const p = {} as Palette;
	for (const key of Object.keys(fallback) as (keyof Palette)[]) p[key] = normalizeHex(source?.[key], fallback[key]);
	p.onBrand = readableOn(p.brand, p.onBrand);
	return p;
}

// ------------------------------------------------------------------ Fußzeile

interface SellerLike {
	name?: string;
	representatives?: string[];
	representativesLabel?: string;
	address?: { lines?: string[]; street?: string; addition?: string; postalCode?: string; city?: string; country?: string; countryCode?: string };
	contact?: { email?: string; phone?: string; website?: string };
	register?: { label?: string; court?: string; number?: string } | null;
	complementary?: { name?: string; register?: { label?: string; court?: string; number?: string } | null } | null;
	tax?: { vatId?: string };
}

function registerText(r: SellerLike["register"]): string {
	if (!r?.number) return "";
	return [r.court ? `Registergericht ${r.court}` : "", [r.label, r.number].filter(Boolean).join(" ")].filter(Boolean).join(", ");
}

/**
 * Land für die Anschrift: ausgeschrieben und nur, wenn es nicht Deutschland ist (gleiche Regel wie Impressum und
 * Commerce-PDF). Code aus den Firmendaten (`countryCode`), sonst die Eingabe.
 */
export function countryLabel(country: string | undefined, code: string | undefined): string {
	const c = (code ?? "").trim().toUpperCase();
	const raw = (country ?? "").trim();
	if (c === "DE" || (!c && (!raw || /^(de|deutschland|germany)$/i.test(raw)))) return "";
	if (/^[A-Z]{2}$/.test(c)) {
		try {
			const name = new Intl.DisplayNames(["de"], { type: "region" }).of(c);
			if (name && name !== c) return name;
		} catch {
			// ohne Intl.DisplayNames: Eingabe verwenden
		}
	}
	return /^[A-Za-z]{2}$/.test(raw) ? raw.toUpperCase() : raw;
}

function addressText(a: SellerLike["address"]): string {
	if (!a) return "";
	// Einzelfelder (Firmendaten ab 0.1); sonst die fertigen Zeilen
	if (a.street || a.city || a.postalCode) {
		const parts = [a.addition, a.street, [a.postalCode, a.city].filter(Boolean).join(" "), countryLabel(a.country, a.countryCode)];
		return parts.map((p) => (p ?? "").trim()).filter(Boolean).join(", ");
	}
	return (a.lines ?? []).filter(Boolean).join(", ");
}

/** Pflichtangaben für geschäftliche E-Mails aus den Verkäuferangaben der Firmendaten */
export function footerLines(seller: SellerLike | null, siteName: string): string[] {
	if (!seller?.name) return siteName ? [siteName] : [];
	const lines = [seller.name];
	const address = addressText(seller.address);
	if (address) lines.push(address);
	if (seller.representatives?.length) lines.push(`${seller.representativesLabel || "Vertreten durch"}: ${seller.representatives.join(", ")}`);
	const reg = registerText(seller.register);
	if (reg) lines.push(reg);
	if (seller.complementary?.name) {
		const creg = registerText(seller.complementary.register);
		lines.push(`Persönlich haftende Gesellschafterin: ${seller.complementary.name}${creg ? `, ${creg}` : ""}`);
	}
	if (seller.tax?.vatId) lines.push(`USt-IdNr.: ${seller.tax.vatId}`);
	const contact = [seller.contact?.email, seller.contact?.phone, seller.contact?.website].filter(Boolean).join(" · ");
	if (contact) lines.push(contact);
	return lines;
}

// ------------------------------------------------------------------ Laden

export interface LoadBrandOptions {
	/** https://… der Website; ohne Angabe aus den EmDash-Einstellungen */
	origin?: string | null;
	log?: { warn: (m: string, d?: Record<string, unknown>) => void } | null;
}

function cleanOrigin(value: unknown): string | null {
	if (typeof value !== "string" || !value) return null;
	try {
		const u = new URL(value);
		return u.protocol === "https:" || u.protocol === "http:" ? u.origin : null;
	} catch {
		return null;
	}
}

function logoOf(asset: { url?: string; alt?: string; width?: number | null; height?: number | null } | null | undefined, origin: string | null, siteName: string): MailLogo | null {
	if (!asset?.url || !origin) return null;
	const url = asset.url.startsWith("http") ? asset.url : `${origin}${asset.url}`;
	if (!/^https?:\/\//.test(url)) return null;
	// Anzeige höchstens 200 × 60 px, Seitenverhältnis bleibt
	const w = asset.width ?? 0;
	const h = asset.height ?? 0;
	let width = 160;
	let height: number | null = null;
	if (w > 0 && h > 0) {
		const scale = Math.min(200 / w, 60 / h, 1);
		width = Math.max(1, Math.round(w * scale));
		height = Math.max(1, Math.round(h * scale));
	}
	return { url, alt: asset.alt || siteName, width, height };
}

/** Adresse der Website (https://…), ohne Angabe aus den EmDash-Einstellungen; null = keine oder nicht lesbar */
export async function siteOrigin(given?: string | null): Promise<string | null> {
	const origin = cleanOrigin(given);
	if (origin) return origin;
	try {
		const { getSiteSettings } = await import("emdash");
		return cleanOrigin(((await getSiteSettings()) as { url?: string } | null)?.url);
	} catch {
		return null;
	}
}

let cache: { key: string; at: number; brand: MailBrand } | null = null;
const CACHE_MS = 60_000;

/** Marke laden (eine Minute im Speicher des Workers gehalten). */
export async function loadBrand(opts: LoadBrandOptions = {}): Promise<MailBrand> {
	const key = String(opts.origin ?? "");
	if (cache && cache.key === key && Date.now() - cache.at < CACHE_MS) return cache.brand;

	let siteName = "";
	let origin = cleanOrigin(opts.origin);
	try {
		const { getSiteSettings } = await import("emdash");
		const site = (await getSiteSettings()) as { title?: string; url?: string } | null;
		siteName = site?.title ?? "";
		origin ??= cleanOrigin(site?.url);
	} catch (error) {
		opts.log?.warn("Website-Einstellungen nicht lesbar", { error: String(error).slice(0, 200) });
	}

	// Ohne Seitentitel den Hostnamen nehmen, damit „{seite.name}“ nie leer ist
	if (!siteName && origin) siteName = new URL(origin).hostname.replace(/^www\./, "");
	const brand = neutralBrand(siteName, origin);
	try {
		const ds = await import("emdash-design-system/server");
		const [tokens, logos] = await Promise.all([ds.readDesignTokens(undefined, { origin: origin ?? undefined }), ds.getLogos(undefined, { origin: origin ?? undefined })]);
		const light = palette(tokens.colors.light, NEUTRAL_LIGHT);
		const darkSource = { ...(tokens.colors.dark as Partial<Record<keyof Palette, unknown>> | undefined) };
		// Ohne eigene Dunkel-Markenfarbe die helle nehmen (statt des neutralen Blaus) und nur so weit aufhellen,
		// dass sie auf dunklem Grund erkennbar bleibt
		if (!darkSource.brand || darkSource.brand === NEUTRAL_DARK.brand) darkSource.brand = darkBrandFrom(light.brand, normalizeHex(darkSource.surface, NEUTRAL_DARK.surface));
		brand.colors = { light, dark: palette(darkSource, NEUTRAL_DARK) };
		const family = tokens.fonts.body.family;
		brand.font = { family, stack: family ? `'${family.replace(/'/g, "")}', ${FONT_FALLBACK}` : FONT_FALLBACK };
		brand.fontCss = origin ? ds.fontFaceCss({ fonts: tokens.fonts }) : "";
		const radius = (tokens as unknown as { radius?: { button?: number; card?: number } }).radius;
		brand.radius = { button: clampRadius(radius?.button, 8), card: clampRadius(radius?.card, 12) };
		brand.logo = logoOf(logos.default, origin, siteName);
		brand.logoDark = logoOf(logos.dark && !logos.dark.fallback ? logos.dark : null, origin, siteName);
	} catch (error) {
		opts.log?.warn("Design-System nicht lesbar, neutrales Layout", { error: String(error).slice(0, 200) });
	}
	try {
		const fdm = await import("emdash-firmendaten/server");
		const fd = await fdm.readFirmendaten();
		brand.footer = footerLines(fdm.sellerForInvoice(fd) as SellerLike, siteName);
		brand.undt = (k: string) => fd.get(k, "");
		const values = (fd.snapshot as { values?: Record<string, unknown> } | null)?.values;
		brand.undtKeys = values ? Object.keys(values) : null;
	} catch (error) {
		opts.log?.warn("Firmendaten nicht lesbar, Fußzeile nur mit Seitennamen", { error: String(error).slice(0, 200) });
	}

	cache = { key, at: Date.now(), brand };
	return brand;
}

function clampRadius(v: unknown, fallback: number): number {
	return typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(24, Math.round(v))) : fallback;
}

/** Nur für Tests */
export function clearBrandCache() {
	cache = null;
}

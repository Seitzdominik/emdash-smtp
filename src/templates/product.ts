/**
 * Produktfeld „E-Mails“ (0.2.2): Zusatz in der Bestellbestätigung und optional eine eigene Bestellbestätigung,
 * die nur gilt, wenn die Bestellung genau dieses eine Produkt enthält.
 *
 * Das Feld gehört zur Produkt-Sammlung des Shops (Typ json, Widget „smtp-mailer:emails“, Option `template` mit
 * der ID der Bestellbestätigung). Gespeichert wird nur das JSON unten; geprüft wird beim Speichern des Produkts
 * (validateProductEmails im Hook content:beforeSave des Shops) und noch einmal beim Versand.
 *
 * Format v1 (nur ergänzen, nie umbenennen):
 *   { v: 1, template: "commerce.order-confirmation",
 *     zusatz?:  { du?: Block[], sie?: Block[] },
 *     eigene?:  { aktiv: boolean, du?: MailContent, sie?: MailContent },
 *     mails?:   ProductMail[]   (ab 0.3.0: eigene Mails mit Auslöser und Verzögerung)
 *     updatedAt?: string }
 *
 * Ob eine Produktmail „Werbung“ oder „Info zum Produkt“ ist, steht nicht im Feld (das dürfen Redakteur:innen
 * ändern), sondern als Freigabe eines Admins in emdash-smtp (siehe queue/approval.ts).
 */
import { getTrigger } from "./registry";
import type { Anrede, Block, MailContent, MailManifest, MailTrigger, MailVariable } from "./types";
import { validateBlocks, validateContent, type Issue, type ValidateOptions } from "./validate";

export const PRODUCT_FIELD_WIDGET = "emails";

/** Platzhalter, die nur in Produkt-Texten gelten; der Shop übergibt sie je Produkt */
export const PRODUCT_VARIABLES: MailVariable[] = [
	{ name: "produkt.titel", beschreibung: "Titel des Produkts", beispiel: "Onlinekurs Grundlagen" },
	{ name: "produkt.url", beschreibung: "Link zur Produktseite", beispiel: "https://www.example.com/kurse/grundlagen", optional: true },
];

export interface ProductEmails {
	v: 1;
	template?: string;
	zusatz?: Partial<Record<Anrede, Block[]>>;
	eigene?: { aktiv: boolean } & Partial<Record<Anrede, MailContent>>;
	/** Eigene Mails dieses Produkts (ab 0.3.0) */
	mails?: ProductMail[];
	updatedAt?: string;
}

/** Eigene Mail eines Produkts, ausgelöst durch ein Ereignis (Kauf, Kursstart …) nach X Tagen */
export interface ProductMail {
	/** Stabil, z. B. `pm_k3x9q2m1`; nie ändern, sonst gilt sie als neue Mail (neue Freigabe, neu einplanbar) */
	id: string;
	titel: string;
	/** ID eines angemeldeten Auslösers, z. B. `commerce.purchase` */
	ausloeser: string;
	/** Verzögerung in Tagen ab dem Ereignis (0 = sofort) */
	tage: number;
	aktiv: boolean;
	du?: MailContent;
	sie?: MailContent;
}

export const PRODUCT_MAIL_ID = /^pm_[a-z0-9]{6,32}$/;
export const MAX_PRODUCT_MAILS = 10;
export const MAX_DELAY_DAYS = 365;

/** Vorlage, gegen die eine Produktmail geprüft und gerendert wird: Variablen des Auslösers plus produkt.* */
export function productMailManifest(trigger: MailTrigger): MailManifest {
	// Ab 0.3.3: Du-Form mit Vorname, falls der Auslöser ihn liefert; ohne Namen „Hallo,“ (Bedingung am Baustein)
	const mitVorname = trigger.variablen.some((v) => v.name === "kunde.vorname");
	const hallo = (a: Anrede): Block[] =>
		a === "du" && mitVorname
			? [
					{ type: "text", when: "kunde.vorname", content: [{ text: "Hallo {kunde.vorname}," }] },
					{ type: "text", when: "!kunde.vorname", content: [{ text: "Hallo," }] },
				]
			: [{ type: "text", content: [{ text: a === "du" ? "Hallo," : "Guten Tag," }] }];
	const text = (a: Anrede) => ({ type: "text" as const, content: [{ text: a === "du" ? "hier ist eine Nachricht zu deinem Produkt {produkt.titel}." : "hier ist eine Nachricht zu Ihrem Produkt {produkt.titel}." }] });
	return {
		id: `produktmail.${trigger.id.replace(/\./g, "-")}`,
		plugin: trigger.plugin,
		version: "produktmail-2",
		titel: `Produktmail: ${trigger.titel}`,
		beschreibung: trigger.beschreibung ?? trigger.titel,
		empfaenger: "kunde",
		variablen: [...trigger.variablen, ...PRODUCT_VARIABLES.filter((p) => !trigger.variablen.some((v) => v.name === p.name))],
		bausteine: [],
		standard: {
			du: { betreff: "{produkt.titel}", vorschau: "", bloecke: [...hallo("du"), text("du")] },
			sie: { betreff: "{produkt.titel}", vorschau: "", bloecke: [...hallo("sie"), text("sie")] },
		},
	};
}

/** Neue Mail mit Standardtext (für den Editor) */
export function newProductMail(trigger: MailTrigger, id: string): ProductMail {
	const m = productMailManifest(trigger);
	return { id, titel: "", ausloeser: trigger.id, tage: trigger.minTage ?? 0, aktiv: false, du: m.standard.du, sie: m.standard.sie };
}

export function validateProductMail(mail: unknown, at: string, opts: ValidateOptions = {}): Issue[] {
	const m = mail as ProductMail | null;
	if (!m || typeof m !== "object") return [{ at, message: "Mail fehlt." }];
	const issues: Issue[] = [];
	if (typeof m.id !== "string" || !PRODUCT_MAIL_ID.test(m.id)) issues.push({ at: `${at}.id`, message: "Ungültige ID." });
	if (typeof m.titel !== "string" || !m.titel.trim() || m.titel.length > 120) issues.push({ at: `${at}.titel`, message: "Titel fehlt (höchstens 120 Zeichen)." });
	if (!Number.isInteger(m.tage) || m.tage < 0 || m.tage > MAX_DELAY_DAYS) issues.push({ at: `${at}.tage`, message: `Verzögerung in ganzen Tagen (0 bis ${MAX_DELAY_DAYS}).` });
	const trigger = typeof m.ausloeser === "string" ? getTrigger(m.ausloeser) : null;
	if (!trigger) {
		issues.push({ at: `${at}.ausloeser`, message: `Auslöser ${String(m.ausloeser)} ist nicht angemeldet.` });
		return issues;
	}
	if (!m.du && !m.sie) issues.push({ at, message: "Text fehlt." });
	const manifest = productMailManifest(trigger);
	for (const a of ["du", "sie"] as Anrede[]) {
		const c = m[a];
		if (c) issues.push(...validateContent(c, manifest, opts).map((i) => ({ at: `${at}.${a}.${i.at}`, message: i.message })));
	}
	return issues;
}

/** Inhalt der Mail für die Freigabe: Prüfsumme über Texte (Du und Sie), unabhängig von Titel, Verzögerung, aktiv */
export async function productMailHash(mail: Pick<ProductMail, "du" | "sie">): Promise<string> {
	const canonical = (v: unknown): unknown =>
		Array.isArray(v) ? v.map(canonical) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonical((v as Record<string, unknown>)[k])])) : v;
	const bytes = new TextEncoder().encode(JSON.stringify(canonical({ du: mail.du ?? null, sie: mail.sie ?? null })));
	const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
	return [...digest].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Eingabe für sendTemplate: Produkte in der Reihenfolge des Warenkorbs */
export interface ProductMailInput {
	/** Wert des Produktfelds „E-Mails“ (darf fehlen oder leer sein) */
	emails: unknown;
	produkt: { titel: string; url?: string };
}

export function asProductEmails(value: unknown): ProductEmails | null {
	if (typeof value === "string") {
		try {
			value = JSON.parse(value);
		} catch {
			return null;
		}
	}
	if (!value || typeof value !== "object") return null;
	const v = value as ProductEmails;
	return v.v === 1 ? v : null;
}

/** Manifest um die Produkt-Platzhalter erweitert (für Prüfung und Editor) */
export function withProductVars(manifest: MailManifest): MailManifest {
	const names = new Set(manifest.variablen.map((v) => v.name));
	return { ...manifest, variablen: [...manifest.variablen, ...PRODUCT_VARIABLES.filter((v) => !names.has(v.name))] };
}

/**
 * Produktfeld prüfen. `manifest` ist die Bestellbestätigung (sonst über `template` aus der Registrierung).
 * Leere oder fehlende Werte sind gültig.
 */
export function validateProductEmails(value: unknown, manifest: MailManifest | null, opts: ValidateOptions = {}): Issue[] {
	if (value === null || value === undefined || value === "") return [];
	const v = asProductEmails(value);
	if (!v) return [{ at: "", message: "Unbekanntes Format (erwartet { v: 1, … })." }];
	const issues: Issue[] = [];
	const usesOrderMail = Boolean(v.zusatz?.du?.length || v.zusatz?.sie?.length || v.eigene?.du || v.eigene?.sie || v.eigene?.aktiv);
	// Nur eigene Mails (z. B. bei Kursen ohne Shop) brauchen keine Bestellbestätigung
	if (!manifest && usesOrderMail) issues.push({ at: "template", message: `Die Mail ${v.template ?? "(ohne ID)"} ist nicht registriert.` });
	const m = manifest ? withProductVars(manifest) : null;
	for (const a of m ? (["du", "sie"] as Anrede[]) : []) {
		const blocks = v.zusatz?.[a];
		if (blocks && blocks.length) issues.push(...validateBlocks(blocks, m!, opts).map((i) => ({ at: `zusatz.${a}.${i.at}`, message: i.message })));
		const own = v.eigene?.[a];
		if (own && v.eigene?.aktiv) issues.push(...validateContent(own, m!, opts).map((i) => ({ at: `eigene.${a}.${i.at}`, message: i.message })));
	}
	if (v.eigene?.aktiv && !v.eigene.du && !v.eigene.sie) issues.push({ at: "eigene", message: "Eigene Bestellbestätigung ist eingeschaltet, aber leer." });
	if (v.mails !== undefined) {
		if (!Array.isArray(v.mails)) issues.push({ at: "mails", message: "Liste erwartet." });
		else {
			if (v.mails.length > MAX_PRODUCT_MAILS) issues.push({ at: "mails", message: `Höchstens ${MAX_PRODUCT_MAILS} Mails je Produkt.` });
			const ids = new Set<string>();
			v.mails.forEach((mail, i) => {
				issues.push(...validateProductMail(mail, `mails[${i}]`, opts));
				if (ids.has(mail?.id)) issues.push({ at: `mails[${i}].id`, message: "ID doppelt." });
				ids.add(mail?.id);
			});
		}
	}
	return issues;
}

/** Bausteine für eine Anrede; Sie fällt auf Du zurück, wenn es nur Du gibt */
function forAnrede<T>(map: Partial<Record<Anrede, T>> | undefined, anrede: Anrede): T | undefined {
	return map?.[anrede] ?? (anrede === "sie" ? undefined : map?.du);
}

export interface ProductParts {
	/** Eigene Bestellbestätigung (nur bei genau einem Produkt) */
	content: MailContent | null;
	/** Zusätze je Produkt mit den eigenen Produkt-Werten */
	extras: { blocks: Block[]; vars: Record<string, unknown> }[];
}

/**
 * Was aus den Produktfeldern in die Mail kommt. Ungültiges entfällt mit Warnung (ohne Werte); Prüfung mit dem
 * erweiterten Manifest.
 */
export function productParts(products: readonly ProductMailInput[] | undefined, manifest: MailManifest, anrede: Anrede, opts: ValidateOptions & { warn?: (message: string, data: Record<string, unknown>) => void } = {}): ProductParts {
	const out: ProductParts = { content: null, extras: [] };
	if (!products?.length) return out;
	const m = withProductVars(manifest);
	const produktVars = (p: ProductMailInput) => ({ produkt: { titel: p.produkt?.titel ?? "", url: p.produkt?.url ?? "" } });
	if (products.length === 1) {
		const v = asProductEmails(products[0]!.emails);
		const own = v?.eigene?.aktiv ? forAnrede(v.eigene as Partial<Record<Anrede, MailContent>>, anrede) : undefined;
		if (own) {
			const issues = validateContent(own, m, opts);
			if (!issues.length) out.content = own;
			else opts.warn?.("Eigene Bestellbestätigung des Produkts ungültig, Standard verschickt", { templateId: manifest.id, issue: `${issues[0]!.at}: ${issues[0]!.message}` });
		}
	}
	products.forEach((p, i) => {
		const blocks = forAnrede(asProductEmails(p.emails)?.zusatz, anrede);
		if (!blocks?.length) return;
		const issues = validateBlocks(blocks, m, opts);
		if (issues.length) opts.warn?.("Zusatz eines Produkts ungültig, entfällt", { templateId: manifest.id, position: i + 1, issue: `${issues[0]!.at}: ${issues[0]!.message}` });
		else out.extras.push({ blocks, vars: produktVars(p) });
	});
	return out;
}

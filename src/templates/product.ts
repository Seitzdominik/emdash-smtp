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
 *     updatedAt?: string }
 */
import type { Anrede, Block, MailContent, MailManifest, MailVariable } from "./types";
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
	updatedAt?: string;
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
	if (!manifest) return [{ at: "template", message: `Die Mail ${v.template ?? "(ohne ID)"} ist nicht registriert.` }];
	const m = withProductVars(manifest);
	const issues: Issue[] = [];
	for (const a of ["du", "sie"] as Anrede[]) {
		const blocks = v.zusatz?.[a];
		if (blocks && blocks.length) issues.push(...validateBlocks(blocks, m, opts).map((i) => ({ at: `zusatz.${a}.${i.at}`, message: i.message })));
		const own = v.eigene?.[a];
		if (own && v.eigene?.aktiv) issues.push(...validateContent(own, m, opts).map((i) => ({ at: `eigene.${a}.${i.at}`, message: i.message })));
	}
	if (v.eigene?.aktiv && !v.eigene.du && !v.eigene.sie) issues.push({ at: "eigene", message: "Eigene Bestellbestätigung ist eingeschaltet, aber leer." });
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

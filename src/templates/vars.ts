/**
 * Platzhalter und Variablen: Katalog aus dem Manifest, Werte aus `vars` lesen, Bedingungen auswerten.
 *
 * Schreibweise `{gruppe.feld}` wie `{undt.*}` in den Firmendaten. In `items`-Bausteinen stehen Felder des
 * Eintrags als `{.feld}`. Was nicht genau so aussieht (z. B. `{ a b }`), bleibt als Text stehen.
 */
import type { MailManifest, MailVariable } from "./types";

export const PLACEHOLDER_RE = /\{(\.?[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)*)\}/g;

export type VarKind = "text" | "bool" | "textlist" | "items";

export interface VarInfo {
	name: string;
	kind: VarKind;
	beschreibung: string;
	beispiel?: unknown;
	optional: boolean;
	/** Trägt ein Token bzw. einen Einmal-Link (MailVariable.secret) */
	secret: boolean;
	/** nur bei items: Felder je Eintrag */
	fields?: Map<string, VarInfo>;
}

/** Platzhalter, die es in jeder Vorlage gibt */
export const GLOBAL_VARS: readonly MailVariable[] = [
	{ name: "seite.name", beschreibung: "Name der Website", beispiel: "Muster-Shop" },
	{ name: "seite.url", beschreibung: "Adresse der Website", beispiel: "https://www.example.com" },
];

/** `{undt.<feld>}` aus den Firmendaten (Liste der Felder liefert das Firmendaten-Plugin) */
export const UNDT_RE = /^undt\.[a-z][a-z0-9_]*$/;

function kindOf(v: MailVariable): VarKind {
	if (v.felder) return "items";
	if (Array.isArray(v.beispiel)) return "textlist";
	if (typeof v.beispiel === "boolean") return "bool";
	return "text";
}

function info(v: MailVariable): VarInfo {
	const kind = kindOf(v);
	return {
		name: v.name,
		kind,
		beschreibung: v.beschreibung,
		beispiel: v.beispiel,
		optional: Boolean(v.optional),
		secret: v.secret === true,
		fields: kind === "items" ? new Map((v.felder ?? []).map((f) => [f.name, info(f)])) : undefined,
	};
}

export interface VarCatalog {
	vars: Map<string, VarInfo>;
	/** Gruppen (Präfixe), z. B. `anmeldung`, `bestellung` – für Bedingungen */
	groups: Set<string>;
	/** Bekannte Firmendaten-Felder; null = jedes `undt.<feld>` gilt (Prüfung ohne Firmendaten) */
	undt: Set<string> | null;
}

export function catalogOf(manifest: Pick<MailManifest, "variablen">, undtKeys: Iterable<string> | null = null): VarCatalog {
	const vars = new Map<string, VarInfo>();
	for (const v of [...GLOBAL_VARS, ...manifest.variablen]) vars.set(v.name, info(v));
	const groups = new Set<string>();
	for (const name of vars.keys()) {
		const parts = name.split(".");
		for (let i = 1; i < parts.length; i++) groups.add(parts.slice(0, i).join("."));
	}
	return { vars, groups, undt: undtKeys ? new Set(undtKeys) : null };
}

export function isKnownUndt(catalog: VarCatalog, name: string): boolean {
	if (!UNDT_RE.test(name)) return false;
	return catalog.undt ? catalog.undt.has(name.slice(5)) : true;
}

/** Alle Platzhalter in einem Text */
export function placeholdersIn(text: string): string[] {
	return [...text.matchAll(PLACEHOLDER_RE)].map((m) => m[1]!);
}

// ------------------------------------------------------------------ Werte

export function getPath(source: unknown, path: string): unknown {
	let cur: unknown = source;
	for (const key of path.split(".")) {
		if (cur === null || typeof cur !== "object") return undefined;
		cur = (cur as Record<string, unknown>)[key];
	}
	return cur;
}

/** Gesetzt = nicht leer, nicht false, keine leere Liste, nicht null/undefined */
export function isSet(value: unknown): boolean {
	if (value === null || value === undefined || value === false || value === "") return false;
	if (Array.isArray(value)) return value.length > 0;
	return true;
}

/** Text eines Werts für die Ausgabe. Listen: eine Zeile je Eintrag. Wahr/falsch ergibt keinen Text. */
export function textOf(value: unknown): string {
	if (typeof value === "string") return value;
	if (typeof value === "number") return String(value);
	if (Array.isArray(value)) return value.filter((x) => typeof x === "string" || typeof x === "number").join("\n");
	return "";
}

export interface ValueSource {
	vars: unknown;
	/** Firmendaten-Werte nach Feld (ohne `undt.`) */
	undt: (key: string) => string;
	/** Eintrag in einem items-Baustein */
	item?: unknown;
}

export function lookup(src: ValueSource, name: string): unknown {
	if (name.startsWith(".")) return getPath(src.item, name.slice(1));
	if (name.startsWith("undt.")) return src.undt(name.slice(5));
	return getPath(src.vars, name);
}

/** Platzhalter durch Text ersetzen (ohne Escaping; das macht der Renderer) */
export function fill(text: string, src: ValueSource): string {
	return text.replace(PLACEHOLDER_RE, (_, name: string) => textOf(lookup(src, name)));
}

export function conditionHolds(when: string | undefined, src: ValueSource): boolean {
	if (!when) return true;
	const negate = when.startsWith("!");
	const name = negate ? when.slice(1) : when;
	const set = isSet(lookup(src, name));
	return negate ? !set : set;
}

// ------------------------------------------------------------------ Beispieldaten

/** Beispielwerte aus dem Manifest, als verschachteltes Objekt (Vorschau, Testmail, Tests) */
export function exampleVars(manifest: Pick<MailManifest, "variablen">): Record<string, unknown> {
	const out: Record<string, unknown> = {};
	const set = (target: Record<string, unknown>, path: string, value: unknown) => {
		const keys = path.split(".");
		let cur = target;
		for (const k of keys.slice(0, -1)) cur = (cur[k] ??= {}) as Record<string, unknown>;
		cur[keys[keys.length - 1]!] = value;
	};
	for (const v of [...GLOBAL_VARS, ...manifest.variablen]) {
		if (v.felder) {
			const entry: Record<string, unknown> = {};
			for (const f of v.felder) set(entry, f.name, f.beispiel ?? "");
			set(out, v.name, [entry]);
		} else set(out, v.name, v.beispiel ?? "");
	}
	return out;
}

/**
 * Prüft `vars` gegen das Manifest: Pflichtwerte vorhanden, Typen passen. Liefert Variablennamen, nie Werte
 * (die Meldungen landen im Log).
 */
export function checkVars(manifest: Pick<MailManifest, "variablen">, vars: unknown): string[] {
	const problems: string[] = [];
	if (vars === null || typeof vars !== "object") return ["vars fehlt"];
	for (const v of manifest.variablen) {
		const group = v.name.split(".")[0]!;
		const value = getPath(vars, v.name);
		if (value === undefined || value === null) {
			if (v.optional && !isSet(getPath(vars, group))) continue;
			problems.push(`${v.name} fehlt`);
			continue;
		}
		const kind = kindOf(v);
		const ok =
			kind === "text"
				? typeof value === "string" || typeof value === "number"
				: kind === "bool"
					? typeof value === "boolean"
					: kind === "textlist"
						? Array.isArray(value) && value.every((x) => typeof x === "string")
						: Array.isArray(value) && value.every((x) => x !== null && typeof x === "object");
		if (!ok) problems.push(`${v.name} hat den falschen Typ (${kind} erwartet)`);
	}
	return problems;
}

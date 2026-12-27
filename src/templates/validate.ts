/**
 * Prüfung von Vorlagen und Manifesten. Dieselben Funktionen nutzen Admin, MCP und `validateBlocks` für andere
 * Plugins (Produktfeld), damit überall dieselben Regeln gelten. Meldungen auf Deutsch, mit Ort (`bloecke[2]`).
 */
import { absoluteMediaUrl, BAUSTEINE, isEditorBlockType, MAX_BLOCKS, MAX_IMAGE_WIDTH, MAX_TEXT, MEDIA_PATH_RE, mediaFields, MIN_IMAGE_WIDTH, NOTICE_TONES, SCHRITT, TEXTSTUECK, type Feld, type FeldArt } from "./aufbau";
import { EDITOR_BLOCK_TYPES, type Block, type MailContent, type MailManifest } from "./types";
import { catalogOf, isKnownUndt, placeholdersIn, type VarCatalog, type VarInfo } from "./vars";

export interface Issue {
	/** Ort, z. B. `betreff`, `bloecke[3].content[0]` */
	at: string;
	message: string;
}

export { MAX_BLOCKS, MAX_IMAGE_WIDTH, MAX_TEXT };

const URL_RE = /^(https?:\/\/[^\s]+|mailto:[^\s]+)$/i;
const ONLY_PLACEHOLDER_RE = /^\{[A-Za-z][A-Za-z0-9_.]*\}$/;
const MANIFEST_ID_RE = /^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$/;

interface Scope {
	catalog: VarCatalog;
	/** items-Baustein: Felder des Eintrags für `{.feld}` */
	item?: VarInfo;
	issues: Issue[];
}

function push(scope: Scope, at: string, message: string) {
	scope.issues.push({ at, message });
}

/** Ein Platzhalter: bekannt und als Text einsetzbar. Gibt die Variable zurück (für die Regeln in Adressen). */
function checkPlaceholder(scope: Scope, at: string, name: string): VarInfo | "undt" | null {
	if (name.startsWith(".")) {
		const field = scope.item?.fields?.get(name.slice(1));
		if (!field) push(scope, at, `Unbekannter Platzhalter {${name}}.`);
		else if (field.kind !== "text") push(scope, at, `{${name}} ist kein Text.`);
		return field && field.kind === "text" ? field : null;
	}
	if (name.startsWith("undt.")) {
		if (!isKnownUndt(scope.catalog, name)) {
			push(scope, at, `Unbekannter Platzhalter {${name}} (kein Feld der Firmendaten).`);
			return null;
		}
		return "undt";
	}
	const v = scope.catalog.vars.get(name);
	if (!v) push(scope, at, `Unbekannter Platzhalter {${name}}.`);
	else if (v.kind === "bool") push(scope, at, `{${name}} ist ein Ja/Nein-Wert und nur als Bedingung nutzbar.`);
	else if (v.kind === "items") push(scope, at, `{${name}} ist eine Liste von Einträgen und nur im Baustein Positionen nutzbar.`);
	return v && (v.kind === "text" || v.kind === "textlist") ? v : null;
}

const SECRET_IN_TEXT = (name: string) => `{${name}} enthält einen Einmal-Link und darf nur als Adresse eines Buttons oder Links stehen, nicht im Text.`;

/** Platzhalter, die als Text eingesetzt werden dürfen (geheime Variablen nie) */
function checkText(scope: Scope, at: string, text: unknown, opts: { required?: boolean; singleLine?: boolean } = {}) {
	if (typeof text !== "string") return push(scope, at, "Text fehlt.");
	if (opts.required && !text.trim()) push(scope, at, "Darf nicht leer sein.");
	if (text.length > MAX_TEXT) push(scope, at, `Höchstens ${MAX_TEXT} Zeichen.`);
	if (opts.singleLine && /[\r\n]/.test(text)) push(scope, at, "Kein Zeilenumbruch erlaubt.");
	for (const name of placeholdersIn(text)) {
		const v = checkPlaceholder(scope, at, name);
		if (v && v !== "undt" && v.secret) push(scope, at, SECRET_IN_TEXT(name));
	}
}

/** Die eigene Adresse der Website als Anfang eines Links: `{seite.url}` gefolgt von /, ?, # oder Ende */
const OWN_ORIGIN_RE = /^\{seite\.url\}(?:[/?#]|$)/;

/**
 * Adressen (ab 0.5.6 streng, damit niemand Einmal-Links an fremde Server leitet):
 * - Bild- und Medienadressen (`image`): keine Platzhalter, nur https:// oder der Pfad aus der Medienbibliothek
 *   (ab 0.6.0, wird mit der Adresse der Website ergänzt).
 * - Links: entweder genau ein Platzhalter als ganze Adresse (`{link.url}`), oder ohne Platzhalter, oder beginnend mit
 *   `{seite.url}/…` (eigene Website). Geheime Variablen (secret) nur als ganze Adresse.
 */
function checkUrl(scope: Scope, at: string, url: unknown, opts: { image?: boolean } = {}) {
	if (typeof url !== "string" || !url.trim()) return push(scope, at, "Adresse fehlt.");
	if (url.length > MAX_TEXT) return push(scope, at, `Höchstens ${MAX_TEXT} Zeichen.`);
	if (/[\r\n]/.test(url)) return push(scope, at, "Kein Zeilenumbruch erlaubt.");
	const names = placeholdersIn(url);
	if (opts.image) {
		if (names.length || /[{}]/.test(url)) return push(scope, at, "Bild- und Medienadressen dürfen keine Platzhalter enthalten, nur eine feste https://-Adresse.");
		if (!/^https:\/\/[^\s]+$/i.test(url) && !MEDIA_PATH_RE.test(url)) push(scope, at, "Bildadresse muss mit https:// beginnen oder aus der Medienbibliothek kommen (/_emdash/api/media/file/…).");
		return;
	}
	if (ONLY_PLACEHOLDER_RE.test(url)) {
		// Ganze Adresse aus einer Variable: der Wert kommt vom Plugin, nicht aus der Vorlage
		checkPlaceholder(scope, at, names[0]!);
		return;
	}
	for (const name of names) {
		const v = checkPlaceholder(scope, at, name);
		if (v && v !== "undt" && v.secret) push(scope, at, `{${name}} enthält einen Einmal-Link und ist nur als ganze Adresse erlaubt (genau {${name}}, ohne Text davor oder dahinter).`);
	}
	if (names.length && !OWN_ORIGIN_RE.test(url)) {
		push(scope, at, "Platzhalter in Links nur als ganze Adresse (z. B. {link.url}) oder hinter der eigenen Website ({seite.url}/…).");
	}
	const literal = url.replace(OWN_ORIGIN_RE, (m) => `https://x${m.slice("{seite.url}".length)}`).replace(/\{[^}]*\}/g, "x");
	if (!URL_RE.test(literal)) push(scope, at, "Link muss mit https://, http:// oder mailto: beginnen.");
}

/** Prüfung je Feldart. `parent` ist der Ort des Bausteins, für Meldungen, die ihn als Ganzes betreffen. */
const CHECKS: Record<FeldArt, (scope: Scope, at: string, value: unknown, feld: Feld, parent: string) => void> = {
	text: (scope, at, value) => checkText(scope, at, value),
	zeile: (scope, at, value) => checkText(scope, at, value, { required: true, singleLine: true }),
	janein: (scope, at, value, feld) => {
		if (typeof value !== "boolean") push(scope, at, `${feld.beschreibung.toLowerCase()} muss ja/nein sein.`);
	},
	textstuecke: checkSpans,
	punkte: (scope, at, value, _feld, parent) => {
		const items = value as unknown[];
		if (!items.length) push(scope, parent, "Liste ist leer.");
		items.forEach((item, i) => checkSpans(scope, `${at}[${i}]`, item));
	},
	schritte: (scope, at, value, _feld, parent) => {
		if (!Array.isArray(value) || !value.length) return push(scope, parent, "Mindestens ein Schritt.");
		value.forEach((s, i) => checkFields(scope, `${at}[${i}]`, s, SCHRITT));
	},
	datenliste: (scope, at, value) => {
		const v = scope.catalog.vars.get(value as string);
		if (!v || v.kind !== "textlist") push(scope, at, `${value} ist keine Textliste.`);
	},
	link: (scope, at, value) => checkUrl(scope, at, value),
	bild: (scope, at, value) => checkUrl(scope, at, value, { image: true }),
	ton: (scope, at, value) => {
		if (!(NOTICE_TONES as readonly unknown[]).includes(value)) push(scope, at, "Art: info, success oder warning.");
	},
	breite: (scope, at, value) => {
		if (!(Number.isInteger(value) && (value as number) >= MIN_IMAGE_WIDTH && (value as number) <= MAX_IMAGE_WIDTH)) push(scope, at, `Breite ${MIN_IMAGE_WIDTH} bis ${MAX_IMAGE_WIDTH} px.`);
	},
};

/** Felder nach der Tabelle in aufbau.ts prüfen; optionale nur, wenn sie da sind */
function checkFields(scope: Scope, at: string, value: unknown, felder: Record<string, Feld>) {
	for (const [name, feld] of Object.entries(felder)) {
		const v = (value as Record<string, unknown> | null | undefined)?.[name];
		if (v === undefined && !feld.pflicht) continue;
		CHECKS[feld.art](scope, `${at}.${name}`, v, feld, at);
	}
}

function checkSpans(scope: Scope, at: string, spans: unknown) {
	if (!Array.isArray(spans) || spans.length === 0) return push(scope, at, "Text fehlt.");
	spans.forEach((s: unknown, i) => {
		const here = `${at}[${i}]`;
		if (!s || typeof s !== "object") return push(scope, here, "Ungültiges Textstück.");
		const { text, ...rest } = TEXTSTUECK;
		CHECKS[text.art](scope, here, (s as { text?: unknown }).text, text, here);
		checkFields(scope, here, s, rest);
	});
}

function checkCondition(scope: Scope, at: string, when: unknown) {
	if (when === undefined) return;
	if (typeof when !== "string" || !when) return push(scope, at, "Bedingung ist leer.");
	const name = when.startsWith("!") ? when.slice(1) : when;
	if (name.startsWith("undt.") ? isKnownUndt(scope.catalog, name) : scope.catalog.vars.has(name) || scope.catalog.groups.has(name)) return;
	push(scope, at, `Unbekannte Bedingung ${when}.`);
}

interface BlockRules {
	allowed: ReadonlySet<string>;
	required?: { known: Set<string>; seen: Map<string, number> };
}

function checkBlock(scope: Scope, at: string, block: Block, rules: BlockRules) {
	if (!block || typeof block !== "object" || typeof block.type !== "string") return push(scope, at, "Ungültiger Baustein.");
	if (!rules.allowed.has(block.type)) return push(scope, at, `Baustein „${block.type}“ ist hier nicht erlaubt.`);
	checkCondition(scope, `${at}.when`, block.when);
	if (isEditorBlockType(block.type)) {
		if (block.type === "list") {
			const hasItems = Array.isArray(block.items);
			if (hasItems === (typeof block.from === "string")) return push(scope, at, "Liste braucht entweder Einträge oder eine Quelle (from).");
			const { items, from } = BAUSTEINE.list.felder;
			return checkFields(scope, at, block, hasItems ? { items } : { from });
		}
		return checkFields(scope, at, block, BAUSTEINE[block.type].felder);
	}
	switch (block.type) {
		case "items": {
			const v = scope.catalog.vars.get(block.from);
			if (!v || v.kind !== "items") return push(scope, `${at}.from`, `${block.from} ist keine Liste von Einträgen.`);
			const inner: Scope = { ...scope, item: v };
			checkText(inner, `${at}.label`, block.label, { required: true });
			if (block.detail !== undefined) checkText(inner, `${at}.detail`, block.detail);
			if (block.amount !== undefined) checkText(inner, `${at}.amount`, block.amount, { singleLine: true });
			(block.totals ?? []).forEach((t, i) => {
				checkText(scope, `${at}.totals[${i}].label`, t?.label, { singleLine: true });
				checkText(scope, `${at}.totals[${i}].value`, t?.value);
			});
			return;
		}
		case "required": {
			if (!rules.required) return push(scope, at, "Pflichtbaustein ist hier nicht erlaubt.");
			if (!rules.required.known.has(block.id)) return push(scope, at, `Unbekannter Pflichtbaustein ${block.id}.`);
			rules.required.seen.set(block.id, (rules.required.seen.get(block.id) ?? 0) + 1);
			return;
		}
		default:
			push(scope, at, `Unbekannter Baustein „${(block as { type: string }).type}“.`);
	}
}

const TEMPLATE_TYPES = new Set<string>([...EDITOR_BLOCK_TYPES, "required"]);
const REQUIRED_CONTENT_TYPES = new Set<string>([...EDITOR_BLOCK_TYPES, "items"]);

export interface ValidateOptions {
	/** Felder der Firmendaten; ohne Angabe gilt jedes `undt.<feld>` */
	undtKeys?: Iterable<string> | null;
}

/** Eine Vorlage (Betreff, Vorschautext, Bausteine) gegen ihr Manifest prüfen. */
export function validateContent(content: unknown, manifest: MailManifest, opts: ValidateOptions = {}): Issue[] {
	const scope: Scope = { catalog: catalogOf(manifest, opts.undtKeys ?? null), issues: [] };
	const c = content as MailContent | null;
	if (!c || typeof c !== "object") return [{ at: "", message: "Vorlage fehlt." }];
	checkText(scope, "betreff", c.betreff, { required: true, singleLine: true });
	checkText(scope, "vorschau", c.vorschau ?? "", { singleLine: true });
	if (!Array.isArray(c.bloecke)) return [...scope.issues, { at: "bloecke", message: "Bausteine fehlen." }];
	if (c.bloecke.length > MAX_BLOCKS) push(scope, "bloecke", `Höchstens ${MAX_BLOCKS} Bausteine.`);
	const required = { known: new Set(manifest.bausteine.map((b) => b.name)), seen: new Map<string, number>() };
	c.bloecke.forEach((b, i) => checkBlock(scope, `bloecke[${i}]`, b, { allowed: TEMPLATE_TYPES, required }));
	for (const r of manifest.bausteine) {
		const n = required.seen.get(r.name) ?? 0;
		if (n === 0) push(scope, "bloecke", `Pflichtbaustein „${r.titel}“ fehlt.`);
		if (n > 1) push(scope, "bloecke", `Pflichtbaustein „${r.titel}“ steht ${n}-mal in der Vorlage.`);
	}
	return scope.issues;
}

/**
 * Freie Bausteine ohne Pflichtbausteine prüfen, z. B. den Zusatz am Produkt. `manifest` liefert die erlaubten
 * Platzhalter.
 */
export function validateBlocks(blocks: unknown, manifest: Pick<MailManifest, "variablen">, opts: ValidateOptions = {}): Issue[] {
	const scope: Scope = { catalog: catalogOf(manifest, opts.undtKeys ?? null), issues: [] };
	if (!Array.isArray(blocks)) return [{ at: "bloecke", message: "Bausteine fehlen." }];
	if (blocks.length > MAX_BLOCKS) push(scope, "bloecke", `Höchstens ${MAX_BLOCKS} Bausteine.`);
	blocks.forEach((b, i) => checkBlock(scope, `bloecke[${i}]`, b, { allowed: new Set(EDITOR_BLOCK_TYPES) }));
	return scope.issues;
}

/**
 * Bilder aus der Medienbibliothek mit der Adresse der Website ergänzen (ab 0.6.0), für geprüfte Inhalte. Gibt eine Kopie
 * zurück. Ohne https-Adresse der Website (z. B. auf localhost) könnte kein Mailprogramm das Bild laden: dann Fehler.
 */
export function completeMedia(content: MailContent, origin: string | null): { content: MailContent; issues: Issue[] } {
	const copy = JSON.parse(JSON.stringify(content)) as MailContent;
	const issues: Issue[] = [];
	for (const { at, block, feld } of mediaFields(copy.bloecke)) {
		const url = block[feld] as string;
		if (!MEDIA_PATH_RE.test(url)) continue;
		if (origin?.startsWith("https://")) block[feld] = absoluteMediaUrl(url, origin);
		else issues.push({ at, message: "Bilder aus der Medienbibliothek gehen nur, wenn die Website eine Adresse mit https:// hat (nicht auf localhost)." });
	}
	return { content: copy, issues };
}

/** Ein Manifest prüfen (Aufbau, Standardtexte in beiden Formen, Pflichtbausteine). */
export function validateManifest(manifest: unknown): Issue[] {
	const issues: Issue[] = [];
	const m = manifest as MailManifest | null;
	if (!m || typeof m !== "object") return [{ at: "", message: "Manifest fehlt." }];
	if (typeof m.id !== "string" || !MANIFEST_ID_RE.test(m.id)) issues.push({ at: "id", message: "ID im Format <plugin>.<name> (klein, Bindestriche)." });
	for (const key of ["plugin", "version", "titel", "beschreibung", "empfaenger"] as const) {
		if (typeof m[key] !== "string" || !m[key]) issues.push({ at: key, message: `${key} fehlt.` });
	}
	if (!Array.isArray(m.variablen)) issues.push({ at: "variablen", message: "variablen fehlt." });
	if (!Array.isArray(m.bausteine)) issues.push({ at: "bausteine", message: "bausteine fehlt." });
	if (!m.standard?.du) issues.push({ at: "standard.du", message: "Standardtext in Du-Form fehlt." });
	if (m.empfaenger === "kunde" && !m.standard?.sie) issues.push({ at: "standard.sie", message: "Mails an Kund:innen brauchen auch die Sie-Form." });
	if (issues.length) return issues;

	const names = new Set<string>();
	for (const v of m.variablen) {
		if (names.has(v.name)) issues.push({ at: `variablen.${v.name}`, message: "Doppelt." });
		names.add(v.name);
		if (v.name.startsWith("undt.") || v.name.startsWith("seite.")) issues.push({ at: `variablen.${v.name}`, message: "undt.* und seite.* sind vorgegeben." });
	}
	const catalog = catalogOf(m);
	for (const r of m.bausteine) {
		for (const form of ["du", "sie"] as const) {
			const blocks = r.inhalt?.[form];
			if (form === "sie" && blocks === undefined) continue;
			const scope: Scope = { catalog, issues: [] };
			if (!Array.isArray(blocks) || !blocks.length) scope.issues.push({ at: "", message: "Inhalt fehlt." });
			else blocks.forEach((b, i) => checkBlock(scope, `[${i}]`, b, { allowed: REQUIRED_CONTENT_TYPES }));
			issues.push(...scope.issues.map((x) => ({ at: `bausteine.${r.name}.inhalt.${form}${x.at}`, message: x.message })));
		}
	}
	for (const form of ["du", "sie"] as const) {
		const content = m.standard[form];
		if (!content) continue;
		issues.push(...validateContent(content, m).map((x) => ({ at: `standard.${form}.${x.at}`, message: x.message })));
	}
	return issues;
}

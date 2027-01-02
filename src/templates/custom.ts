/**
 * Eigene Fassungen der Mails (0.2.1): Was im Editor gespeichert wird, gilt je Mail und Anrede.
 *
 * - Aktuelle Fassung: Plugin-Einstellung `mail:<id>` (ctx.kv `settings:mail:<id>`), damit `sendTemplate` sie auch
 *   ohne Anfrage-Kontext über `getPluginSetting()` liest. Fehlt sie, gilt der Standardtext aus dem Manifest.
 * - Versionen: Speicher „versions“, je Mail und Anrede die letzten 50 (Nummer, Person, Zeit, geänderte Teile).
 *   „Auf Standard zurücksetzen“ und „Wiederherstellen“ legen jeweils eine neue Version an.
 */
import { alsText } from "./gleich";
import type { Anrede, Block, MailContent, MailManifest } from "./types";

export const MAIL_SETTING_PREFIX = "mail:";
export const kvMailKey = (id: string) => `settings:${MAIL_SETTING_PREFIX}${id}`;
export const MAX_VERSIONS = 50;

export interface MailOverride {
	/** Laufende Nummer, steigt mit jedem Speichern, Zurücksetzen und Wiederherstellen */
	version: number;
	/** null = Standardtext (nach „Zurücksetzen“), sonst eigene Fassung */
	content: MailContent | null;
	/** Manifest-Version, auf der die Fassung beruht (für „Vorlage wurde aktualisiert“) */
	manifestVersion: string;
	updatedAt: string;
	updatedBy: string | null;
	/** Über den KI-Zugriff gespeichert, `updatedBy` ist dann das Konto des Tokens (ab 0.6.1) */
	ki?: true;
	/** Wer den Vorschlag der KI übernommen hat (ab 0.7.0) */
	uebernommenVon?: string | null;
}

export interface MailOverrides {
	v: 1;
	du?: MailOverride;
	sie?: MailOverride;
}

export function asOverrides(value: unknown): MailOverrides {
	const v = value as Partial<MailOverrides> | null;
	if (!v || typeof v !== "object" || v.v !== 1) return { v: 1 };
	const out: MailOverrides = { v: 1 };
	for (const a of ["du", "sie"] as const) {
		const o = v[a];
		if (o && typeof o === "object" && Number.isInteger(o.version) && typeof o.manifestVersion === "string") {
			out[a] = { version: o.version, content: o.content && typeof o.content === "object" ? o.content : null, manifestVersion: o.manifestVersion, updatedAt: String(o.updatedAt ?? ""), updatedBy: o.updatedBy ?? null, ...(o.ki === true ? { ki: true as const } : {}), ...(o.uebernommenVon ? { uebernommenVon: String(o.uebernommenVon) } : {}) };
		}
	}
	return out;
}

/** Eigener Inhalt für die Anrede, sonst null (= Standard) */
export function customContent(overrides: MailOverrides, anrede: Anrede): MailOverride | null {
	const o = overrides[anrede];
	return o?.content ? o : null;
}

export function standardContent(manifest: MailManifest, anrede: Anrede): MailContent {
	return manifest.standard[anrede] ?? manifest.standard.du;
}

// ------------------------------------------------------------------ Änderungen beschreiben

/** Welche Teile sich geändert haben, als kurze deutsche Liste (ohne Inhalte) */
export function describeChanges(before: MailContent, after: MailContent): string[] {
	const out: string[] = [];
	if (before.betreff !== after.betreff) out.push("Betreff");
	if (before.vorschau !== after.vorschau) out.push("Vorschautext");
	const a = before.bloecke.map(alsText);
	const b = after.bloecke.map(alsText);
	const added = b.filter((x) => !a.includes(x)).length;
	const removed = a.filter((x) => !b.includes(x)).length;
	const edited = Math.min(added, removed);
	if (edited) out.push(`${edited} Baustein${edited === 1 ? "" : "e"} geändert`);
	if (added - edited) out.push(`${added - edited} Baustein${added - edited === 1 ? "" : "e"} neu`);
	if (removed - edited) out.push(`${removed - edited} Baustein${removed - edited === 1 ? "" : "e"} entfernt`);
	if (!added && !removed && a.join("\n") !== b.join("\n")) out.push("Reihenfolge");
	return out;
}

// ------------------------------------------------------------------ Versionen

export type VersionAction = "saved" | "reset" | "restored";

export interface VersionEntry {
	templateId: string;
	anrede: Anrede;
	/** `${templateId}:${anrede}` für die Abfrage */
	key: string;
	version: number;
	action: VersionAction;
	/** null = Standardtext */
	content: MailContent | null;
	manifestVersion: string;
	at: string;
	by: string | null;
	changes: string[];
	/** bei „restored“: welche Version */
	from?: number;
	/** Über den KI-Zugriff angelegt (ab 0.6.1) */
	ki?: true;
	/** Wer den Vorschlag der KI übernommen hat (ab 0.7.0) */
	uebernommenVon?: string | null;
}

export interface VersionStore {
	put(id: string, data: VersionEntry): Promise<void>;
	get(id: string): Promise<VersionEntry | null>;
	query(options: { where?: Record<string, unknown>; orderBy?: Record<string, "asc" | "desc">; limit?: number; cursor?: string }): Promise<{ items: Array<{ id: string; data: VersionEntry }>; cursor?: string; hasMore?: boolean }>;
	deleteMany(ids: string[]): Promise<number>;
}

export const versionId = (templateId: string, anrede: Anrede, version: number) => `${templateId}:${anrede}:${String(version).padStart(6, "0")}`;

export async function listVersions(store: VersionStore, templateId: string, anrede: Anrede, limit = MAX_VERSIONS): Promise<VersionEntry[]> {
	const res = await store.query({ where: { key: `${templateId}:${anrede}` }, orderBy: { version: "desc" }, limit: Math.min(limit, 100) });
	return res.items.map((i) => i.data);
}

/** Version ablegen und ältere über MAX_VERSIONS löschen */
export async function addVersion(store: VersionStore, entry: VersionEntry): Promise<void> {
	await store.put(versionId(entry.templateId, entry.anrede, entry.version), entry);
	const res = await store.query({ where: { key: entry.key }, orderBy: { version: "desc" }, limit: 100 });
	const old = res.items.slice(MAX_VERSIONS).map((i) => i.id);
	if (old.length) await store.deleteMany(old);
}

/** Kurzfassung für Listen (ohne Inhalt) */
export function versionMeta(e: VersionEntry) {
	return { version: e.version, action: e.action, at: e.at, by: e.by, ki: e.ki === true, uebernommenVon: e.uebernommenVon ?? null, changes: e.changes, from: e.from ?? null, manifestVersion: e.manifestVersion, standard: e.content === null };
}

/** Bausteine für einen neuen Entwurf: Pflichtbausteine bleiben, wie sie im Standard stehen */
export function cloneContent(c: MailContent): MailContent {
	return JSON.parse(JSON.stringify(c)) as MailContent;
}

export function requiredIds(blocks: readonly Block[]): string[] {
	return blocks.filter((b): b is Extract<Block, { type: "required" }> => b.type === "required").map((b) => b.id);
}

/**
 * Registrierte Mail-Manifeste. Kommen über `smtpMailer({ templates })` in astro.config als JSON ins Plugin;
 * `createPlugin` trägt sie hier ein. `emdash-smtp/server` läuft im selben Worker und sieht dieselbe Liste.
 * Ungültige Manifeste werden nicht geladen; die Admin-Seite zeigt sie mit den Fehlern.
 */
import { SAMPLE_MANIFEST } from "./sample";
import { SYSTEM_MANIFESTS } from "./system";
import type { MailManifest, MailTrigger, TemplateSettings } from "./types";
import { DEFAULT_TEMPLATE_SETTINGS } from "./types";
import { validateManifest, type Issue } from "./validate";

export interface RejectedManifest {
	id: string;
	issues: Issue[];
}

const manifests = new Map<string, MailManifest>([[SAMPLE_MANIFEST.id, SAMPLE_MANIFEST], ...SYSTEM_MANIFESTS.map((m) => [m.id, m] as [string, MailManifest])]);
let rejected: RejectedManifest[] = [];

export function registerManifests(list: unknown): RejectedManifest[] {
	manifests.clear();
	manifests.set(SAMPLE_MANIFEST.id, SAMPLE_MANIFEST);
	for (const m of SYSTEM_MANIFESTS) manifests.set(m.id, m);
	rejected = [];
	for (const m of Array.isArray(list) ? list : []) {
		const id = typeof (m as MailManifest)?.id === "string" ? (m as MailManifest).id : "(ohne ID)";
		const issues = validateManifest(m);
		if (manifests.has(id)) issues.push({ at: "id", message: "ID ist schon registriert." });
		if (issues.length) rejected.push({ id, issues });
		else manifests.set(id, m as MailManifest);
	}
	return rejected;
}

export function getManifest(id: string): MailManifest | null {
	return manifests.get(id) ?? null;
}

export function listManifests(): MailManifest[] {
	return [...manifests.values()];
}

export function rejectedManifests(): RejectedManifest[] {
	return rejected;
}

// ------------------------------------------------------------------ Auslöser für Produktmails (ab 0.3.0)

const triggers = new Map<string, MailTrigger>();

const TRIGGER_ID = /^[a-z0-9-]+\.[a-z0-9-]+(?:\.[a-z0-9-]+)*$/;

/** Auslöser aus `smtpMailer({ triggers })` übernehmen; ungültige werden mit Grund zurückgegeben */
export function registerTriggers(list: unknown): RejectedManifest[] {
	triggers.clear();
	const out: RejectedManifest[] = [];
	for (const t of Array.isArray(list) ? list : []) {
		const tr = t as MailTrigger;
		const id = typeof tr?.id === "string" ? tr.id : "(ohne ID)";
		const issues: Issue[] = [];
		if (!TRIGGER_ID.test(id)) issues.push({ at: "id", message: "ID im Format <plugin>.<name> (Kleinbuchstaben)." });
		if (typeof tr?.titel !== "string" || !tr.titel.trim()) issues.push({ at: "titel", message: "Titel fehlt." });
		if (typeof tr?.plugin !== "string" || !tr.plugin) issues.push({ at: "plugin", message: "Plugin fehlt." });
		if (tr?.minTage !== undefined && (!Number.isInteger(tr.minTage) || tr.minTage < 0 || tr.minTage > 365)) issues.push({ at: "minTage", message: "Kleinste Verzögerung in ganzen Tagen (0 bis 365)." });
		if (!Array.isArray(tr?.variablen)) issues.push({ at: "variablen", message: "Liste der Variablen fehlt." });
		else
			for (const v of tr.variablen)
				if (typeof v?.name !== "string" || /^(produkt|seite|undt|abmeldung)\./.test(v.name)) issues.push({ at: `variablen.${String(v?.name)}`, message: "produkt.*, seite.*, undt.* und abmeldung.* sind vorgegeben." });
		if (triggers.has(id)) issues.push({ at: "id", message: "ID ist schon registriert." });
		if (issues.length) out.push({ id, issues });
		else triggers.set(id, tr);
	}
	rejectedTriggers = out;
	return out;
}

let rejectedTriggers: RejectedManifest[] = [];

export function getTrigger(id: string): MailTrigger | null {
	return triggers.get(id) ?? null;
}

export function listTriggers(): MailTrigger[] {
	return [...triggers.values()];
}

export function rejectedTriggerList(): RejectedManifest[] {
	return rejectedTriggers;
}

// ------------------------------------------------------------------ Einstellungen (Anrede, Layout)

export const TEMPLATE_SETTING_KEY = "templates";
export const KV_TEMPLATE_SETTINGS = `settings:${TEMPLATE_SETTING_KEY}`;

export function asTemplateSettings(value: unknown): TemplateSettings {
	const v = (value ?? {}) as Partial<TemplateSettings>;
	return {
		v: 1,
		anrede: v.anrede === "sie" ? "sie" : "du",
		logo: v.logo === "center" ? "center" : "left",
		background: v.background === "tinted" ? "tinted" : "light",
		systemMails: v.systemMails !== false,
		updatedAt: typeof v.updatedAt === "string" ? v.updatedAt : DEFAULT_TEMPLATE_SETTINGS.updatedAt,
		updatedBy: typeof v.updatedBy === "string" ? v.updatedBy : DEFAULT_TEMPLATE_SETTINGS.updatedBy,
	};
}

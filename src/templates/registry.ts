/**
 * Registrierte Mail-Manifeste. Kommen über `smtpMailer({ templates })` in astro.config als JSON ins Plugin;
 * `createPlugin` trägt sie hier ein. `emdash-smtp/server` läuft im selben Worker und sieht dieselbe Liste.
 * Ungültige Manifeste werden nicht geladen; die Admin-Seite zeigt sie mit den Fehlern.
 */
import { SAMPLE_MANIFEST } from "./sample";
import { SYSTEM_MANIFESTS } from "./system";
import type { MailManifest, TemplateSettings } from "./types";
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

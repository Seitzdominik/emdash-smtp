/** Gemeinsame Helfer der Routen: Rollen, Person, Protokoll, Zugangsdaten, Testmail-Grenze. */
import type { PluginContext, RouteContext } from "emdash";
import { readEnv } from "emdash-secrets";
import type { AuditStore } from "./engine/audit";
import { asStored, resolveConfig, type Env, type StoredSmtp } from "./engine/config";
import { KIND_MESSAGES } from "./engine/errors";
import { TEST_LIMIT_PER_HOUR, TEST_RATE_KEY, takeSlot } from "./engine/testmail";
import { KV_CONFIG_KEY } from "./meta";
import type { SmtpConfig, Source } from "./engine/config";

/** Rollenstufen in EmDash (@emdash-cms/auth Role) */
export const ROLE_ADMIN = 50;
export const ROLE_EDITOR = 40;

/** EmDash prüft die Berechtigung vor dem Aufruf; settings:manage ist Administratoren vorbehalten. */
export const PERMISSION_ADMIN = "settings:manage";
/** Texte bearbeiten: Redakteur:innen (content:edit_any = Rolle 40) */
export const PERMISSION_EDITOR = "content:edit_any";

export const env: Env = readEnv;

export const ADMIN_ONLY = { ok: false, error: "FORBIDDEN", message: "Das ist Administrator:innen vorbehalten." } as const;
export const EDITOR_ONLY = { ok: false, error: "FORBIDDEN", message: "Das ist Redakteur:innen und Administrator:innen vorbehalten." } as const;

/**
 * Abbruch mit HTTP-Status (z. B. 403). EmDash erkennt den Fehler an Form und Namen (isPluginRouteError), auch wenn
 * das Plugin eine andere Kopie von emdash lädt; Code und Meldung gehen an Admin-Seite und MCP.
 */
export function routeError(code: string, message: string, status: number): Error & { code: string; status: number } {
	const e = new Error(message) as Error & { code: string; status: number };
	e.name = "PluginRouteError";
	e.code = code;
	e.status = status;
	return e;
}

/** Anmelde-, Einladungs- und Registrierungsmails von EmDash enthalten Einmal-Links: anpassen nur Rolle 50 (ab 0.5.6) */
export const AUTH_MAIL_MESSAGE = "Anmelde-, Einladungs- und Registrierungsmails von EmDash darf nur ein Admin anpassen.";

export function role(ctx: RouteContext): number {
	return ctx.user?.role ?? 0;
}

export function isAdmin(ctx: RouteContext): boolean {
	return role(ctx) >= ROLE_ADMIN;
}

export function isEditor(ctx: RouteContext): boolean {
	return role(ctx) >= ROLE_EDITOR;
}

export function by(ctx: RouteContext): string | null {
	return ctx.user?.email || ctx.user?.id || null;
}

export function logStore(ctx: PluginContext): AuditStore {
	return (ctx.storage as unknown as { log: AuditStore }).log;
}

export async function loadStored(ctx: PluginContext): Promise<{ stored: StoredSmtp | null; revision: string | null }> {
	const v = await ctx.kv.getVersioned<unknown>(KV_CONFIG_KEY);
	return { stored: asStored(v?.value), revision: v?.revision ?? null };
}

/** Testmail-Grenze (gemeinsam für alle Testmails): false = Grenze erreicht */
export async function takeTestSlot(ctx: PluginContext): Promise<boolean> {
	const slot = takeSlot(await ctx.kv.get<unknown>(TEST_RATE_KEY), new Date());
	if (!slot) return false;
	await ctx.kv.set(TEST_RATE_KEY, slot);
	return true;
}

export const RATE_LIMITED = { ok: false, error: "RATE_LIMIT", message: `Höchstens ${TEST_LIMIT_PER_HOUR} Testmails pro Stunde. Bitte später noch einmal.` } as const;

/** Aktive Zugangsdaten oder eine Meldung, warum nicht */
export async function activeConfig(ctx: PluginContext): Promise<{ config: SmtpConfig; source: Source } | { config: null; message: string; source: Source | null }> {
	const { stored } = await loadStored(ctx);
	const resolved = await resolveConfig(stored, env);
	if (resolved.config) return { config: resolved.config, source: resolved.source! };
	return { config: null, source: resolved.source, message: resolved.problem ? "Das Passwort im Admin lässt sich nicht lesen. Bitte neu eintragen." : KIND_MESSAGES.config };
}

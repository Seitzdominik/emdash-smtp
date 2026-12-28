/**
 * KI-Zugriff (ab 0.6.0): Schalter „KI darf Kundendaten lesen“ und Sperre für Tokens.
 *
 * - Der Schalter gilt für alles, was einzelne Empfänger:innen betrifft. Vorgabe aus; lässt er sich nicht lesen oder
 *   ist der Wert unbekannt, gilt aus. Ändern können ihn nur Admins im Browser, nie ein Werkzeug oder ein Token.
 * - Sperre: Ein Token mit dem Bereich `admin` dürfte bei EmDash jede Plugin-Route direkt aufrufen. Hier erreicht es
 *   nur Routen, hinter denen ein MCP-Werkzeug steht; alle anderen brauchen eine Anmeldung im Browser. Neue Routen
 *   sind damit von selbst gesperrt.
 */
import type { PluginContext, PluginRoute, RouteContext } from "emdash";
import { audit } from "./engine/audit";
import { ADMIN_ONLY, by, isAdmin, logStore, routeError } from "./context";

export const KV_KI = "settings:ki";

interface KiSettings {
	kundendaten: boolean;
	updatedAt: string;
	updatedBy: string | null;
}

/** Nur ein gespeichertes `true` schaltet ein */
function isOn(value: unknown): boolean {
	return (value as Partial<KiSettings> | null | undefined)?.kundendaten === true;
}

export async function customerDataAllowed(ctx: PluginContext): Promise<boolean> {
	try {
		return isOn(await ctx.kv.get<unknown>(KV_KI));
	} catch (error) {
		ctx.log.warn("KI-Zugriff: Schalter nicht lesbar, Kundendaten bleiben gesperrt", { error: error instanceof Error ? error.name : "Error" });
		return false;
	}
}

// ------------------------------------------------------------------ Schalter im Admin (nur Admins)

export async function kiState(ctx: RouteContext) {
	if (!isAdmin(ctx)) return ADMIN_ONLY;
	const v = await ctx.kv.getVersioned<unknown>(KV_KI);
	return { ok: true as const, kundendaten: isOn(v?.value), revision: v?.revision ?? null };
}

export type KiState = Exclude<Awaited<ReturnType<typeof kiState>>, typeof ADMIN_ONLY>;

export async function kiSave(ctx: RouteContext, input: Record<string, unknown>) {
	if (!isAdmin(ctx)) return ADMIN_ONLY;
	if (typeof input.kundendaten !== "boolean") return { ok: false, error: "INVALID", message: "Bitte an oder aus wählen." } as const;
	const current = await ctx.kv.getVersioned<unknown>(KV_KI);
	const revision = current?.revision ?? null;
	const next: KiSettings = { kundendaten: input.kundendaten, updatedAt: new Date().toISOString(), updatedBy: by(ctx) };
	const write = (input.revision ?? null) === revision ? await ctx.kv.compareAndSet(KV_KI, revision, next) : { applied: false };
	if (!write.applied) return { ok: false, error: "CONFLICT", message: "Jemand hat den Schalter inzwischen geändert. Bitte die Seite neu laden." } as const;
	if (isOn(current?.value) !== next.kundendaten) await audit(logStore(ctx), { action: "ki_changed", by: by(ctx), message: `KI darf Kundendaten lesen: ${next.kundendaten ? "eingeschaltet" : "ausgeschaltet"}` });
	return kiState(ctx);
}

// ------------------------------------------------------------------ Sperre für Tokens

/**
 * Kommt der Aufruf mit einem Token (MCP oder direkt)? EmDash nimmt Tokens nur als `Authorization: Bearer`; der Admin
 * im Browser nutzt Cookies. `Basic` zählt nicht: Das schickt der Browser bei einer Website mit Passwortschutz mit.
 * Lässt sich der Aufruf nicht prüfen, gilt er als Token.
 */
export function isTokenCall(ctx: Pick<RouteContext, "request">): boolean {
	const headers = ctx.request?.headers;
	if (!headers) return true;
	return /^\s*bearer\b/i.test(headers.get("authorization") ?? "");
}

/** Technische Antwort des Mailservers (kann Servernamen und Konten nennen): nur für Admins im Browser (ab 0.6.5) */
export function serverDetail(ctx: RouteContext, error: { detail: string | null }): { detail?: string | null } {
	return isAdmin(ctx) && !isTokenCall(ctx) ? { detail: error.detail } : {};
}

/** Felder mit Namen oder Adressen aus dem Team (wer hat geändert, eigene Adresse der Testmail) */
const STAFF_KEYS: ReadonlySet<string> = new Set(["updatedBy", "by", "to", "uebernommenVon"]);
/** Mail-Texte bleiben unverändert, sonst passte der gelesene Inhalt nicht mehr zum gespeicherten */
const CONTENT_KEYS: ReadonlySet<string> = new Set(["content", "standard"]);

export function withoutStaff<T>(value: T): T {
	if (Array.isArray(value)) return value.map(withoutStaff) as T;
	if (!value || typeof value !== "object") return value;
	return Object.fromEntries(Object.entries(value).flatMap(([k, v]) => (STAFF_KEYS.has(k) ? [] : [[k, CONTENT_KEYS.has(k) ? v : withoutStaff(v)]]))) as T;
}

/** Routen für Tokens sperren, außer sie gehören zu einem Werkzeug. Öffentliche Routen bleiben, wie sie sind. */
export function guardRoutes(routes: Record<string, PluginRoute>, toolRoutes: ReadonlySet<string>, addressRoutes: ReadonlySet<string>): Record<string, PluginRoute> {
	return Object.fromEntries(
		Object.entries(routes).map(([name, route]) => {
			if (route.public) return [name, route];
			const handler: PluginRoute["handler"] = async (ctx) => {
				if (!isTokenCall(ctx)) return route.handler(ctx);
				if (!toolRoutes.has(name)) throw routeError("TOKEN_NOT_ALLOWED", "Das geht nur im Admin nach der Anmeldung, nicht mit einem Token.", 403);
				const result = await route.handler(ctx);
				return addressRoutes.has(name) ? result : withoutStaff(result);
			};
			return [name, { ...route, handler }];
		}),
	);
}

/**
 * SMTP-Versand für EmDash (natives Plugin, läuft im Worker). Export `emdash-smtp/plugin`.
 *
 * - Hook `email:deliver` (exklusiv): Unter Einstellungen → E-Mail „smtp-mailer“ als Anbieter wählen.
 * - Zugangsdaten aus dem Admin (Seite „SMTP-Versand“, Passwort verschlüsselt mit emdash-secrets) oder, wenn dort
 *   nichts eingetragen ist, aus den Secrets SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM, SMTP_FROM_NAME.
 * - Routen nur für Administratoren (settings:manage und Rolle ≥ 50). Keine öffentlichen Routen, keine MCP-Tools.
 *   Keine Antwort enthält das Passwort, auch nicht verschlüsselt (Test: src/__tests__/exposure.test.ts).
 * - Protokoll (Speicher „log“): Änderungen an den Zugangsdaten und Testmails, ohne Passwort und ohne Empfänger.
 */
import { definePlugin } from "emdash";
import type { PluginContext, ResolvedPlugin, RouteContext } from "emdash";
import { readEnv } from "emdash-secrets";
import { audit, recent, savedMessage, type AuditStore } from "./engine/audit";
import { adminView, asStored, buildStored, resolveConfig, secretsView, type Env, type StoredSmtp } from "./engine/config";
import { classifySmtpError, KIND_MESSAGES } from "./engine/errors";
import { MICROSOFT_365_NOTE, PRESETS } from "./engine/presets";
import { TEST_LIMIT_PER_HOUR, TEST_RATE_KEY, takeSlot, testMail } from "./engine/testmail";
import { createSession, HOOK_TIMEOUT_MS } from "./engine/transport";
import { ADMIN_PAGES, CAPABILITIES, KV_CONFIG_KEY, PLUGIN_ID, VERSION } from "./meta";
import { isEmail } from "./engine/config";

/** Rollenstufe Administrator in EmDash (@emdash-cms/auth Role.ADMIN). */
const ROLE_ADMIN = 50;
/** EmDash prüft die Berechtigung vor dem Aufruf; settings:manage ist Administratoren vorbehalten. */
const PERMISSION = "settings:manage";

export const STORAGE = { log: { indexes: ["at", "action"] } } as const;

const env: Env = readEnv;

const ADMIN_ONLY = { ok: false, error: "FORBIDDEN", message: "Das ist Administrator:innen vorbehalten." } as const;

function isAdmin(ctx: RouteContext): boolean {
	return (ctx.user?.role ?? 0) >= ROLE_ADMIN;
}

function by(ctx: RouteContext): string | null {
	return ctx.user?.email || ctx.user?.id || null;
}

function logStore(ctx: PluginContext): AuditStore {
	return (ctx.storage as unknown as { log: AuditStore }).log;
}

async function loadStored(ctx: PluginContext): Promise<{ stored: StoredSmtp | null; revision: string | null }> {
	const v = await ctx.kv.getVersioned<unknown>(KV_CONFIG_KEY);
	return { stored: asStored(v?.value), revision: v?.revision ?? null };
}

/** Zustand für die Admin-Seite. Enthält nie das Passwort, nur dessen Zustand. */
export async function adminState(ctx: PluginContext) {
	const { stored, revision } = await loadStored(ctx);
	const [admin, secrets, resolved, key, log] = await Promise.all([
		adminView(stored, env),
		secretsView(env),
		resolveConfig(stored, env),
		env("EMDASH_ENCRYPTION_KEY"),
		recent(logStore(ctx)),
	]);
	return {
		ok: true as const,
		version: VERSION,
		revision,
		admin,
		secrets,
		active: { source: resolved.source, problem: resolved.problem, ready: Boolean(resolved.config) },
		encryptionReady: Boolean(key),
		presets: PRESETS,
		microsoftNote: MICROSOFT_365_NOTE,
		testLimitPerHour: TEST_LIMIT_PER_HOUR,
		log,
	};
}

export type AdminState = Awaited<ReturnType<typeof adminState>>;

export function createPlugin(): ResolvedPlugin {
	return definePlugin({
		id: PLUGIN_ID,
		version: VERSION,
		capabilities: [...CAPABILITIES],
		storage: STORAGE as never,
		admin: {
			// Muss zu adminPages im Descriptor passen, sonst fehlt die Seite in der Admin-Seitenleiste
			pages: [...ADMIN_PAGES],
		},
		hooks: {
			"email:deliver": {
				exclusive: true,
				// EmDash bricht Hooks sonst nach 5 s ab; eine SMTP-Mail dauert bei manchen Anbietern länger (Proton bis über 10 s).
				// Die Sitzung selbst gibt nach DEFAULT_DEADLINE_MS (25 s) mit einer verständlichen Meldung auf.
				timeout: HOOK_TIMEOUT_MS,
				handler: async ({ message }, ctx) => {
					const { stored } = await loadStored(ctx);
					const resolved = await resolveConfig(stored, env);
					if (!resolved.config) {
						throw new Error(
							resolved.problem
								? "SMTP: Das Passwort im Admin lässt sich nicht lesen (EMDASH_ENCRYPTION_KEY fehlt oder wurde gewechselt). Bitte unter SMTP-Versand neu eintragen."
								: "SMTP ist nicht eingerichtet: Zugangsdaten unter SMTP-Versand eintragen oder die Secrets SMTP_HOST, SMTP_USER, SMTP_PASS setzen.",
						);
					}
					const session = createSession(resolved.config, { log: ctx.log });
					try {
						await session.send({ to: message.to, cc: message.cc, replyTo: message.replyTo, subject: message.subject, text: message.text, html: message.html });
					} finally {
						await session.close();
					}
				},
			},
		},
		routes: {
			"admin/state": {
				permission: PERMISSION,
				handler: async (ctx) => (isAdmin(ctx) ? adminState(ctx) : ADMIN_ONLY),
			},
			"admin/save": {
				permission: PERMISSION,
				methods: ["POST"],
				handler: async (ctx) => {
					if (!isAdmin(ctx)) return ADMIN_ONLY;
					const input = (ctx.input ?? {}) as { config?: unknown; revision?: unknown };
					const { stored: previous, revision } = await loadStored(ctx);
					if ((input.revision ?? null) !== revision) return { ok: false, error: "CONFLICT", message: "Jemand hat die Angaben inzwischen geändert. Bitte die Seite neu laden." };
					const result = await buildStored(input.config, previous, { env, now: () => new Date(), by: by(ctx) });
					if (!result.ok) return result;
					const write = await ctx.kv.compareAndSet(KV_CONFIG_KEY, revision, result.stored);
					if (!write.applied) return { ok: false, error: "CONFLICT", message: "Jemand hat die Angaben inzwischen geändert. Bitte die Seite neu laden." };
					await audit(logStore(ctx), { action: "saved", by: by(ctx), message: savedMessage(result.changed, !previous), fields: result.changed });
					return adminState(ctx);
				},
			},
			"admin/remove": {
				permission: PERMISSION,
				methods: ["POST"],
				handler: async (ctx) => {
					if (!isAdmin(ctx)) return ADMIN_ONLY;
					const { stored, revision } = await loadStored(ctx);
					if (!stored || revision === null) return { ok: false, error: "NOTHING", message: "Im Admin ist nichts eingetragen." };
					const del = await ctx.kv.compareAndDelete(KV_CONFIG_KEY, revision);
					if (!del.applied) return { ok: false, error: "CONFLICT", message: "Jemand hat die Angaben inzwischen geändert. Bitte die Seite neu laden." };
					await audit(logStore(ctx), { action: "removed", by: by(ctx), message: "Zugangsdaten im Admin entfernt (es gelten die Secrets, falls gesetzt)" });
					return adminState(ctx);
				},
			},
			"admin/test": {
				permission: PERMISSION,
				methods: ["POST"],
				handler: async (ctx) => {
					if (!isAdmin(ctx)) return ADMIN_ONLY;
					const to = typeof (ctx.input as { to?: unknown } | null)?.to === "string" ? ((ctx.input as { to: string }).to).trim().toLowerCase() : "";
					if (!isEmail(to)) return { ok: false, error: "INVALID", message: "Bitte eine gültige Empfängeradresse eintragen." };
					const now = new Date();
					const slot = takeSlot(await ctx.kv.get<unknown>(TEST_RATE_KEY), now);
					if (!slot) return { ok: false, error: "RATE_LIMIT", message: `Höchstens ${TEST_LIMIT_PER_HOUR} Testmails pro Stunde. Bitte später noch einmal.` };
					await ctx.kv.set(TEST_RATE_KEY, slot);

					const { stored } = await loadStored(ctx);
					const resolved = await resolveConfig(stored, env);
					if (!resolved.config) {
						const message = resolved.problem ? "Das Passwort im Admin lässt sich nicht lesen. Bitte neu eintragen." : KIND_MESSAGES.config;
						await audit(logStore(ctx), { action: "test_failed", by: by(ctx), message: `Testmail nicht gesendet: ${message}`, source: resolved.source, kind: "config" });
						return { ok: false, error: "SEND_FAILED", kind: "config", message, detail: null, source: resolved.source, totalMs: 0 };
					}
					const session = createSession(resolved.config, { log: ctx.log });
					const t0 = Date.now();
					try {
						const timing = await session.send(testMail({ to, siteName: ctx.site?.name || "deiner Website", source: resolved.source!, host: resolved.config.host, at: now }));
						const totalMs = Date.now() - t0;
						await audit(logStore(ctx), { action: "test_ok", by: by(ctx), message: `Testmail gesendet (${(totalMs / 1000).toFixed(1).replace(".", ",")} s)`, source: resolved.source, ms: totalMs });
						return { ok: true, source: resolved.source, host: resolved.config.host, port: resolved.config.port, connectMs: timing.connectMs, sendMs: timing.sendMs, totalMs };
					} catch (error) {
						const e = classifySmtpError(error);
						const totalMs = Date.now() - t0;
						await audit(logStore(ctx), { action: "test_failed", by: by(ctx), message: `Testmail fehlgeschlagen: ${e.message}`, source: resolved.source, kind: e.kind, ms: totalMs });
						return { ok: false, error: "SEND_FAILED", kind: e.kind, message: e.message, detail: e.detail, source: resolved.source, totalMs };
					} finally {
						await session.close();
					}
				},
			},
		},
	});
}

export default createPlugin;

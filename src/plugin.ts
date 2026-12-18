/**
 * SMTP-Versand für EmDash (natives Plugin, läuft im Worker). Export `emdash-smtp/plugin`.
 *
 * - Hook `email:deliver` (exklusiv): Unter Einstellungen → E-Mail „smtp-mailer“ als Anbieter wählen.
 * - Zugangsdaten aus dem Admin (Seite „SMTP-Versand“, Passwort verschlüsselt mit emdash-secrets) oder, wenn dort
 *   nichts eingetragen ist, aus den Secrets SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM, SMTP_FROM_NAME.
 * - Routen admin/* nur für Administratoren (settings:manage und Rolle ≥ 50), mails/* für Redakteur:innen
 *   (content:edit_any und Rolle ≥ 40). Keine öffentlichen Routen.
 *   Keine Antwort enthält das Passwort, auch nicht verschlüsselt (Test: src/__tests__/exposure.test.ts).
 * - Protokoll (Speicher „log“): Änderungen an den Zugangsdaten und Testmails, ohne Passwort und ohne Empfänger.
 */
import { definePlugin } from "emdash";
import type { PluginContext, ResolvedPlugin } from "emdash";
import { audit, recent, savedMessage } from "./engine/audit";
import { adminView, buildStored, resolveConfig, secretsView } from "./engine/config";
import { classifySmtpError, KIND_MESSAGES } from "./engine/errors";
import { MICROSOFT_365_NOTE, PRESETS } from "./engine/presets";
import { TEST_LIMIT_PER_HOUR, TEST_RATE_KEY, takeSlot, testMail } from "./engine/testmail";
import { createSession, HOOK_TIMEOUT_MS } from "./engine/transport";
import { ADMIN_PAGES, CAPABILITIES, FIELD_WIDGETS, KV_CONFIG_KEY, PLUGIN_ID, STORAGE, VERSION } from "./meta";
import { isEmail } from "./engine/config";
import { activeConfig, ADMIN_ONLY, by, env, isAdmin, loadStored, logStore, PERMISSION_ADMIN, PERMISSION_EDITOR } from "./context";
import { systemMessage } from "./systemmail";
import { MCP_TOOLS, mcpPreview, mcpProductCheck, mcpProductPreview, mcpScheduled, mcpWithoutHtml } from "./mcp";
import { UNSUBSCRIBE_ROUTE, validUnsubscribePage } from "./queue/optout";
import { APPROVAL_PREFIX, asApproval } from "./queue/approval";
import { editorOnly, optoutChange, optoutState, productMailApprove, productMailPreview, productMailRevoke, productMailStates, productMailTest, queueCancel, queueList, queueRetry, unsubscribeHandler } from "./queue/routes";
import { runQueue, type RunDeps } from "./queue/run";
import { storesOf } from "./queue/store";
import { loadBrand } from "./templates/brand";
import { editorRoute, mailGet, mailPreview, mailReset, mailRestore, mailSave, mailsList, mailTest, mailVersion, productInfo, productPreview, productTest } from "./mails";
import { previewTemplate, sendTemplateWith } from "./templates/api";
import { asTemplateSettings, KV_TEMPLATE_SETTINGS, listManifests, registerManifests, registerTriggers, rejectedManifests } from "./templates/registry";
import { LAYOUT_VERSION } from "./templates/render";
import { SAMPLE_ID } from "./templates/sample";
import type { Anrede, MailManifest, TemplateSettings } from "./templates/types";

export { STORAGE };

/** Cron für die Warteschlange: alle 5 Minuten */
export const QUEUE_CRON = "versand";
export const QUEUE_SCHEDULE = "*/5 * * * *";
const KV_CRON = "queue:cron";
const CRON_TIMEOUT_MS = 60_000;

async function ensureCron(ctx: PluginContext) {
	if (!ctx.cron || (await ctx.kv.get<string>(KV_CRON)) === QUEUE_SCHEDULE) return;
	await ctx.cron.schedule(QUEUE_CRON, { schedule: QUEUE_SCHEDULE });
	await ctx.kv.set(KV_CRON, QUEUE_SCHEDULE);
}

export function queueDeps(ctx: PluginContext): RunDeps {
	return {
		stores: storesOf(ctx.storage as unknown as Record<string, unknown>),
		kv: ctx.kv,
		log: ctx.log,
		content: (ctx as unknown as { content?: RunDeps["content"] }).content ?? null,
		brand: () => loadBrand({ origin: ctx.site?.url ?? null, log: ctx.log }),
		settings: async () => asTemplateSettings(await ctx.kv.get<unknown>(KV_TEMPLATE_SETTINGS)),
		sender: async () => {
			const active = await activeConfig(ctx);
			if (!active.config) return null;
			// Eine Sitzung je Lauf; wird nach dem Lauf im Cron-Hook geschlossen
			const session = createSession(active.config, { log: ctx.log });
			openSessions.add(session);
			return (m) => session.send(m);
		},
	};
}

const openSessions = new Set<{ close(): Promise<void> }>();

const PERMISSION = PERMISSION_ADMIN;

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
		werbung: await werbungState(ctx),
	};
}

/**
 * Ab 0.3.3: Freigegebene Werbe-Mails brauchen die Website-Adresse (Abmeldelink). Fehlt sie, schlägt der Versand
 * mit „vorlage:config“ fehl; die Seite warnt vorher.
 */
async function werbungState(ctx: PluginContext): Promise<{ freigegeben: number; ohneUrl: boolean }> {
	let freigegeben = 0;
	try {
		const list = await ctx.kv.list(`settings:${APPROVAL_PREFIX}`);
		freigegeben = list.filter((e) => asApproval(e.value)?.art === "werbung").length;
	} catch {
		return { freigegeben: 0, ohneUrl: false };
	}
	if (!freigegeben) return { freigegeben, ohneUrl: false };
	const brand = await loadBrand({ origin: ctx.site?.url ?? null, log: ctx.log });
	return { freigegeben, ohneUrl: !brand.origin };
}

export type AdminState = Awaited<ReturnType<typeof adminState>>;

// ------------------------------------------------------------------ Vorlagen (0.2)

async function loadTemplateSettings(ctx: PluginContext): Promise<{ settings: TemplateSettings; revision: string | null }> {
	const v = await ctx.kv.getVersioned<unknown>(KV_TEMPLATE_SETTINGS);
	return { settings: asTemplateSettings(v?.value), revision: v?.revision ?? null };
}

function manifestSummary(m: MailManifest) {
	return {
		id: m.id,
		plugin: m.plugin,
		version: m.version,
		titel: m.titel,
		beschreibung: m.beschreibung,
		empfaenger: m.empfaenger,
		anhaenge: [...(m.anhaenge ?? [])],
		variablen: m.variablen.map((v) => ({ name: v.name, beschreibung: v.beschreibung })),
		bausteine: m.bausteine.map((b) => ({ name: b.name, titel: b.titel })),
		formen: m.standard.sie ? ["du", "sie"] : ["du"],
	};
}

/** Zustand der Vorlagen für die Admin-Seite */
export async function templatesState(ctx: PluginContext) {
	const { settings, revision } = await loadTemplateSettings(ctx);
	return {
		ok: true as const,
		layoutVersion: LAYOUT_VERSION,
		sampleId: SAMPLE_ID,
		settings,
		revision,
		mails: listManifests().map(manifestSummary),
		rejected: rejectedManifests(),
	};
}

export type TemplatesState = Awaited<ReturnType<typeof templatesState>>;

function anredeOf(value: unknown): Anrede | undefined {
	return value === "du" || value === "sie" ? value : undefined;
}

export interface PluginOptions {
	/** Mail-Manifeste anderer Plugins (aus astro.config: smtpMailer({ templates })) */
	templates?: unknown;
	/** Auslöser für Produktmails (ab 0.3.0, aus astro.config: smtpMailer({ triggers })) */
	triggers?: unknown;
	/** Abmeldeseite der Website (ab 0.3.2, aus astro.config: smtpMailer({ unsubscribePage: "/abmelden" })) */
	unsubscribePage?: unknown;
}

export function createPlugin(options: PluginOptions = {}): ResolvedPlugin {
	const rejected = registerManifests(options.templates);
	if (rejected.length) console.warn(`[smtp] ${rejected.length} Mail-Vorlage(n) nicht geladen: ${rejected.map((r) => r.id).join(", ")}`);
	const badTriggers = registerTriggers(options.triggers);
	if (badTriggers.length) console.warn(`[smtp] ${badTriggers.length} Auslöser nicht geladen: ${badTriggers.map((r) => r.id).join(", ")}`);
	const unsubscribePage = validUnsubscribePage(options.unsubscribePage);
	if (options.unsubscribePage !== undefined && !unsubscribePage) console.warn("[smtp] unsubscribePage ungültig (nur Pfad wie \"/abmelden\"); der Abmeldelink meldet direkt ab.");
	return definePlugin({
		id: PLUGIN_ID,
		version: VERSION,
		capabilities: [...CAPABILITIES],
		storage: STORAGE as never,
		// MCP-Werkzeuge nur für Mail-Texte (Rolle ab 40); nichts zu SMTP-Zugang, Einstellungen oder Protokoll
		mcp: { tools: MCP_TOOLS as never },
		admin: {
			// Muss zu adminPages im Descriptor passen, sonst fehlt die Seite in der Admin-Seitenleiste
			pages: [...ADMIN_PAGES],
			fieldWidgets: FIELD_WIDGETS.map((w) => ({ ...w, fieldTypes: [...w.fieldTypes] })),
		},
		hooks: {
			"plugin:activate": {
				handler: async (_event, ctx) => {
					await ensureCron(ctx);
				},
			},
			cron: {
				// Ein Lauf mit mehreren SMTP-Mails dauert länger als EmDashs 5 s
				timeout: CRON_TIMEOUT_MS,
				handler: async (event, ctx) => {
					if ((event as { name?: string }).name !== QUEUE_CRON) return;
					try {
						await runQueue(queueDeps(ctx), { budgetMs: CRON_TIMEOUT_MS - 15_000 });
					} finally {
						for (const s of openSessions) await s.close().catch(() => {});
						openSessions.clear();
					}
				},
			},
			"email:deliver": {
				exclusive: true,
				// EmDash bricht Hooks sonst nach 5 s ab; eine SMTP-Mail dauert bei manchen Anbietern länger (Proton bis über 10 s).
				// Die Sitzung selbst gibt nach DEFAULT_DEADLINE_MS (25 s) mit einer verständlichen Meldung auf.
				timeout: HOOK_TIMEOUT_MS,
				handler: async ({ message: original, source }, ctx) => {
					// Cron nachholen, falls plugin:activate bei einem Update nicht lief (Marker in kv, danach ein kv-Lesen)
					await ensureCron(ctx).catch((e) => ctx.log.warn("Cron für geplante Mails nicht eingerichtet", { error: e instanceof Error ? e.message : String(e) }));
					const { stored } = await loadStored(ctx);
					const resolved = await resolveConfig(stored, env);
					if (!resolved.config) {
						throw new Error(
							resolved.problem
								? "SMTP: Das Passwort im Admin lässt sich nicht lesen (EMDASH_ENCRYPTION_KEY fehlt oder wurde gewechselt). Bitte unter SMTP-Versand neu eintragen."
								: "SMTP ist nicht eingerichtet: Zugangsdaten unter SMTP-Versand eintragen oder die Secrets SMTP_HOST, SMTP_USER, SMTP_PASS setzen.",
						);
					}
					// EmDash-eigene Mails (Anmeldelink, Einladung …) im Layout der Website; bei Problemen unverändert
					const message = await systemMessage(original, source, ctx);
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
			// Seite „E-Mails“ (Redakteur:innen und Admins)
			"mails/list": { permission: PERMISSION_EDITOR, handler: editorRoute((ctx) => mailsList(ctx)) },
			"mails/get": { permission: PERMISSION_EDITOR, methods: ["POST"], handler: editorRoute((ctx, i) => mailGet(ctx, i.id, i.anrede)) },
			"mails/save": { permission: PERMISSION_EDITOR, methods: ["POST"], handler: editorRoute(mailSave) },
			"mails/reset": { permission: PERMISSION_EDITOR, methods: ["POST"], handler: editorRoute(mailReset) },
			"mails/version": { permission: PERMISSION_EDITOR, methods: ["POST"], handler: editorRoute(mailVersion) },
			"mails/restore": { permission: PERMISSION_EDITOR, methods: ["POST"], handler: editorRoute(mailRestore) },
			"mails/preview": { permission: PERMISSION_EDITOR, methods: ["POST"], handler: editorRoute(mailPreview) },
			"mails/test": { permission: PERMISSION_EDITOR, methods: ["POST"], handler: editorRoute(mailTest) },
			// Produktfeld „E-Mails“ (Widget im Produkt-Editor)
			"mails/product-info": { permission: PERMISSION_EDITOR, methods: ["POST"], handler: editorRoute(productInfo) },
			"mails/product-preview": { permission: PERMISSION_EDITOR, methods: ["POST"], handler: editorRoute(productPreview) },
			"mails/product-test": { permission: PERMISSION_EDITOR, methods: ["POST"], handler: editorRoute(productTest) },
			// Produktmails und Warteschlange (ab 0.3.0)
			"mails/queue": { permission: PERMISSION_EDITOR, methods: ["POST"], handler: editorOnly(async (ctx, i) => (await ensureCron(ctx), queueList(ctx, i))) },
			"mails/queue-cancel": { permission: PERMISSION_EDITOR, methods: ["POST"], handler: editorOnly(queueCancel) },
			"mails/queue-retry": { permission: PERMISSION_EDITOR, methods: ["POST"], handler: editorOnly(queueRetry) },
			"mails/productmail-states": { permission: PERMISSION_EDITOR, methods: ["POST"], handler: editorOnly(async (ctx, i) => (await ensureCron(ctx), productMailStates(ctx, i))) },
			"mails/productmail-preview": { permission: PERMISSION_EDITOR, methods: ["POST"], handler: editorOnly(productMailPreview) },
			"mails/productmail-test": { permission: PERMISSION_EDITOR, methods: ["POST"], handler: editorOnly(productMailTest) },
			"admin/productmail-approve": { permission: PERMISSION_ADMIN, methods: ["POST"], handler: (ctx) => productMailApprove(ctx, (ctx.input ?? {}) as Record<string, unknown>) },
			"admin/productmail-revoke": { permission: PERMISSION_ADMIN, methods: ["POST"], handler: (ctx) => productMailRevoke(ctx, (ctx.input ?? {}) as Record<string, unknown>) },
			"admin/optout": { permission: PERMISSION_ADMIN, methods: ["POST"], handler: (ctx) => optoutState(ctx) },
			"admin/optout-change": { permission: PERMISSION_ADMIN, methods: ["POST"], handler: (ctx) => optoutChange(ctx, (ctx.input ?? {}) as Record<string, unknown>) },
			// Einzige öffentliche Route: Abmeldung von Werbung (signierter Link, Rate-Limit, Klartext ohne Daten)
			[UNSUBSCRIBE_ROUTE]: { public: true, methods: ["GET", "POST"], request: { body: "text", maxBytes: 512 }, response: "raw", handler: unsubscribeHandler(unsubscribePage) },
			"mcp/scheduled": { permission: PERMISSION_EDITOR, methods: ["POST"], handler: editorOnly(async (ctx, i) => mcpScheduled(await queueList(ctx, i))) },
			"mcp/productmail-preview": { permission: PERMISSION_EDITOR, methods: ["POST"], handler: editorOnly(async (ctx, i) => mcpWithoutHtml(await productMailPreview(ctx, i))) },
			// Nur für MCP: Vorschauen ohne HTML, Prüfung des Produktfelds
			"mcp/preview": { permission: PERMISSION_EDITOR, methods: ["POST"], handler: editorRoute((ctx, i) => mcpPreview(ctx, i as Record<string, unknown>)) },
			"mcp/product-preview": { permission: PERMISSION_EDITOR, methods: ["POST"], handler: editorRoute((ctx, i) => mcpProductPreview(ctx, i as Record<string, unknown>)) },
			"mcp/product-check": { permission: PERMISSION_EDITOR, methods: ["POST"], handler: editorRoute((ctx, i) => mcpProductCheck(ctx, i as Record<string, unknown>)) },
			"admin/templates": {
				permission: PERMISSION,
				handler: async (ctx) => (isAdmin(ctx) ? templatesState(ctx) : ADMIN_ONLY),
			},
			"admin/template-settings": {
				permission: PERMISSION,
				methods: ["POST"],
				handler: async (ctx) => {
					if (!isAdmin(ctx)) return ADMIN_ONLY;
					const input = (ctx.input ?? {}) as { settings?: Partial<TemplateSettings>; revision?: unknown };
					const { settings: previous, revision } = await loadTemplateSettings(ctx);
					if ((input.revision ?? null) !== revision) return { ok: false, error: "CONFLICT", message: "Jemand hat die Einstellungen inzwischen geändert. Bitte die Seite neu laden." };
					const s = input.settings ?? {};
					const next = asTemplateSettings({ ...previous, anrede: s.anrede ?? previous.anrede, logo: s.logo ?? previous.logo, background: s.background ?? previous.background, systemMails: typeof s.systemMails === "boolean" ? s.systemMails : previous.systemMails, updatedAt: new Date().toISOString(), updatedBy: by(ctx) });
					const write = await ctx.kv.compareAndSet(KV_TEMPLATE_SETTINGS, revision, next);
					if (!write.applied) return { ok: false, error: "CONFLICT", message: "Jemand hat die Einstellungen inzwischen geändert. Bitte die Seite neu laden." };
					const changed = [
						previous.anrede !== next.anrede ? `Anrede ${next.anrede === "sie" ? "Sie" : "Du"}` : "",
						previous.logo !== next.logo ? `Logo ${next.logo === "center" ? "mittig" : "links"}` : "",
						previous.background !== next.background ? `Hintergrund ${next.background === "tinted" ? "getönt" : "hell"}` : "",
						previous.systemMails !== next.systemMails ? `EmDash-Mails ${next.systemMails ? "im Layout" : "unverändert"}` : "",
					].filter(Boolean);
					if (changed.length) await audit(logStore(ctx), { action: "layout_saved", by: by(ctx), message: `Mail-Layout geändert: ${changed.join(", ")}` });
					return templatesState(ctx);
				},
			},
			"admin/template-preview": {
				permission: PERMISSION,
				methods: ["POST"],
				handler: async (ctx) => {
					if (!isAdmin(ctx)) return ADMIN_ONLY;
					const input = (ctx.input ?? {}) as { id?: unknown; anrede?: unknown; settings?: Partial<TemplateSettings> };
					const id = typeof input.id === "string" ? input.id : SAMPLE_ID;
					const { settings } = await loadTemplateSettings(ctx);
					// Ungespeicherte Schalter aus dem Formular in der Vorschau zeigen
					const preview = asTemplateSettings({ ...settings, ...(input.settings ?? {}) });
					try {
						const r = await previewTemplate(id, { settings: preview, anrede: anredeOf(input.anrede) ?? preview.anrede, origin: ctx.site?.url || null, log: ctx.log });
						return { ok: true, subject: r.subject, preheader: r.preheader, html: r.html, text: r.text, bytes: new TextEncoder().encode(r.html).length, layoutVersion: r.layoutVersion, manifestVersion: r.manifestVersion, anrede: r.anrede };
					} catch (error) {
						const e = classifySmtpError(error);
						return { ok: false, error: "PREVIEW_FAILED", message: e.detail ? `${e.message} (${e.detail})` : e.message };
					}
				},
			},
			"admin/template-test": {
				permission: PERMISSION,
				methods: ["POST"],
				handler: async (ctx) => {
					if (!isAdmin(ctx)) return ADMIN_ONLY;
					const input = (ctx.input ?? {}) as { id?: unknown; to?: unknown; anrede?: unknown };
					const id = typeof input.id === "string" ? input.id : SAMPLE_ID;
					const to = typeof input.to === "string" ? input.to.trim().toLowerCase() : "";
					if (!isEmail(to)) return { ok: false, error: "INVALID", message: "Bitte eine gültige Empfängeradresse eintragen." };
					const now = new Date();
					const slot = takeSlot(await ctx.kv.get<unknown>(TEST_RATE_KEY), now);
					if (!slot) return { ok: false, error: "RATE_LIMIT", message: `Höchstens ${TEST_LIMIT_PER_HOUR} Testmails pro Stunde. Bitte später noch einmal.` };
					await ctx.kv.set(TEST_RATE_KEY, slot);
					const { stored } = await loadStored(ctx);
					const resolved = await resolveConfig(stored, env);
					if (!resolved.config) return { ok: false, error: "SEND_FAILED", kind: "config", message: resolved.problem ? "Das Passwort im Admin lässt sich nicht lesen. Bitte neu eintragen." : KIND_MESSAGES.config };
					const { settings } = await loadTemplateSettings(ctx);
					const anrede = anredeOf(input.anrede) ?? settings.anrede;
					const t0 = Date.now();
					const session = createSession(resolved.config, { log: ctx.log });
					try {
						const r = await previewTemplate(id, { settings, anrede, origin: ctx.site?.url || null, log: ctx.log });
						await session.send({ to, subject: `[Test] ${r.subject}`, text: r.text, html: r.html });
						const totalMs = Date.now() - t0;
						await audit(logStore(ctx), { action: "test_ok", by: by(ctx), message: `Testmail ${id} (${anrede === "sie" ? "Sie" : "Du"}, ${r.layoutVersion}) gesendet`, source: resolved.source, ms: totalMs });
						return { ok: true, totalMs, layoutVersion: r.layoutVersion };
					} catch (error) {
						const e = classifySmtpError(error);
						await audit(logStore(ctx), { action: "test_failed", by: by(ctx), message: `Testmail ${id} fehlgeschlagen: ${e.message}`, source: resolved.source, kind: e.kind, ms: Date.now() - t0 });
						return { ok: false, error: "SEND_FAILED", kind: e.kind, message: e.message, detail: e.detail };
					} finally {
						await session.close();
					}
				},
			},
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

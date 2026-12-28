/**
 * Routen der Seite „E-Mails“ (0.2.1): Liste, Editor, Vorschau, Testmail, Versionen, Zurücksetzen.
 *
 * Rechte: Redakteur:innen (Rolle ≥ 40) bearbeiten Texte und schicken Testmails an die eigene Adresse.
 * Layout-Schalter bleiben Admins vorbehalten (Routen admin/template-*). Alles wird serverseitig geprüft,
 * mit denselben Funktionen wie beim Versand.
 */
import { herkunftOf, mailArtOf } from "./templates/arten";
import { subgroupOf } from "./templates/mail-groups";
import type { PluginContext, RouteContext } from "emdash";
import { audit } from "./engine/audit";
import { classifySmtpError } from "./engine/errors";
import { createSession } from "./engine/transport";
import { activeConfig, AUTH_MAIL_MESSAGE, by, EDITOR_ONLY, isAdmin, isEditor, logStore, RATE_LIMITED, routeError, takeTestSlot } from "./context";
import { isTokenCall, serverDetail } from "./ki";
import { previewTemplate } from "./templates/api";
import { asProductEmails, PRODUCT_VARIABLES, validateProductEmails, withProductVars } from "./templates/product";
import { loadBrand, type MailBrand } from "./templates/brand";
import {
	addVersion,
	asOverrides,
	cloneContent,
	customContent,
	describeChanges,
	kvMailKey,
	listVersions,
	standardContent,
	versionId,
	versionMeta,
	type MailOverride,
	type MailOverrides,
	type VersionAction,
	type VersionEntry,
	type VersionStore,
} from "./templates/custom";
import { asTemplateSettings, getManifest, KV_TEMPLATE_SETTINGS, listManifests, rejectedManifests } from "./templates/registry";
import { newDirectionMarks, newIbans } from "./templates/iban-mail";
import { LAYOUT_VERSION } from "./templates/render";
import { SAMPLE_ID } from "./templates/sample";
import { SYSTEM_PLUGIN } from "./templates/system";
import { EDITOR_BLOCK_TYPES, type Anrede, type MailContent, type MailManifest, type MailVariable } from "./templates/types";
import { bausteinAufbau } from "./templates/aufbau";
import { completeMedia, validateContent, type Issue } from "./templates/validate";

export function versionStore(ctx: PluginContext): VersionStore {
	return (ctx.storage as unknown as { versions: VersionStore }).versions;
}

function anredeOf(value: unknown, manifest?: MailManifest | null): Anrede {
	const a: Anrede = value === "sie" ? "sie" : "du";
	return a === "sie" && manifest && !manifest.standard.sie ? "du" : a;
}

export async function brandFor(ctx: RouteContext): Promise<MailBrand> {
	return loadBrand({ origin: ctx.site?.url || null, log: ctx.log });
}

async function loadOverrides(ctx: PluginContext, id: string): Promise<{ overrides: MailOverrides; revision: string | null }> {
	const v = await ctx.kv.getVersioned<unknown>(kvMailKey(id));
	return { overrides: asOverrides(v?.value), revision: v?.revision ?? null };
}

/** EmDash-eigene Mails (emdash.*): eigene Fassungen nur durch Admins, im Formular wie über MCP (ab 0.5.6) */
export function isAuthMail(manifest: Pick<MailManifest, "id" | "plugin">): boolean {
	return manifest.plugin === SYSTEM_PLUGIN || manifest.id.startsWith(`${SYSTEM_PLUGIN}.`);
}

function canEditMail(ctx: RouteContext, manifest: MailManifest): boolean {
	return !isAuthMail(manifest) || isAdmin(ctx);
}

/** Wirft 403, wenn die Rolle die Mail nicht ändern darf */
function assertCanEdit(ctx: RouteContext, manifest: MailManifest) {
	if (!canEditMail(ctx, manifest)) throw routeError("FORBIDDEN", AUTH_MAIL_MESSAGE, 403);
}

const CONFLICT = { ok: false, error: "CONFLICT", message: "Jemand hat diese Mail inzwischen geändert. Bitte neu laden; deine Änderungen bleiben bis dahin im Editor." } as const;
const UNKNOWN = { ok: false, error: "NOT_FOUND", message: "Diese Mail ist nicht registriert." } as const;

function statusOf(manifest: MailManifest, o: MailOverride | undefined, undtKeys: string[] | null) {
	const custom = Boolean(o?.content);
	const problem = o?.content ? validateContent(o.content, manifest, { undtKeys })[0] ?? null : null;
	return {
		custom,
		version: o?.version ?? null,
		updatedAt: o?.updatedAt ?? null,
		updatedBy: o?.updatedBy ?? null,
		/** Die eigene Fassung hat eine KI gespeichert (ab 0.6.1) */
		ki: custom && o!.ki === true,
		/** Vorlage wurde nach der Anpassung aktualisiert */
		outdated: custom && o!.manifestVersion !== manifest.version,
		/** Anpassung passt nicht mehr: beim Versand gilt der Standardtext */
		problem: problem ? `${problem.at}: ${problem.message}` : null,
	};
}

/** Liste „E-Mails“ */
export async function mailsList(ctx: RouteContext) {
	const brand = await brandFor(ctx);
	const settings = asTemplateSettings(await ctx.kv.get<unknown>(KV_TEMPLATE_SETTINGS));
	const mails = [];
	for (const m of listManifests()) {
		if (m.id === SAMPLE_ID) continue;
		const { overrides } = await loadOverrides(ctx, m.id);
		mails.push({
			id: m.id,
			plugin: m.plugin,
			art: mailArtOf(m.id, m.art),
			herkunft: herkunftOf(m.plugin),
			untergruppe: subgroupOf(m.id, m.gruppe),
			titel: m.titel,
			beschreibung: m.beschreibung,
			empfaenger: m.empfaenger,
			version: m.version,
			formen: m.standard.sie ? (["du", "sie"] as Anrede[]) : (["du"] as Anrede[]),
			status: { du: statusOf(m, overrides.du, brand.undtKeys), sie: m.standard.sie ? statusOf(m, overrides.sie, brand.undtKeys) : null },
		});
	}
	return { ok: true as const, isAdmin: isAdmin(ctx), layoutVersion: LAYOUT_VERSION, anrede: settings.anrede, mails, rejected: isAdmin(ctx) ? rejectedManifests() : [] };
}

export type MailsList = Awaited<ReturnType<typeof mailsList>>;

export function catalogEntry(v: MailVariable): { name: string; beschreibung: string; beispiel: unknown; optional: boolean; kind: "text" | "bool" | "textlist" | "items"; secret?: true; felder?: { name: string; beschreibung: string; beispiel: unknown }[] } {
	const kind = v.felder ? "items" : Array.isArray(v.beispiel) ? "textlist" : typeof v.beispiel === "boolean" ? "bool" : "text";
	return { name: v.name, beschreibung: v.beschreibung, beispiel: v.beispiel ?? null, optional: Boolean(v.optional), kind, ...(v.secret === true ? { secret: true as const } : {}), felder: v.felder?.map((f) => ({ name: f.name, beschreibung: f.beschreibung, beispiel: f.beispiel ?? null })) };
}

/** Eine Mail im Editor */
export async function mailGet(ctx: RouteContext, idValue: unknown, anredeValue: unknown) {
	const manifest = typeof idValue === "string" ? getManifest(idValue) : null;
	if (!manifest || manifest.id === SAMPLE_ID) return UNKNOWN;
	const anrede = anredeOf(anredeValue, manifest);
	const [brand, { overrides, revision }, versions] = await Promise.all([brandFor(ctx), loadOverrides(ctx, manifest.id), listVersions(versionStore(ctx), manifest.id, anrede)]);
	const custom = customContent(overrides, anrede);
	const standard = standardContent(manifest, anrede);
	const other: Anrede = anrede === "du" ? "sie" : "du";
	return {
		ok: true as const,
		isAdmin: isAdmin(ctx),
		/** false = nur lesen (EmDash-Mails für Redakteur:innen) */
		canEdit: canEditMail(ctx, manifest),
		mail: { id: manifest.id, plugin: manifest.plugin, art: mailArtOf(manifest.id, manifest.art), herkunft: herkunftOf(manifest.plugin), titel: manifest.titel, beschreibung: manifest.beschreibung, empfaenger: manifest.empfaenger, anhaenge: [...(manifest.anhaenge ?? [])], version: manifest.version, formen: manifest.standard.sie ? ["du", "sie"] : ["du"] },
		anrede,
		variablen: [
			{ name: "seite.name", beschreibung: "Name der Website", beispiel: brand.siteName, optional: false, kind: "text" as const },
			{ name: "seite.url", beschreibung: "Adresse der Website", beispiel: brand.origin ?? "", optional: false, kind: "text" as const },
			...manifest.variablen.map(catalogEntry),
		],
		undt: (brand.undtKeys ?? []).map((k) => ({ name: `undt.${k}`, beispiel: brand.undt(k) })).filter((u) => u.beispiel !== ""),
		bausteine: manifest.bausteine.map((b) => ({ name: b.name, titel: b.titel, beschreibung: b.beschreibung })),
		editorTypes: [...EDITOR_BLOCK_TYPES],
		/** Felder und Beispiel je Baustein, für KI-Programme (ab 0.6.0) */
		aufbau: bausteinAufbau(),
		content: custom?.content ?? standard,
		standard,
		custom: custom ? { version: custom.version, updatedAt: custom.updatedAt, updatedBy: custom.updatedBy, ki: custom.ki === true, manifestVersion: custom.manifestVersion } : null,
		status: statusOf(manifest, overrides[anrede], brand.undtKeys),
		otherCustom: manifest.standard.sie ? Boolean(customContent(overrides, other)) : false,
		revision,
		versions: versions.map(versionMeta),
	};
}

export type MailEditorState = Exclude<Awaited<ReturnType<typeof mailGet>>, typeof UNKNOWN>;

interface WriteInput {
	id?: unknown;
	anrede?: unknown;
	content?: unknown;
	revision?: unknown;
	version?: unknown;
}

/** Eine KI darf keine neue Bankverbindung (ab 0.6.1) und keine Zeichen für die Schreibrichtung (ab 0.6.5) in eine Mail schreiben. Im Admin gilt das nicht. */
function kiProblem(ctx: RouteContext, before: MailContent, after: MailContent) {
	const issues = isTokenCall(ctx) ? [...newDirectionMarks(before, after), ...newIbans(before, after)] : [];
	return issues.length ? ({ ok: false, error: "INVALID", message: issues[0]!.message, issues } as const) : null;
}

/** Neue Fassung schreiben (Speichern, Zurücksetzen, Wiederherstellen), mit Version und Protokoll */
async function writeVersion(ctx: RouteContext, manifest: MailManifest, anrede: Anrede, revisionInput: unknown, next: MailContent | null, action: VersionAction, from?: number) {
	const { overrides, revision } = await loadOverrides(ctx, manifest.id);
	if ((revisionInput ?? null) !== revision) return CONFLICT;
	const previous = overrides[anrede];
	const before = previous?.content ?? standardContent(manifest, anrede);
	const after = next ?? standardContent(manifest, anrede);
	const problem = next && kiProblem(ctx, before, next);
	if (problem) return problem;
	const ki = isTokenCall(ctx) ? { ki: true as const } : {};
	const changes = action === "reset" ? ["auf Standard zurückgesetzt"] : action === "restored" ? [`Version ${from} wiederhergestellt`, ...describeChanges(before, after)] : describeChanges(before, after);
	if (action === "saved" && !changes.length && previous?.content) return { ok: false, error: "UNCHANGED", message: "Keine Änderung zum Speichern." } as const;
	const version = (previous?.version ?? 0) + 1;
	const at = new Date().toISOString();
	const override: MailOverride = { version, content: next, manifestVersion: manifest.version, updatedAt: at, updatedBy: by(ctx), ...ki };
	const write = await ctx.kv.compareAndSet(kvMailKey(manifest.id), revision, { ...overrides, [anrede]: override });
	if (!write.applied) return CONFLICT;
	const entry: VersionEntry = { templateId: manifest.id, anrede, key: `${manifest.id}:${anrede}`, version, action, content: next, manifestVersion: manifest.version, at, by: by(ctx), changes, ...(from ? { from } : {}), ...ki };
	await addVersion(versionStore(ctx), entry);
	const label = `${manifest.titel} (${anrede === "sie" ? "Sie" : "Du"})`;
	const message = action === "reset" ? `Mail „${label}“ auf Standard zurückgesetzt` : action === "restored" ? `Mail „${label}“: Version ${from} wiederhergestellt` : `Mail „${label}“ geändert: ${changes.join(", ")}`;
	await audit(logStore(ctx), { action: action === "saved" ? "mail_saved" : action === "reset" ? "mail_reset" : "mail_restored", by: by(ctx), message: ki.ki ? `KI: ${message}` : message });
	return mailGet(ctx, manifest.id, anrede);
}

/** Eingegebenen Inhalt prüfen, danach Bilder aus der Medienbibliothek ergänzen */
function checkInput(value: unknown, manifest: MailManifest, brand: MailBrand): { content: MailContent; issues: Issue[] } {
	const issues = validateContent(value, manifest, { undtKeys: brand.undtKeys });
	return issues.length ? { content: value as MailContent, issues } : completeMedia(value as MailContent, brand.origin);
}

export async function mailSave(ctx: RouteContext, input: WriteInput) {
	const manifest = typeof input.id === "string" ? getManifest(input.id) : null;
	if (!manifest || manifest.id === SAMPLE_ID) return UNKNOWN;
	assertCanEdit(ctx, manifest);
	const anrede = anredeOf(input.anrede, manifest);
	const brand = await brandFor(ctx);
	const { content, issues } = checkInput(input.content, manifest, brand);
	if (issues.length) return { ok: false, error: "INVALID", message: "Die Mail enthält Fehler. Bitte die markierten Stellen prüfen.", issues } as const;
	return writeVersion(ctx, manifest, anrede, input.revision, content, "saved");
}

export async function mailReset(ctx: RouteContext, input: WriteInput) {
	const manifest = typeof input.id === "string" ? getManifest(input.id) : null;
	if (!manifest || manifest.id === SAMPLE_ID) return UNKNOWN;
	assertCanEdit(ctx, manifest);
	const anrede = anredeOf(input.anrede, manifest);
	const { overrides } = await loadOverrides(ctx, manifest.id);
	if (!overrides[anrede]?.content) return { ok: false, error: "UNCHANGED", message: "Diese Mail nutzt schon den Standardtext." } as const;
	return writeVersion(ctx, manifest, anrede, input.revision, null, "reset");
}

export async function mailVersion(ctx: RouteContext, input: WriteInput) {
	const manifest = typeof input.id === "string" ? getManifest(input.id) : null;
	if (!manifest) return UNKNOWN;
	const anrede = anredeOf(input.anrede, manifest);
	const n = Number(input.version);
	const entry = Number.isInteger(n) ? await versionStore(ctx).get(versionId(manifest.id, anrede, n)) : null;
	if (!entry) return { ok: false, error: "NOT_FOUND", message: "Diese Version gibt es nicht (mehr)." } as const;
	return { ok: true as const, ...versionMeta(entry), content: entry.content ?? standardContent(manifest, anrede) };
}

export async function mailRestore(ctx: RouteContext, input: WriteInput) {
	const manifest = typeof input.id === "string" ? getManifest(input.id) : null;
	if (!manifest || manifest.id === SAMPLE_ID) return UNKNOWN;
	assertCanEdit(ctx, manifest);
	const anrede = anredeOf(input.anrede, manifest);
	const n = Number(input.version);
	const entry = Number.isInteger(n) ? await versionStore(ctx).get(versionId(manifest.id, anrede, n)) : null;
	if (!entry) return { ok: false, error: "NOT_FOUND", message: "Diese Version gibt es nicht (mehr)." } as const;
	if (entry.content) {
		const brand = await brandFor(ctx);
		const issues = validateContent(entry.content, manifest, { undtKeys: brand.undtKeys });
		if (issues.length) return { ok: false, error: "INVALID", message: "Diese Version passt nicht mehr zur aktuellen Vorlage (z. B. neuer Pflichtbaustein). Bitte im Editor öffnen und anpassen.", issues } as const;
	}
	return writeVersion(ctx, manifest, anrede, input.revision, entry.content ? cloneContent(entry.content) : null, entry.content ? "restored" : "reset", n);
}

/** Vorschau eines Entwurfs (oder der gespeicherten Fassung) mit Beispieldaten */
export async function mailPreview(ctx: RouteContext, input: WriteInput) {
	const manifest = typeof input.id === "string" ? getManifest(input.id) : null;
	if (!manifest) return UNKNOWN;
	const anrede = anredeOf(input.anrede, manifest);
	const [brand, { overrides }] = await Promise.all([brandFor(ctx), loadOverrides(ctx, manifest.id)]);
	let draft: MailContent | undefined;
	if (input.content !== undefined) {
		const { content, issues } = checkInput(input.content, manifest, brand);
		draft = content;
		if (issues.length) return { ok: false, error: "INVALID", message: "Die Vorschau zeigt die Mail, sobald die markierten Stellen stimmen.", issues } as const;
		const problem = kiProblem(ctx, overrides[anrede]?.content ?? standardContent(manifest, anrede), content);
		if (problem) return problem;
	}
	try {
		const settings = asTemplateSettings(await ctx.kv.get<unknown>(KV_TEMPLATE_SETTINGS));
		const r = await previewTemplate(manifest.id, { manifest, brand, settings, anrede, overrides, draft, log: ctx.log });
		return { ok: true as const, subject: r.subject, preheader: r.preheader, html: r.html, text: r.text, bytes: new TextEncoder().encode(r.html).length, templateVersion: r.templateVersion, layoutVersion: r.layoutVersion, anrede: r.anrede };
	} catch (error) {
		const e = classifySmtpError(error);
		return { ok: false, error: "PREVIEW_FAILED", message: e.detail ? `${e.message} (${e.detail})` : e.message } as const;
	}
}

/** Testmail an die eigene Adresse (Redakteur:innen dürfen keine fremden Adressen anschreiben) */
export async function mailTest(ctx: RouteContext, input: WriteInput) {
	const manifest = typeof input.id === "string" ? getManifest(input.id) : null;
	if (!manifest) return UNKNOWN;
	const to = ctx.user?.email ?? "";
	if (!to) return { ok: false, error: "INVALID", message: "Dein Konto hat keine E-Mail-Adresse." } as const;
	const preview = await mailPreview(ctx, input);
	if (!preview.ok) return preview;
	if (!(await takeTestSlot(ctx))) return RATE_LIMITED;
	const active = await activeConfig(ctx);
	if (!active.config) return { ok: false, error: "SEND_FAILED", kind: "config", message: active.message } as const;
	const t0 = Date.now();
	const session = createSession(active.config, { log: ctx.log });
	const label = `${manifest.id} (${preview.anrede === "sie" ? "Sie" : "Du"}, ${preview.templateVersion === "entwurf" ? "Entwurf" : `Version ${preview.templateVersion}`}, ${preview.layoutVersion})`;
	try {
		await session.send({ to, subject: `[Test] ${preview.subject}`, text: preview.text, html: preview.html });
		const totalMs = Date.now() - t0;
		await audit(logStore(ctx), { action: "test_ok", by: by(ctx), message: `Testmail ${label} an die eigene Adresse gesendet`, source: active.source, ms: totalMs });
		return { ok: true as const, totalMs, to };
	} catch (error) {
		const e = classifySmtpError(error);
		await audit(logStore(ctx), { action: "test_failed", by: by(ctx), message: `Testmail ${label} fehlgeschlagen: ${e.message}`, source: active.source, kind: e.kind, ms: Date.now() - t0 });
		return { ok: false, error: "SEND_FAILED", kind: e.kind, message: e.message, ...serverDetail(ctx, e) } as const;
	} finally {
		await session.close();
	}
}

// ------------------------------------------------------------------ Produktfeld „E-Mails“ (0.2.2)

interface ProductInput extends WriteInput {
	template?: unknown;
	emails?: unknown;
	titel?: unknown;
	/** true = Vorschau einer Bestellung mit weiteren Produkten (eigene Bestellbestätigung gilt dann nicht) */
	mitWeiteren?: unknown;
}

function productManifest(input: ProductInput) {
	const id = typeof input.template === "string" ? input.template : asProductEmails(input.emails)?.template;
	return id ? getManifest(id) : null;
}

/** Daten für das Feld-Widget: Platzhalter (mit produkt.*), Pflichtbausteine, Standardtexte */
export async function productInfo(ctx: RouteContext, input: ProductInput) {
	const manifest = productManifest(input);
	if (!manifest) return { ok: false, error: "NOT_FOUND", message: "Die Bestellbestätigung ist nicht registriert (Option „template“ am Feld prüfen)." } as const;
	const brand = await brandFor(ctx);
	const m = withProductVars(manifest);
	return {
		ok: true as const,
		mail: { id: manifest.id, titel: manifest.titel, version: manifest.version, formen: manifest.standard.sie ? (["du", "sie"] as Anrede[]) : (["du"] as Anrede[]) },
		variablen: [
			{ name: "seite.name", beschreibung: "Name der Website", beispiel: brand.siteName, optional: false, kind: "text" as const },
			{ name: "seite.url", beschreibung: "Adresse der Website", beispiel: brand.origin ?? "", optional: false, kind: "text" as const },
			...m.variablen.map(catalogEntry),
		],
		undt: (brand.undtKeys ?? []).map((k) => ({ name: `undt.${k}`, beispiel: brand.undt(k) })).filter((u) => u.beispiel !== ""),
		bausteine: manifest.bausteine.map((b) => ({ name: b.name, titel: b.titel, beschreibung: b.beschreibung })),
		editorTypes: [...EDITOR_BLOCK_TYPES],
		/** Felder und Beispiel je Baustein, für KI-Programme (ab 0.6.0) */
		aufbau: bausteinAufbau(),
		standard: { du: manifest.standard.du, sie: manifest.standard.sie ?? null },
	};
}

export type ProductInfo = Exclude<Awaited<ReturnType<typeof productInfo>>, { ok: false }>;

export async function productPreview(ctx: RouteContext, input: ProductInput) {
	const manifest = productManifest(input);
	if (!manifest) return { ok: false, error: "NOT_FOUND", message: "Die Bestellbestätigung ist nicht registriert." } as const;
	const brand = await brandFor(ctx);
	const issues = validateProductEmails(input.emails, manifest, { undtKeys: brand.undtKeys });
	if (issues.length) return { ok: false, error: "INVALID", message: "Die markierten Stellen enthalten Fehler.", issues } as const;
	const anrede = anredeOf(input.anrede, manifest);
	const titel = typeof input.titel === "string" && input.titel.trim() ? input.titel.trim().slice(0, 200) : String(PRODUCT_VARIABLES[0]!.beispiel);
	const products = [{ emails: input.emails, produkt: { titel, url: String(PRODUCT_VARIABLES[1]!.beispiel) } }];
	if (input.mitWeiteren === true) products.push({ emails: null, produkt: { titel: "Weiteres Produkt", url: "" } });
	try {
		const settings = asTemplateSettings(await ctx.kv.get<unknown>(KV_TEMPLATE_SETTINGS));
		const r = await previewTemplate(manifest.id, { manifest, brand, settings, anrede, products, log: ctx.log });
		return { ok: true as const, subject: r.subject, preheader: r.preheader, html: r.html, text: r.text, bytes: new TextEncoder().encode(r.html).length, templateVersion: r.templateVersion, anrede: r.anrede };
	} catch (error) {
		const e = classifySmtpError(error);
		return { ok: false, error: "PREVIEW_FAILED", message: e.detail ? `${e.message} (${e.detail})` : e.message } as const;
	}
}

/** Testmail der Bestellbestätigung mit diesem Produkt an die eigene Adresse */
export async function productTest(ctx: RouteContext, input: ProductInput) {
	const to = ctx.user?.email ?? "";
	if (!to) return { ok: false, error: "INVALID", message: "Dein Konto hat keine E-Mail-Adresse." } as const;
	const preview = await productPreview(ctx, input);
	if (!preview.ok) return preview;
	if (!(await takeTestSlot(ctx))) return RATE_LIMITED;
	const active = await activeConfig(ctx);
	if (!active.config) return { ok: false, error: "SEND_FAILED", kind: "config", message: active.message } as const;
	const t0 = Date.now();
	const session = createSession(active.config, { log: ctx.log });
	const label = `${productManifest(input)!.id} mit Produkt-Texten (${preview.anrede === "sie" ? "Sie" : "Du"})`;
	try {
		await session.send({ to, subject: `[Test] ${preview.subject}`, text: preview.text, html: preview.html });
		await audit(logStore(ctx), { action: "test_ok", by: by(ctx), message: `Testmail ${label} an die eigene Adresse gesendet`, source: active.source, ms: Date.now() - t0 });
		return { ok: true as const, totalMs: Date.now() - t0, to };
	} catch (error) {
		const e = classifySmtpError(error);
		await audit(logStore(ctx), { action: "test_failed", by: by(ctx), message: `Testmail ${label} fehlgeschlagen: ${e.message}`, source: active.source, kind: e.kind, ms: Date.now() - t0 });
		return { ok: false, error: "SEND_FAILED", kind: e.kind, message: e.message, ...serverDetail(ctx, e) } as const;
	} finally {
		await session.close();
	}
}

/** Route-Hülle: Rolle prüfen, Fehler verständlich zurückgeben */
export function editorRoute<T>(fn: (ctx: RouteContext, input: ProductInput) => Promise<T>) {
	return async (ctx: RouteContext) => {
		if (!isEditor(ctx)) return EDITOR_ONLY;
		return fn(ctx, (ctx.input ?? {}) as ProductInput);
	};
}

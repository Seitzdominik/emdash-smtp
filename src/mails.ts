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
import { eigenesBild, neuesFremde, type Fremd } from "./templates/fremd";
import { newDirectionMarks } from "./templates/iban-mail";
import { escapeHtml, LAYOUT_VERSION } from "./templates/render";
import { SAMPLE_ID } from "./templates/sample";
import { SYSTEM_PLUGIN } from "./templates/system";
import { EDITOR_BLOCK_TYPES, type Anrede, type MailContent, type MailManifest, type MailVariable } from "./templates/types";
import { bausteinAufbau } from "./templates/aufbau";
import { completeMedia, validateContent, type Issue } from "./templates/validate";
import { alleVorschlaege, offenerVorschlag, vorschlagLoeschen, vorschlagSpeichern, zaehlen } from "./vorschlag";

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

/** Inhalt, der gerade rausgeht: die eigene Fassung, wenn sie zur Vorlage passt, sonst der Standardtext (wie beim Versand) */
function geltend(manifest: MailManifest, o: MailOverride | undefined, anrede: Anrede, undtKeys: string[] | null): MailContent {
	return o?.content && !validateContent(o.content, manifest, { undtKeys }).length ? o.content : standardContent(manifest, anrede);
}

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
	const vorschlaege = await alleVorschlaege(ctx);
	const mails = [];
	for (const m of listManifests()) {
		if (m.id === SAMPLE_ID) continue;
		const { overrides } = await loadOverrides(ctx, m.id);
		/** `vorschlag`: Eine KI-Fassung wartet auf einen Menschen (ab 0.7.0) */
		const status = (a: Anrede) => ({ ...statusOf(m, overrides[a], brand.undtKeys), vorschlag: vorschlaege.offen(m.id, a, overrides[a]?.content ?? standardContent(m, a)) !== null });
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
			status: { du: status("du"), sie: m.standard.sie ? status("sie") : null },
		});
	}
	return { ok: true as const, isAdmin: isAdmin(ctx), layoutVersion: LAYOUT_VERSION, anrede: settings.anrede, mails, rejected: isAdmin(ctx) ? rejectedManifests() : [] };
}

export type MailsList = Awaited<ReturnType<typeof mailsList>>;

/** Ein Vorschlag der KI, der auf einen Menschen wartet, für Dashboard und Navigation. Ohne die Ziele selbst. */
export interface WartenderVorschlag {
	id: string;
	titel: string;
	anrede: Anrede;
	/** „1 fremder Link“; leer, wenn alles Fremde inzwischen auch in der geltenden Mail steht */
	grund: string;
}

/**
 * Alle wartenden Vorschläge, die diese Person entscheiden darf (ab 0.8.4). Eine Abfrage, wenn nichts wartet. Sonst eine
 * weitere für alle eigenen Fassungen zusammen, nicht eine je Mail.
 */
export async function wartendeVorschlaege(ctx: RouteContext): Promise<WartenderVorschlag[]> {
	const vorschlaege = await alleVorschlaege(ctx);
	if (!vorschlaege.anzahl) return [];
	const [brand, eigene] = await Promise.all([brandFor(ctx), ctx.kv.list(kvMailKey(""))]);
	const fassungen = new Map(eigene.map(({ key, value }) => [key, asOverrides(value)]));
	const out: WartenderVorschlag[] = [];
	for (const m of listManifests()) {
		if (m.id === SAMPLE_ID || !canEditMail(ctx, m)) continue;
		for (const anrede of m.standard.sie ? (["du", "sie"] as const) : (["du"] as const)) {
			const o = fassungen.get(kvMailKey(m.id))?.[anrede];
			const v = vorschlaege.offen(m.id, anrede, o?.content ?? standardContent(m, anrede));
			if (v) out.push({ id: m.id, titel: m.titel, anrede, grund: zaehlen(neuesFremde(geltend(m, o, anrede, brand.undtKeys), v.content, m, brand)) });
		}
	}
	return out;
}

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
	const offen = await offenerVorschlag(ctx, manifest.id, anrede, custom?.content ?? standard);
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
		custom: custom ? { version: custom.version, updatedAt: custom.updatedAt, updatedBy: custom.updatedBy, ki: custom.ki === true, uebernommenVon: custom.uebernommenVon ?? null, manifestVersion: custom.manifestVersion } : null,
		/** Fassung der KI, die auf einen Menschen wartet (ab 0.7.0). `neu` immer gegen die Fassung, die gerade gilt. */
		vorschlag: offen && {
			kennung: offen.vorschlag.kennung,
			at: offen.vorschlag.at,
			by: offen.vorschlag.by,
			from: offen.vorschlag.from ?? null,
			neu: neuesFremde(geltend(manifest, overrides[anrede], anrede, brand.undtKeys), offen.vorschlag.content, manifest, brand),
			/** Die Mail wurde nach dem Vorschlag geändert */
			veraltet: offen.vorschlag.basis !== (overrides[anrede]?.version ?? 0),
			content: offen.vorschlag.content,
		},
		status: statusOf(manifest, overrides[anrede], brand.undtKeys),
		/** In der anderen Anrede wartet ein Vorschlag der KI (ab 0.7.0) */
		otherVorschlag: manifest.standard.sie ? Boolean(await offenerVorschlag(ctx, manifest.id, other, customContent(overrides, other)?.content ?? standardContent(manifest, other))) : false,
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

/** Zeichen für die Schreibrichtung darf eine KI nicht in eine Mail schreiben (ab 0.6.5). Im Admin gilt das nicht. */
function kiProblem(before: MailContent, after: MailContent) {
	const issues = newDirectionMarks(before, after);
	return issues.length ? ({ ok: false, error: "INVALID", message: issues[0]!.message, issues } as const) : null;
}

const WARTET = "Neue fremde Links, Bilder, E-Mail-Adressen, Telefonnummern und Kontodaten übernimmt ein Mensch im Admin.";

const mailName = (manifest: MailManifest, anrede: Anrede) => `Mail „${manifest.titel} (${anrede === "sie" ? "Sie" : "Du"})“`;

/** Übernommener Vorschlag: Die Fassung stammt vom Konto des Tokens, übernommen hat sie der Mensch am Browser */
interface Uebernahme {
	von: string | null;
}

/** Neue Fassung schreiben (Speichern, Zurücksetzen, Wiederherstellen, Übernehmen), mit Version und Protokoll */
async function writeVersion(ctx: RouteContext, manifest: MailManifest, anrede: Anrede, revisionInput: unknown, next: MailContent | null, action: VersionAction, from?: number, uebernahme?: Uebernahme) {
	const { overrides, revision } = await loadOverrides(ctx, manifest.id);
	if ((revisionInput ?? null) !== revision) return CONFLICT;
	const previous = overrides[anrede];
	const before = previous?.content ?? standardContent(manifest, anrede);
	const after = next ?? standardContent(manifest, anrede);
	if (next && isTokenCall(ctx)) {
		const problem = kiProblem(before, next);
		if (problem) return problem;
		const brand = await brandFor(ctx);
		const neu = neuesFremde(geltend(manifest, previous, anrede, brand.undtKeys), next, manifest, brand);
		if (neu.length) {
			const gespeichert = await vorschlagSpeichern(ctx, manifest.id, anrede, { content: next, basis: previous?.version ?? 0, by: by(ctx), ...(from ? { from } : {}) });
			if (gespeichert) await audit(logStore(ctx), { action: "mail_proposed", by: by(ctx), message: `KI: Vorschlag für ${mailName(manifest, anrede)}: ${zaehlen(neu)}` });
			const state = await mailGet(ctx, manifest.id, anrede);
			return { ...(state as MailEditorState), gespeichertAls: "vorschlag" as const, gilt: false as const, message: `Nur als Vorschlag gespeichert, gilt noch nicht: ${zaehlen(neu)}. ${WARTET} Bis dahin geht die bisherige Mail raus.`, wartet: neu };
		}
	}
	const ki = isTokenCall(ctx) || uebernahme ? { ki: true as const } : {};
	const person = uebernahme ? { uebernommenVon: by(ctx) } : {};
	const autor = uebernahme ? uebernahme.von : by(ctx);
	const changes = action === "reset" ? ["auf Standard zurückgesetzt"] : action === "restored" ? [`Version ${from} wiederhergestellt`, ...describeChanges(before, after)] : describeChanges(before, after);
	if (action === "saved" && !changes.length && previous?.content) return { ok: false, error: "UNCHANGED", message: "Keine Änderung zum Speichern." } as const;
	const version = (previous?.version ?? 0) + 1;
	const at = new Date().toISOString();
	const override: MailOverride = { version, content: next, manifestVersion: manifest.version, updatedAt: at, updatedBy: autor, ...ki, ...person };
	const write = await ctx.kv.compareAndSet(kvMailKey(manifest.id), revision, { ...overrides, [anrede]: override });
	if (!write.applied) return CONFLICT;
	const entry: VersionEntry = { templateId: manifest.id, anrede, key: `${manifest.id}:${anrede}`, version, action, content: next, manifestVersion: manifest.version, at, by: autor, changes, ...(from ? { from } : {}), ...ki, ...person };
	await addVersion(versionStore(ctx), entry);
	const name = mailName(manifest, anrede);
	if (uebernahme) await audit(logStore(ctx), { action: "mail_proposal_accepted", by: by(ctx), message: `Vorschlag der KI für ${name} übernommen: ${changes.join(", ")}` });
	else {
		const message = action === "reset" ? `${name} auf Standard zurückgesetzt` : action === "restored" ? `${name}: Version ${from} wiederhergestellt` : `${name} geändert: ${changes.join(", ")}`;
		await audit(logStore(ctx), { action: action === "saved" ? "mail_saved" : action === "reset" ? "mail_reset" : "mail_restored", by: by(ctx), message: ki.ki ? `KI: ${message}` : message });
	}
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

// ------------------------------------------------------------------ Vorschlag der KI (ab 0.7.0)

const VORSCHLAG_WEG = { ok: false, error: "CONFLICT", message: "Der Vorschlag oder die Mail hat sich inzwischen geändert. Hier steht jetzt der aktuelle Stand." } as const;

/** Mail und Vorschlag mit genau der angezeigten Kennung; wirft 403 für Tokens und fehlende Rechte */
async function angezeigterVorschlag(ctx: RouteContext, input: ProposalInput) {
	if (isTokenCall(ctx)) throw routeError("TOKEN_NOT_ALLOWED", "Das geht nur im Admin nach der Anmeldung, nicht mit einem Token.", 403);
	const manifest = typeof input.id === "string" ? getManifest(input.id) : null;
	if (!manifest || manifest.id === SAMPLE_ID) return UNKNOWN;
	assertCanEdit(ctx, manifest);
	const anrede = anredeOf(input.anrede, manifest);
	const { overrides } = await loadOverrides(ctx, manifest.id);
	const offen = await offenerVorschlag(ctx, manifest.id, anrede, overrides[anrede]?.content ?? standardContent(manifest, anrede));
	if (!offen || offen.vorschlag.kennung !== input.kennung) return VORSCHLAG_WEG;
	return { ok: true as const, manifest, anrede, overrides, ...offen };
}

interface ProposalInput extends WriteInput {
	kennung?: unknown;
}

/** Vorschlag als neue Version übernehmen: genau den angezeigten, und nur, wenn die Mail noch die angezeigte ist */
export async function proposalAccept(ctx: RouteContext, input: ProposalInput) {
	const v = await angezeigterVorschlag(ctx, input);
	if (!v.ok) return v;
	const brand = await brandFor(ctx);
	const issues = validateContent(v.vorschlag.content, v.manifest, { undtKeys: brand.undtKeys });
	if (issues.length) return { ok: false, error: "INVALID", message: `Der Vorschlag passt nicht mehr zur aktuellen Vorlage: ${issues[0]!.message}` } as const;
	const r = await writeVersion(ctx, v.manifest, v.anrede, input.revision, v.vorschlag.content, v.vorschlag.from ? "restored" : "saved", v.vorschlag.from, { von: v.vorschlag.by });
	// writeVersion hat den Vorschlag über mailGet schon aufgeräumt, weil er jetzt der geltenden Fassung gleicht
	return r.ok || r.error !== "CONFLICT" ? r : VORSCHLAG_WEG;
}

export async function proposalDiscard(ctx: RouteContext, input: ProposalInput) {
	const v = await angezeigterVorschlag(ctx, input);
	if (!v.ok) return v;
	if (!(await vorschlagLoeschen(ctx, v.manifest.id, v.anrede, v.revision))) return VORSCHLAG_WEG;
	await audit(logStore(ctx), { action: "mail_proposal_discarded", by: by(ctx), message: `Vorschlag der KI für ${mailName(v.manifest, v.anrede)} verworfen` });
	return mailGet(ctx, v.manifest.id, v.anrede);
}

/** Fremde Bilder durch einen Kasten mit der Adresse ersetzen und dem Browser nur Bilder der eigenen Website erlauben */
export function ohneFremdeBilder(html: string, brand: Pick<MailBrand, "origin" | "logo" | "logoDark">): string {
	const logos = [brand.logo?.url, brand.logoDark?.url].filter((u): u is string => Boolean(u) && !/[\s;,]/.test(u!));
	const quellen = ["data:", brand.origin, ...logos].filter(Boolean).join(" ");
	return html
		.replace(/<img [^>]*?src="([^"]*)"[^>]*>/g, (img, src: string) => {
			const url = src.replace(/&(amp|lt|gt|quot|#39);/g, (_, z: string) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" })[z] as string);
			if (url.startsWith("data:") || logos.includes(url) || eigenesBild(url, brand.origin)) return img;
			// em-text: helle Schrift, wenn die Mail im Dunkelmodus dunkel wird
			return `<span class="em-text" style="display:block;padding:16px;border:1px dashed #8a8a8a;border-radius:8px;font-size:13px;line-height:1.45;word-break:break-all">Fremdes Bild, in der Vorschau nicht geladen:<br>${escapeHtml(url)}</span>`;
		})
		.replace("<head>", `<head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${escapeHtml(quellen)}; font-src ${brand.origin ?? "data:"}; style-src 'unsafe-inline'">`);
}

/** Vorschau des Vorschlags. Fremde Bilder lädt sie nicht. */
export async function proposalPreview(ctx: RouteContext, input: ProposalInput) {
	const v = await angezeigterVorschlag(ctx, input);
	if (!v.ok) return v;
	const r = await mailPreview(ctx, { id: v.manifest.id, anrede: v.anrede, content: v.vorschlag.content });
	return r.ok ? { ...r, html: ohneFremdeBilder(r.html, await brandFor(ctx)) } : r;
}

/** Vorschau eines Entwurfs (oder der gespeicherten Fassung) mit Beispieldaten */
export async function mailPreview(ctx: RouteContext, input: WriteInput) {
	const manifest = typeof input.id === "string" ? getManifest(input.id) : null;
	if (!manifest) return UNKNOWN;
	const anrede = anredeOf(input.anrede, manifest);
	const [brand, { overrides }] = await Promise.all([brandFor(ctx), loadOverrides(ctx, manifest.id)]);
	let draft: MailContent | undefined;
	let wartet: { wartet?: Fremd[]; hinweis?: string } = {};
	if (input.content !== undefined) {
		const { content, issues } = checkInput(input.content, manifest, brand);
		draft = content;
		if (issues.length) return { ok: false, error: "INVALID", message: "Die Vorschau zeigt die Mail, sobald die markierten Stellen stimmen.", issues } as const;
		if (isTokenCall(ctx)) {
			const problem = kiProblem(overrides[anrede]?.content ?? standardContent(manifest, anrede), content);
			if (problem) return problem;
			const neu = neuesFremde(geltend(manifest, overrides[anrede], anrede, brand.undtKeys), content, manifest, brand);
			wartet = { wartet: neu, ...(neu.length ? { hinweis: `Beim Speichern wird daraus nur ein Vorschlag: ${zaehlen(neu)}. ${WARTET}` } : {}) };
		}
	}
	try {
		const settings = asTemplateSettings(await ctx.kv.get<unknown>(KV_TEMPLATE_SETTINGS));
		const r = await previewTemplate(manifest.id, { manifest, brand, settings, anrede, overrides, draft, log: ctx.log });
		return { ok: true as const, subject: r.subject, preheader: r.preheader, html: r.html, text: r.text, bytes: new TextEncoder().encode(r.html).length, templateVersion: r.templateVersion, layoutVersion: r.layoutVersion, anrede: r.anrede, ...wartet };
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
	if (preview.wartet?.length) return { ok: false, error: "WAITS", message: `Keine Testmail: Der Entwurf enthält Neues, das auf einen Menschen wartet (${zaehlen(preview.wartet)}). ${WARTET} Mit emails_update wird daraus ein Vorschlag.`, wartet: preview.wartet } as const;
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
		return { ok: false, error: "SEND_FAILED", kind: e.kind, temporary: e.temporary, message: e.message, ...serverDetail(ctx, e) } as const;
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
		return { ok: false, error: "SEND_FAILED", kind: e.kind, temporary: e.temporary, message: e.message, ...serverDetail(ctx, e) } as const;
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

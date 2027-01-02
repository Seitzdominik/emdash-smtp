/**
 * Routen für Produktmails und Warteschlange (ab 0.3.0).
 *
 * - Redakteur:innen (Rolle ≥ 40): Übersicht ohne Adressen, einzelne Einträge abbrechen, Freigabestand lesen,
 *   Vorschau und Testmail an die eigene Adresse.
 * - Admins (Rolle ≥ 50): Adressen in der Übersicht, Freigabe „Info“/„Werbung“, Widerspruchsliste.
 * - Öffentlich: nur `unsubscribe` (signierter Link, Rate-Limit, Antwort ohne Daten).
 */
import { pluginResponse, type PluginContext, type RouteContext } from "emdash";
import { activeConfig, ADMIN_ONLY, by, EDITOR_ONLY, isAdmin, isEditor, logStore, RATE_LIMITED, takeTestSlot } from "../context";
import { audit } from "../engine/audit";
import { classifySmtpError } from "../engine/errors";
import { createSession } from "../engine/transport";
import { serverDetail } from "../ki";
import { loadBrand } from "../templates/brand";
import { productMailHash, productMailManifest, validateProductMail, type ProductMail } from "../templates/product";
import { asTemplateSettings, getTrigger, KV_TEMPLATE_SETTINGS, listTriggers } from "../templates/registry";
import type { Anrede } from "../templates/types";
import { exampleVars } from "../templates/vars";
import { approvalState, asApproval, kvApprovalKey, type MailArt } from "./approval";
import { cancelEntry } from "./api";
import { addressHash, unsubscribeToken, verifyUnsubscribeToken } from "./optout";
import { recordOptout } from "./optout-list";
import { renderProductMail } from "./render";
import { brandFor, catalogEntry } from "../mails";
import { EDITOR_BLOCK_TYPES } from "../templates/types";
import { FINAL_STATUSES, isRetryable, storesOf, type QueueEntry, type QueueStatus } from "./store";

type Input = Record<string, unknown>;

const STATUSES: QueueStatus[] = ["geplant", "sendet", "versendet", "abgebrochen", "fehlgeschlagen", "widersprochen", "ohne_werbeerlaubnis", "ohne_freigabe", "pruefen"];
const ADDRESS = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function stores(ctx: PluginContext) {
	return storesOf(ctx.storage as unknown as Record<string, unknown>);
}

async function brandOf(ctx: PluginContext) {
	return loadBrand({ origin: ctx.site?.url ?? null, log: ctx.log });
}

// ------------------------------------------------------------------ Übersicht „Geplant / Versendet“

function entryView(id: string, e: QueueEntry, withAddress: boolean) {
	return {
		key: id,
		productId: e.productId,
		produkt: e.produkt?.titel ?? "",
		mailId: e.mailId,
		titel: e.snapshot?.titel ?? "",
		trigger: e.trigger,
		status: e.status,
		art: e.art,
		sendAt: e.sendAt,
		plannedAt: e.plannedAt,
		sentAt: e.sentAt,
		attempts: e.attempts,
		error: e.error,
		note: e.note,
		groups: e.groups,
		templateVersion: e.templateVersion,
		layoutVersion: e.layoutVersion,
		createdAt: e.createdAt,
		updatedAt: e.updatedAt,
		to: withAddress ? e.to : undefined,
		addressDeleted: e.to === null,
		retryable: isRetryable(e),
	};
}

function filterOf(input: Input): Record<string, unknown> {
	const where: Record<string, unknown> = {};
	if (typeof input.status === "string" && STATUSES.includes(input.status as QueueStatus)) where.status = input.status;
	if (typeof input.productId === "string" && input.productId) where.productId = input.productId;
	if (typeof input.mailId === "string" && input.mailId) where.mailId = input.mailId;
	return where;
}

/** Anzahl je Status, mit denselben Filtern wie die Liste (für MCP) */
export async function queueCounts(ctx: PluginContext, input: Input = {}): Promise<Partial<Record<QueueStatus, number>>> {
	const where = filterOf(input);
	const statuses = where.status ? [where.status as QueueStatus] : STATUSES;
	const { queue } = stores(ctx);
	return Object.fromEntries(await Promise.all(statuses.map(async (status) => [status, await queue.count({ ...where, status })] as const)));
}

export async function queueList(ctx: RouteContext, input: Input) {
	const where = filterOf(input);
	const s = stores(ctx);
	const page = await s.queue.query({ where, orderBy: { createdAt: "desc" }, limit: Math.min(Number(input.limit) || 50, 100), cursor: typeof input.cursor === "string" ? input.cursor : undefined });
	const counts = Object.fromEntries(await Promise.all(STATUSES.map(async (st) => [st, await s.queue.count({ status: st })] as const)));
	const admin = isAdmin(ctx);
	return {
		ok: true as const,
		isAdmin: admin,
		items: page.items.map((i) => entryView(i.id, i.data, admin)),
		cursor: page.hasMore ? (page.cursor ?? null) : null,
		counts,
		triggers: listTriggers().map((t) => ({ id: t.id, titel: t.titel, plugin: t.plugin })),
	};
}

export async function queueCancel(ctx: RouteContext, input: Input) {
	if (typeof input.key !== "string") return { ok: false, error: "INVALID", message: "Eintrag fehlt." } as const;
	const now = new Date().toISOString();
	const done = await cancelEntry(stores(ctx), input.key, `abgebrochen von ${by(ctx) ?? "unbekannt"}`, now);
	if (!done) return { ok: false, error: "CONFLICT", message: "Der Eintrag ist nicht mehr geplant (schon versendet oder abgebrochen)." } as const;
	const e = await stores(ctx).queue.get(input.key);
	await audit(logStore(ctx), { action: "queue_cancelled", by: by(ctx), message: `Geplante Mail „${e?.snapshot?.titel ?? input.key}“ abgebrochen` });
	return { ok: true as const };
}

/** Nach einer Korrektur der Einrichtung erneut einplanen; der nächste Cron-Lauf prüft alles noch einmal */
export async function queueRetry(ctx: RouteContext, input: Input) {
	if (typeof input.key !== "string") return { ok: false, error: "INVALID", message: "Eintrag fehlt." } as const;
	const s = stores(ctx);
	const e = await s.queue.get(input.key);
	if (!e || !isRetryable(e)) return { ok: false, error: "CONFLICT", message: "Diese Mail lässt sich nicht erneut versuchen (nur bei Fehlern in der Einrichtung)." } as const;
	const now = new Date().toISOString();
	const r = await s.queue.updateIf(input.key, {
		where: { status: "fehlgeschlagen", error: e.error },
		set: { status: "geplant", attempts: 0, error: null, note: null, sendAt: now, claimedAt: null, purgeAt: null, updatedAt: now },
	});
	if (!r.applied) return { ok: false, error: "CONFLICT", message: "Der Eintrag hat sich gerade geändert. Bitte neu laden." } as const;
	await audit(logStore(ctx), { action: "queue_retried", by: by(ctx), message: `Geplante Mail „${e.snapshot?.titel ?? input.key}“ erneut eingeplant` });
	return { ok: true as const };
}

// ------------------------------------------------------------------ Freigabe (Info / Werbung)

function mailOf(input: Input): ProductMail | null {
	const m = input.mail as ProductMail | undefined;
	return m && typeof m === "object" && typeof m.id === "string" ? m : null;
}

/** Freigabestand mehrerer Mails (für das Feld-Widget) */
export async function productMailStates(ctx: RouteContext, input: Input) {
	const mails = Array.isArray(input.mails) ? (input.mails as ProductMail[]).slice(0, 20) : [];
	const states: Record<string, Awaited<ReturnType<typeof approvalState>>> = {};
	for (const m of mails) if (m && typeof m.id === "string") states[m.id] = await approvalState(m, asApproval(await ctx.kv.get<unknown>(kvApprovalKey(m.id))));
	const brand = await brandFor(ctx);
	return {
		ok: true as const,
		isAdmin: isAdmin(ctx),
		states,
		triggers: listTriggers().map((t) => {
			const m = productMailManifest(t);
			return {
				id: t.id,
				titel: t.titel,
				plugin: t.plugin,
				beschreibung: t.beschreibung ?? "",
				minTage: t.minTage ?? 0,
				standard: m.standard,
				variablen: [
					{ name: "seite.name", beschreibung: "Name der Website", beispiel: brand.siteName, optional: false, kind: "text" as const },
					{ name: "seite.url", beschreibung: "Adresse der Website", beispiel: brand.origin ?? "", optional: false, kind: "text" as const },
					...m.variablen.map(catalogEntry),
				],
			};
		}),
		undt: (brand.undtKeys ?? []).map((k) => ({ name: `undt.${k}`, beispiel: brand.undt(k) })).filter((u) => u.beispiel !== ""),
		editorTypes: [...EDITOR_BLOCK_TYPES],
	};
}

export async function productMailApprove(ctx: RouteContext, input: Input) {
	if (!isAdmin(ctx)) return ADMIN_ONLY;
	const mail = mailOf(input);
	const art = input.art === "info" || input.art === "werbung" ? (input.art as MailArt) : null;
	if (!mail || !art) return { ok: false, error: "INVALID", message: "Mail und Art (info oder werbung) angeben." } as const;
	const issues = validateProductMail(mail, "mail");
	if (issues.length) return { ok: false, error: "INVALID", message: "Die Mail enthält Fehler. Bitte erst korrigieren.", issues } as const;
	await ctx.kv.set(kvApprovalKey(mail.id), { art, hash: await productMailHash(mail), by: by(ctx) ?? "admin", at: new Date().toISOString() });
	await audit(logStore(ctx), { action: "mail_approved", by: by(ctx), message: `Produktmail „${mail.titel}“ als ${art === "werbung" ? "Werbung" : "Info zum Produkt"} freigegeben` });
	return { ok: true as const, state: await approvalState(mail, asApproval(await ctx.kv.get<unknown>(kvApprovalKey(mail.id)))) };
}

export async function productMailRevoke(ctx: RouteContext, input: Input) {
	if (!isAdmin(ctx)) return ADMIN_ONLY;
	const mail = mailOf(input);
	if (!mail) return { ok: false, error: "INVALID", message: "Mail fehlt." } as const;
	await ctx.kv.delete(kvApprovalKey(mail.id));
	await audit(logStore(ctx), { action: "mail_unapproved", by: by(ctx), message: `Freigabe der Produktmail „${mail.titel}“ zurückgezogen` });
	return { ok: true as const };
}

// ------------------------------------------------------------------ Vorschau und Testmail

async function previewOf(ctx: RouteContext, input: Input) {
	const mail = mailOf(input);
	if (!mail) return { ok: false, error: "INVALID", message: "Mail fehlt." } as const;
	const issues = validateProductMail(mail, "mail");
	if (issues.length) return { ok: false, error: "INVALID", message: "Die Vorschau zeigt die Mail, sobald die markierten Stellen stimmen.", issues } as const;
	const trigger = getTrigger(mail.ausloeser)!;
	const brand = await brandOf(ctx);
	const settings = asTemplateSettings(await ctx.kv.get<unknown>(KV_TEMPLATE_SETTINGS));
	const anrede: Anrede = input.anrede === "sie" ? "sie" : input.anrede === "du" ? "du" : settings.anrede;
	const state = await approvalState(mail, asApproval(await ctx.kv.get<unknown>(kvApprovalKey(mail.id))));
	// Vorschau als Werbung, wenn freigegeben oder ausdrücklich gewünscht (zeigt Abmeldelink)
	const werbung = input.alsWerbung === true || ("art" in state && state.art === "werbung");
	const titel = typeof input.titel === "string" && input.titel.trim() ? input.titel.trim().slice(0, 200) : "Onlinekurs Grundlagen";
	const vars = exampleVars(productMailManifest(trigger));
	try {
		const r = renderProductMail({ trigger, mail, anrede, vars, produkt: { titel, url: "https://www.example.com/produkt" }, brand, settings, werbung: werbung ? { token: await unsubscribeToken("vorschau@example.com") } : null });
		return { ok: true as const, subject: r.subject, preheader: r.preheader, html: r.html, text: r.text, bytes: new TextEncoder().encode(r.html).length, anrede: r.anrede, werbung, state };
	} catch (error) {
		const e = classifySmtpError(error);
		return { ok: false, error: "PREVIEW_FAILED", message: e.detail ? `${e.message} (${e.detail})` : e.message } as const;
	}
}

export async function productMailPreview(ctx: RouteContext, input: Input) {
	return previewOf(ctx, input);
}

export async function productMailTest(ctx: RouteContext, input: Input) {
	const to = ctx.user?.email ?? "";
	if (!to) return { ok: false, error: "INVALID", message: "Dein Konto hat keine E-Mail-Adresse." } as const;
	const p = await previewOf(ctx, input);
	if (!p.ok) return p;
	if (!(await takeTestSlot(ctx))) return RATE_LIMITED;
	const active = await activeConfig(ctx);
	if (!active.config) return { ok: false, error: "SEND_FAILED", kind: "config", message: active.message } as const;
	const session = createSession(active.config, { log: ctx.log });
	const t0 = Date.now();
	const label = `Produktmail „${mailOf(input)!.titel}“`;
	try {
		await session.send({ to, subject: `[Test] ${p.subject}`, text: p.text, html: p.html });
		await audit(logStore(ctx), { action: "test_ok", by: by(ctx), message: `Testmail ${label} an die eigene Adresse gesendet`, source: active.source, ms: Date.now() - t0 });
		return { ok: true as const, to };
	} catch (error) {
		const e = classifySmtpError(error);
		await audit(logStore(ctx), { action: "test_failed", by: by(ctx), message: `Testmail ${label} fehlgeschlagen: ${e.message}`, source: active.source, kind: e.kind });
		return { ok: false, error: "SEND_FAILED", kind: e.kind, message: e.message, ...serverDetail(ctx, e) } as const;
	} finally {
		await session.close();
	}
}

// ------------------------------------------------------------------ Widerspruchsliste (nur Admins)

export async function optoutState(ctx: RouteContext) {
	if (!isAdmin(ctx)) return ADMIN_ONLY;
	const s = stores(ctx);
	return { ok: true as const, count: await s.optout.count(), recent: (await s.optout.query({ orderBy: { at: "desc" }, limit: 10 })).items.map((i) => ({ at: i.data.at, source: i.data.source })) };
}

export async function optoutChange(ctx: RouteContext, input: Input) {
	if (!isAdmin(ctx)) return ADMIN_ONLY;
	const address = typeof input.address === "string" ? input.address.trim() : "";
	if (!ADDRESS.test(address)) return { ok: false, error: "INVALID", message: "Bitte eine gültige Adresse eingeben." } as const;
	const s = stores(ctx);
	const hash = await addressHash(address);
	if (input.action === "check") return { ok: true as const, listed: Boolean(await s.optout.get(hash)) };
	if (input.action === "remove") {
		const removed = await s.optout.delete(hash);
		if (removed) await audit(logStore(ctx), { action: "optout_removed", by: by(ctx), message: "Eine Adresse von der Widerspruchsliste genommen" });
		return { ok: true as const, listed: false, changed: removed };
	}
	const { existed } = await recordOptout(s.optout, hash, "admin");
	await audit(logStore(ctx), { action: "optout_added", by: by(ctx), message: existed ? "Widerspruch einer schon gelisteten Adresse erneut eingetragen" : "Eine Adresse auf die Widerspruchsliste gesetzt" });
	return { ok: true as const, listed: true, changed: true, existed };
}

// ------------------------------------------------------------------ Öffentlich: Abmeldung

const UNSUB_LIMIT = 30;
const UNSUB_WINDOW_MS = 10 * 60_000;
const UNSUB_RATE_PREFIX = "ratelimit:unsubscribe:";

/** Wartung im Cron: abgelaufene Zähler der Abmelde-Route löschen (ab 0.5.6). Gibt die Anzahl zurück. */
export async function purgeUnsubscribeRate(kv: Pick<RouteContext["kv"], "list" | "delete">, now = Date.now()): Promise<number> {
	let n = 0;
	for (const { key, value } of await kv.list(UNSUB_RATE_PREFIX)) {
		const start = (value as { start?: unknown } | null)?.start;
		if (typeof start !== "number" || now - start > UNSUB_WINDOW_MS) {
			await kv.delete(key);
			n++;
		}
	}
	return n;
}

function text(status: number, body: string) {
	return pluginResponse({ status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" }, body: { kind: "text", value: body } });
}

function redirect(location: string) {
	// 303: Der Browser folgt mit GET (EmDash erlaubt nach POST nur Weiterleitungen, die die Anfrage nicht wiederholen)
	return pluginResponse({ status: 303, headers: { location, "cache-control": "no-store" } });
}

/** RFC 8058: Mailprogramme schicken genau diesen Formularwert */
function isOneClick(body: unknown): boolean {
	return typeof body === "string" && /(^|&)List-Unsubscribe=One-Click(&|$)/.test(body.trim());
}

/**
 * Abmeldung von Werbung. Gibt keine Daten zurück.
 *
 * Ohne `page`: GET (Link) und POST (Ein-Klick, RFC 8058) melden direkt ab.
 * Mit `page` (ab 0.3.2): GET meldet NICHT ab, sondern leitet zur Abmeldeseite der Website weiter (Schutz vor
 * Link-Scannern); dort schickt ein Knopf POST hierher, danach Weiterleitung auf `page?status=abgemeldet` (ohne
 * Token). Die Ein-Klick-Abmeldung des Mailprogramms (POST mit `List-Unsubscribe=One-Click`) bleibt unverändert.
 */
export function unsubscribeHandler(page: string | null) {
	return (ctx: RouteContext) => unsubscribe(ctx, page);
}

export async function unsubscribe(ctx: RouteContext, page: string | null = null) {
	// Zuerst das Token prüfen (HMAC, keine Datenbank): ungültige Aufrufe schreiben nichts (S-4, ab 0.5.6)
	let token: string | null = null;
	try {
		token = new URL(ctx.request.url).searchParams.get("t");
	} catch {
		token = null;
	}
	const hash = await verifyUnsubscribeToken(token);
	if (!hash) return text(400, "Dieser Abmeldelink ist ungültig oder unvollständig.");

	const meta = (ctx as unknown as { requestMeta?: { ip?: string | null } }).requestMeta;
	const bucket = `${UNSUB_RATE_PREFIX}${(await addressHash(meta?.ip ?? "unbekannt")).slice(0, 16)}`;
	const now = Date.now();
	const rate = ((await ctx.kv.get<{ start: number; n: number }>(bucket)) ?? { start: now, n: 0 }) as { start: number; n: number };
	const cur = now - rate.start > UNSUB_WINDOW_MS ? { start: now, n: 0 } : rate;
	if (cur.n >= UNSUB_LIMIT) return text(429, "Zu viele Anfragen. Bitte später erneut versuchen.");
	await ctx.kv.set(bucket, { start: cur.start, n: cur.n + 1 });

	const post = ctx.request.method === "POST";
	const oneClick = post && isOneClick(ctx.input);
	// Mit Abmeldeseite: Aufruf des Links (GET) trägt nichts ein, sondern zeigt die Seite mit dem Knopf
	if (page && !post) return redirect(`${page}?t=${encodeURIComponent(token!)}`);
	const source = oneClick ? "one-click" : post && page ? "seite" : post ? "one-click" : "link";
	const s = stores(ctx);
	const { existed, changed } = await recordOptout(s.optout, hash, source);
	if (changed) ctx.log.info(existed ? "Widerspruch gegen Werbung erneut eingetragen" : "Widerspruch gegen Werbung eingetragen", { source });
	if (page && !oneClick) return redirect(`${page}?status=abgemeldet`);
	const site = ctx.site?.name ? `die Website „${ctx.site.name}“` : "diese Website";
	// Gesperrt sind nur Werbe-Mails von emdash-smtp, kein Newsletter über einen anderen Dienst (z. B. Brevo)
	return text(200, `Abgemeldet. Über ${site} geht an diese Adresse keine Werbung mehr per E-Mail. Ein Newsletter lässt sich getrennt über den Link in der Newsletter-Mail abmelden. Mails ohne Werbung kommen weiterhin, zum Beispiel Bestätigungen und Antworten auf Anfragen.`);
}

export function editorOnly<T>(fn: (ctx: RouteContext, input: Input) => Promise<T>) {
	return async (ctx: RouteContext) => (isEditor(ctx) ? fn(ctx, (ctx.input ?? {}) as Input) : EDITOR_ONLY);
}

export { FINAL_STATUSES };

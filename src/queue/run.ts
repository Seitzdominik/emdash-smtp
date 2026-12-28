/**
 * Versandlauf der Warteschlange (Cron „versand“, alle 5 Minuten).
 *
 * - Fällige Einträge werden einzeln mit `updateIf(status = geplant)` übernommen; nur wer übernimmt, sendet.
 * - Ein Eintrag, der länger als 15 Minuten in `sendet` hängt (Lauf abgebrochen), wird nicht wiederholt, sondern
 *   auf `pruefen` gesetzt. Lieber eine Mail zu wenig als zwei.
 * - Mail sicher nicht angenommen (Verbindung, Anmeldung, Adresse abgelehnt, vorübergehende Absage 4xx): drei Versuche
 *   mit wachsendem Abstand (15 Minuten, 2 Stunden), danach `fehlgeschlagen`.
 * - Sonst nach der Übergabe nie automatisch erneut: Hat der Server die Mail endgültig abgelehnt (5xx), `fehlgeschlagen`,
 *   sonst (Zeitüberschreitung, Abbruch) `pruefen`, weil sie angekommen sein kann.
 * - Nach 90 Tagen im Endstatus wird die Adresse gelöscht; ID, Version und Zeit bleiben.
 * Im Log stehen nie Adressen oder Variablen.
 */
import { recordSend } from "../stats";
import { classifySmtpError } from "../engine/errors";
import type { MailLog, MailMessage } from "../engine/transport";
import type { MailBrand } from "../templates/brand";
import { asProductEmails, productMailHash, type ProductMail } from "../templates/product";
import { getTrigger } from "../templates/registry";
import type { Anrede, TemplateSettings } from "../templates/types";
import { approvalState, loadApproval } from "./approval";
import { purgeAtFrom } from "./api";
import { addressHash, unsubscribeToken } from "./optout";
import { ERASED_NOTE } from "./privacy";
import { renderProductMail } from "./render";
import type { QueueEntry, QueueStatus, QueueStores } from "./store";

const MINUTE = 60_000;
export const STUCK_AFTER_MS = 15 * MINUTE;
export const MAX_ATTEMPTS = 3;
const BACKOFF_MS = [15 * MINUTE, 120 * MINUTE];

export interface RunDeps {
	stores: QueueStores;
	kv: { get<T>(key: string): Promise<T | null> };
	log: MailLog;
	content?: { get(collection: string, id: string): Promise<{ data?: Record<string, unknown> } | null> } | null;
	brand: () => Promise<MailBrand>;
	settings: () => Promise<TemplateSettings>;
	/** Mail senden; null = kein SMTP-Zugang (Lauf endet ohne Übernahme) */
	sender: () => Promise<((m: MailMessage) => Promise<unknown>) | null>;
	now?: () => Date;
	secret?: string;
	/** Tageszähler fürs Dashboard (ab 0.4.0); fehlt er, wird nicht gezählt */
	stats?: unknown;
}

export interface RunResult {
	versendet: number;
	wiederholung: number;
	fehlgeschlagen: number;
	uebersprungen: number;
	pruefen: number;
	geloeschteAdressen: number;
	ohneZugang?: boolean;
}

type Outcome = { status: QueueStatus; art?: "info" | "werbung"; note?: string; error?: string; /** nur vorübergehend abgelehnt (4xx) */ temporary?: boolean; retry?: boolean; templateVersion?: string; layoutVersion?: string };

export async function runQueue(deps: RunDeps, opts: { limit?: number; budgetMs?: number } = {}): Promise<RunResult> {
	const now = deps.now ?? (() => new Date());
	const started = Date.now();
	const budget = opts.budgetMs ?? 40_000;
	const result: RunResult = { versendet: 0, wiederholung: 0, fehlgeschlagen: 0, uebersprungen: 0, pruefen: 0, geloeschteAdressen: 0 };
	const { queue } = deps.stores;

	// 1. Hängende Einträge zur Prüfung markieren (nicht erneut senden)
	const stuckBefore = new Date(now().getTime() - STUCK_AFTER_MS).toISOString();
	const stuck = await queue.query({ where: { status: "sendet" }, limit: 100 });
	for (const { id, data } of stuck.items) {
		if (!data.claimedAt || data.claimedAt > stuckBefore) continue;
		const t = now().toISOString();
		const r = await queue.updateIf(id, { where: { status: "sendet", claimedAt: data.claimedAt }, set: { status: "pruefen", note: "Lauf abgebrochen, nicht erneut gesendet (bitte prüfen, ob die Mail ankam)", updatedAt: t, purgeAt: purgeAtFrom(t) } });
		if (r.applied) result.pruefen++;
	}

	// 2. Fällige Einträge senden
	const due = await queue.query({ where: { status: "geplant", sendAt: { lte: now().toISOString() } }, orderBy: { sendAt: "asc" }, limit: opts.limit ?? 25 });
	if (due.items.length) {
		const send = await deps.sender();
		if (!send) {
			deps.log.warn("Warteschlange: kein SMTP-Zugang, Versand verschoben", { due: due.items.length });
			result.ohneZugang = true;
		} else {
			let brand: MailBrand | null = null;
			let settings: TemplateSettings | null = null;
			for (const { id } of due.items) {
				if (Date.now() - started > budget) break;
				const claimedAt = now().toISOString();
				const claim = await queue.updateIf(id, { where: { status: "geplant" }, set: { status: "sendet", claimedAt, updatedAt: claimedAt } });
				if (!claim.applied) continue;
				const entry = (claim.data ?? (await queue.get(id)))!;
				brand ??= await deps.brand();
				settings ??= await deps.settings();
				const out = await processEntry(id, entry, deps, brand, settings, send);
				const t = now().toISOString();
				const attempts = (entry.attempts ?? 0) + (out.status === "versendet" || out.retry !== undefined ? 1 : 0);
				let set: Partial<QueueEntry>;
				if (out.retry && attempts < MAX_ATTEMPTS) {
					set = { status: "geplant", attempts, error: out.error ?? null, sendAt: new Date(now().getTime() + BACKOFF_MS[attempts - 1]!).toISOString(), claimedAt: null, updatedAt: t };
					if (out.art) set.art = out.art;
					result.wiederholung++;
				} else {
					const status: QueueStatus = out.retry ? "fehlgeschlagen" : out.status;
					set = { status, attempts, error: out.error ?? null, note: out.note ?? null, claimedAt: null, updatedAt: t, purgeAt: purgeAtFrom(t) };
					if (out.art) set.art = out.art;
					if (status === "versendet") {
						set.sentAt = t;
						set.templateVersion = out.templateVersion ?? null;
						set.layoutVersion = out.layoutVersion ?? null;
						result.versendet++;
						if (deps.stats) await recordSend({ store: deps.stats, log: deps.log }, statsIdOf(entry), true);
					} else if (status === "fehlgeschlagen") {
						result.fehlgeschlagen++;
						if (deps.stats) await recordSend({ store: deps.stats, log: deps.log }, statsIdOf(entry), false, out.error ?? null, out.temporary);
					}
					else if (status === "pruefen") result.pruefen++;
					else result.uebersprungen++;
				}
				await queue.updateIf(id, { where: { status: "sendet", claimedAt }, set });
			}
		}
	}

	// 3. Adressen nach 90 Tagen löschen
	const old = await queue.query({ where: { purgeAt: { lte: now().toISOString() } }, limit: 100 });
	for (const { id } of old.items) {
		const r = await queue.updateIf(id, { where: {}, set: { to: null, vars: {}, purgeAt: null } });
		if (r.applied) result.geloeschteAdressen++;
	}

	if (result.versendet || result.wiederholung || result.fehlgeschlagen || result.uebersprungen || result.pruefen) deps.log.info("Warteschlange: Lauf beendet", { ...result });
	return result;
}

/** Mail-ID im Tageszähler: alle Produktmails eines Auslösers zusammen, z. B. produktmail.commerce-purchase */
export function statsIdOf(entry: Pick<QueueEntry, "trigger">): string {
	return `produktmail.${String(entry.trigger ?? "unbekannt").replace(/\./g, "-")}`;
}

async function currentMail(entry: QueueEntry, deps: RunDeps): Promise<{ mail: ProductMail } | Outcome> {
	if (!entry.collection || !deps.content) return { mail: { id: entry.mailId, ausloeser: entry.trigger, tage: 0, aktiv: true, ...entry.snapshot } };
	let item: { data?: Record<string, unknown> } | null;
	try {
		item = await deps.content.get(entry.collection, entry.productId);
	} catch (error) {
		return { status: "fehlgeschlagen", retry: true, error: `produkt-lesen:${error instanceof Error ? error.name : "Fehler"}` };
	}
	if (!item) return { status: "abgebrochen", note: "Produkt nicht mehr vorhanden" };
	const mail = asProductEmails(item.data?.[entry.field])?.mails?.find((m) => m?.id === entry.mailId);
	if (!mail) return { status: "abgebrochen", note: "Mail am Produkt entfernt" };
	if (!mail.aktiv) return { status: "abgebrochen", note: "Mail am Produkt ausgeschaltet" };
	return { mail };
}

const UNCLEAR_NOTE = "Der Mailserver hat den Empfang nicht bestätigt. Nicht erneut gesendet, bitte prüfen, ob die Mail ankam.";
const OPTED_OUT: Outcome = { status: "widersprochen", note: "Empfänger:in hat Werbung widersprochen" };
const ERASED: Outcome = { status: "abgebrochen", note: ERASED_NOTE };
const noAds = (e: QueueEntry): Outcome => ({ status: "ohne_werbeerlaubnis", note: e.werbungGestopptAt ? "Werbung gestoppt, zum Beispiel nach einem Widerruf" : "Keine Werbeerlaubnis für diesen Vorgang" });

/** Art beim Versand (die Freigabe kann sich nach dem Einplanen geändert haben) in jedes Ergebnis übernehmen */
async function processEntry(id: string, entry: QueueEntry, deps: RunDeps, brand: MailBrand, settings: TemplateSettings, send: (m: MailMessage) => Promise<unknown>): Promise<Outcome> {
	const art: { value?: "info" | "werbung" } = {};
	const out = await processEntryInner(id, entry, deps, brand, settings, send, art);
	return art.value ? { art: art.value, ...out } : out;
}

async function processEntryInner(
	id: string,
	entry: QueueEntry,
	deps: RunDeps,
	brand: MailBrand,
	settings: TemplateSettings,
	send: (m: MailMessage) => Promise<unknown>,
	art: { value?: "info" | "werbung" },
): Promise<Outcome> {
	if (entry.erasedAt) return ERASED;
	if (!entry.to) return { status: "fehlgeschlagen", error: "adresse-fehlt", note: "Empfängeradresse fehlt (schon gelöscht)" };
	const cur = await currentMail(entry, deps);
	if (!("mail" in cur)) return cur;
	const mail = cur.mail;
	const trigger = getTrigger(entry.trigger);
	if (!trigger) return { status: "fehlgeschlagen", error: "ausloeser-unbekannt", note: `Auslöser ${entry.trigger} ist nicht mehr angemeldet` };

	const state = await approvalState(mail, await loadApproval(mail.id, deps.kv));
	if (state.state !== "freigegeben") return { status: "ohne_freigabe", note: state.state === "wartet" ? "Freigabe zurückgezogen" : "Text nach der Freigabe als Info geändert" };
	const werbung = state.art === "werbung";
	art.value = state.art;
	// Freigabe kann nach dem Einplanen von Info auf Werbung geändert worden sein; ältere Einträge ohne Feld = false
	if (werbung && entry.werbungErlaubt !== true) return noAds(entry);
	const hash = await addressHash(entry.to);
	if (werbung && (await deps.stores.optout.get(hash))) return OPTED_OUT;

	let rendered;
	try {
		const anrede: Anrede = entry.anrede ?? settings.anrede;
		rendered = renderProductMail({ trigger, mail, anrede, vars: entry.vars, produkt: entry.produkt, brand, settings, werbung: werbung ? { token: await unsubscribeToken(entry.to, deps.secret) } : null });
	} catch (error) {
		const e = classifySmtpError(error);
		deps.log.warn("Produktmail nicht gerendert", { mailId: entry.mailId, kind: e.kind, detail: e.message });
		return { status: "fehlgeschlagen", error: `vorlage:${e.kind}`, note: e.message.slice(0, 200) };
	}
	// Seit der Übernahme können `forgetRecipient` oder `stopAdMails` gelaufen oder ein Widerspruch eingegangen sein
	const [fresh, optedOut] = await Promise.all([deps.stores.queue.get(id), werbung ? deps.stores.optout.get(hash) : null]);
	if (fresh?.erasedAt) return ERASED;
	if (werbung) {
		if (fresh?.werbungErlaubt !== true) return noAds(fresh ?? entry);
		if (optedOut) return OPTED_OUT;
	}
	try {
		await send({ to: entry.to, subject: rendered.subject, text: rendered.text, html: rendered.html, headers: rendered.headers });
		return { status: "versendet", templateVersion: `produkt:${(await productMailHash(mail)).slice(0, 10)}`, layoutVersion: rendered.layoutVersion };
	} catch (error) {
		const e = classifySmtpError(error);
		const failed = { status: "fehlgeschlagen", error: e.kind, temporary: e.temporary, note: e.message.slice(0, 200) } as const;
		if (e.handover === "before") return { ...failed, retry: e.kind !== "unknown" };
		if (e.handover === "refused") return { ...failed, retry: false };
		return { status: "pruefen", retry: false, error: e.kind, note: UNCLEAR_NOTE };
	}
}

/**
 * Tageszähler für das Dashboard (ab 0.4.0): pro Tag (UTC) und Mail-ID nur die Zahl der versendeten und
 * fehlgeschlagenen Mails, dazu Zeit und Art des letzten Fehlers. Kein Empfänger, kein Betreff, kein Inhalt.
 *
 * Zählen ist Nebensache: Jeder Fehler beim Zählen wird nur geloggt und verhindert oder verändert nie den Versand.
 * Aufbewahrung 400 Tage; die Wartung im Cron löscht ältere Einträge.
 */
import { PLUGIN_ID, STORAGE } from "./meta";
import type { MailLog } from "./engine/transport";

export const STATS_KEEP_DAYS = 400;

export interface StatEntry {
	day: string;
	mailId: string;
	sent: number;
	failed: number;
	lastErrorAt: string | null;
	lastErrorKind: string | null;
	/** Der Mailserver hat nur vorübergehend abgelehnt (ab 0.7.0) */
	lastErrorTemporary?: boolean;
	/** Ab diesem Tag löschen */
	purgeAt: string;
}

interface StatsStore {
	get(id: string): Promise<StatEntry | null>;
	compareAndSet(id: string, expected: string | null, data: StatEntry): Promise<{ applied: boolean }>;
	updateIf(id: string, args: { where: Record<string, unknown>; set?: Partial<StatEntry>; delta?: Partial<Record<keyof StatEntry, { inc: number }>> }): Promise<{ applied: boolean }>;
	query(o: { where?: Record<string, unknown>; orderBy?: Record<string, "asc" | "desc">; limit?: number; cursor?: string }): Promise<{ items: { id: string; data: StatEntry }[]; cursor?: string; hasMore?: boolean }>;
	deleteMany(ids: string[]): Promise<number>;
}

const MAIL_ID = /^[a-z0-9][a-z0-9._:-]{0,120}$/;

export function dayOf(d: Date): string {
	return d.toISOString().slice(0, 10);
}

function addDays(day: string, n: number): string {
	const d = new Date(`${day}T00:00:00Z`);
	d.setUTCDate(d.getUTCDate() + n);
	return dayOf(d);
}

/** Ein Ergebnis zählen. `kind` nur bei Fehlern (Fehlerart wie „auth“ oder „template“, nie eine Meldung). */
export async function countSend(store: StatsStore, mailId: string, ok: boolean, kind: string | null = null, now = new Date(), temporary = false): Promise<void> {
	const id0 = MAIL_ID.test(mailId) ? mailId : "andere";
	const day = dayOf(now);
	const id = `${day}|${id0}`;
	const errorSet = ok ? {} : { lastErrorAt: now.toISOString(), lastErrorKind: (kind ?? "unknown").slice(0, 40), lastErrorTemporary: temporary };
	const bump = () => store.updateIf(id, { where: {}, delta: ok ? { sent: { inc: 1 } } : { failed: { inc: 1 } }, ...(ok ? {} : { set: errorSet }) });
	if ((await bump()).applied) return;
	const fresh: StatEntry = { day, mailId: id0, sent: ok ? 1 : 0, failed: ok ? 0 : 1, lastErrorAt: null, lastErrorKind: null, ...errorSet, purgeAt: addDays(day, STATS_KEEP_DAYS) };
	if ((await store.compareAndSet(id, null, fresh)).applied) return;
	// Gleichzeitig angelegt: dann gibt es die Zeile jetzt
	await bump();
}

let testStats: StatsStore | null = null;

/**
 * Zähler aus einem anderen Plugin heraus (sendTemplate läuft im Kontext von Commerce oder Kurse). Bei jedem Aufruf
 * neu, nie merken: Die Datenbank-Sitzung gehört zur laufenden Anfrage (siehe `foreignStores()` in queue/store.ts).
 */
async function foreignStats(): Promise<StatsStore> {
	if (testStats) return testStats;
	const [{ PluginStorageRepository }, { getDb }] = await Promise.all([import("emdash"), import("emdash/runtime")]);
	const db = await getDb();
	return new PluginStorageRepository(db as never, PLUGIN_ID, "stats", STORAGE.stats.indexes as unknown as Array<string | string[]>) as unknown as StatsStore;
}

/** Nur für Tests */
export function setForeignStats(s: StatsStore | null) {
	testStats = s;
}

/** Zählen ohne Risiko für den Versand: Fehler nur ins Log, ohne Empfänger */
export async function recordSend(target: { store?: unknown; log?: MailLog | null }, mailId: string, ok: boolean, kind: string | null = null, temporary = false): Promise<void> {
	try {
		const store = (target.store as StatsStore | undefined) ?? (await foreignStats());
		await countSend(store, mailId, ok, kind, new Date(), temporary);
	} catch (error) {
		target.log?.warn("Versand nicht gezählt", { mailId, error: error instanceof Error ? error.name : "Error" });
	}
}

export interface DayStat {
	day: string;
	sent: number;
	failed: number;
}

export interface StatsSummary {
	days: DayStat[];
	sent: number;
	failed: number;
	topMails: { mailId: string; sent: number; failed: number }[];
	lastError: { at: string; kind: string; temporary?: true; mailId: string } | null;
}

/** Letzte `n` Tage (heute eingeschlossen), Tage ohne Versand mit 0 */
export async function summary(store: StatsStore, n = 14, now = new Date()): Promise<StatsSummary> {
	const today = dayOf(now);
	const from = addDays(today, -(n - 1));
	const rows: StatEntry[] = [];
	let cursor: string | undefined;
	for (let i = 0; i < 20; i++) {
		const r = await store.query({ where: { day: { gte: from } }, orderBy: { day: "asc" }, limit: 500, cursor });
		rows.push(...r.items.map((x) => x.data));
		if (!r.hasMore || !r.cursor) break;
		cursor = r.cursor;
	}
	return summarize(rows, from, n);
}

export function summarize(rows: StatEntry[], from: string, n: number): StatsSummary {
	const days: DayStat[] = Array.from({ length: n }, (_, i) => ({ day: addDays(from, i), sent: 0, failed: 0 }));
	const byDay = new Map(days.map((d) => [d.day, d]));
	const byMail = new Map<string, { mailId: string; sent: number; failed: number }>();
	let lastError: StatsSummary["lastError"] = null;
	for (const r of rows) {
		const d = byDay.get(r.day);
		if (!d) continue;
		d.sent += r.sent || 0;
		d.failed += r.failed || 0;
		const m = byMail.get(r.mailId) ?? { mailId: r.mailId, sent: 0, failed: 0 };
		m.sent += r.sent || 0;
		m.failed += r.failed || 0;
		byMail.set(r.mailId, m);
		if (r.lastErrorAt && (!lastError || r.lastErrorAt > lastError.at)) lastError = { at: r.lastErrorAt, kind: r.lastErrorKind ?? "unknown", ...(r.lastErrorTemporary ? { temporary: true as const } : {}), mailId: r.mailId };
	}
	return {
		days,
		sent: days.reduce((s, d) => s + d.sent, 0),
		failed: days.reduce((s, d) => s + d.failed, 0),
		topMails: [...byMail.values()].sort((a, b) => b.sent + b.failed - (a.sent + a.failed)).slice(0, 5),
		lastError,
	};
}

/** Wartung: Einträge älter als 400 Tage löschen (höchstens `max` pro Lauf) */
export async function purgeStats(store: StatsStore, now = new Date(), max = 500): Promise<number> {
	const r = await store.query({ where: { purgeAt: { lte: dayOf(now) } }, limit: max });
	if (!r.items.length) return 0;
	return store.deleteMany(r.items.map((x) => x.id));
}

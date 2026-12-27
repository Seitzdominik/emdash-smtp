/**
 * Warteschlange für Produktmails (ab 0.3.0).
 *
 * Einträge liegen im Speicher „queue“ von emdash-smtp. Andere Plugins (Commerce, Kurse) planen über
 * `scheduleMail()` aus `emdash-smtp/server` ein; dort gibt es keinen Kontext von emdash-smtp, darum öffnet
 * `foreignStores()` denselben Speicher über EmDashs PluginStorageRepository (gleiche Tabelle, gleiche Indizes).
 */
import { scrubAddresses } from "../engine/errors";
import type { Anrede } from "../templates/types";
import type { ProductMail } from "../templates/product";
import { PLUGIN_ID, STORAGE } from "../meta";
import type { OptOutEntry } from "./optout";

export type QueueStatus =
	| "geplant"
	| "sendet"
	| "versendet"
	| "abgebrochen"
	| "fehlgeschlagen"
	| "widersprochen"
	/** Werbung, aber für diese Bestellung keine Werbeerlaubnis (ab 0.3.1) */
	| "ohne_werbeerlaubnis"
	| "ohne_freigabe"
	| "pruefen";

export const FINAL_STATUSES: ReadonlySet<QueueStatus> = new Set(["versendet", "abgebrochen", "fehlgeschlagen", "widersprochen", "ohne_werbeerlaubnis", "ohne_freigabe", "pruefen"]);

/**
 * Fehlgeschlagene Mails, die nach einer Korrektur der Einrichtung erneut versucht werden dürfen (ab 0.3.3): nur
 * Fehler, bei denen sicher nichts zugestellt wurde (Vorlage/Einstellung, Auslöser fehlt, Anmeldung, Absender).
 * Verbindungsabbrüche und unbekannte Fehler nicht: dort könnte die Mail schon angekommen sein.
 */
export function isRetryable(e: Pick<QueueEntry, "status" | "error" | "to">): boolean {
	if (e.status !== "fehlgeschlagen" || !e.to || !e.error) return false;
	return e.error.startsWith("vorlage:") || ["ausloeser-unbekannt", "auth", "sender", "config"].includes(e.error);
}

export interface QueueEntry {
	key: string;
	productId: string;
	/** Sammlung des Produkts (für das Lesen der aktuellen Texte beim Versand), z. B. "produkte" */
	collection: string | null;
	/** Feld mit dem Wert „E-Mails“, Standard "emails" */
	field: string;
	mailId: string;
	trigger: string;
	customerId: string;
	/** Empfänger; nach 90 Tagen im Endstatus gelöscht */
	to: string | null;
	anrede: Anrede | null;
	vars: Record<string, unknown>;
	produkt: { titel: string; url?: string };
	/** Stand der Mail beim Einplanen (falls das Produkt beim Versand nicht lesbar ist) */
	snapshot: Pick<ProductMail, "titel" | "du" | "sie">;
	/** geplanter Versand (ISO); bei Wiederholung der nächste Versuch */
	sendAt: string;
	plannedAt: string;
	groups: string[];
	status: QueueStatus;
	attempts: number;
	claimedAt: string | null;
	sentAt: string | null;
	/** Fehlerart (ohne Werte, ohne Adresse) */
	error: string | null;
	note: string | null;
	art: "info" | "werbung" | null;
	/**
	 * Ab 0.3.1: Darf an diese Adresse für diesen Vorgang Werbung gehen (z. B. Widerspruchshinweis beim Kauf
	 * nachweislich angezeigt)? Fehlt bei älteren Einträgen und gilt dann als false.
	 */
	werbungErlaubt?: boolean;
	/** Wann `stopAdMails` die Werbeerlaubnis entzogen hat (ab 0.5.13) */
	werbungGestopptAt?: string;
	/** Wann `forgetRecipient` Adresse und Werte gelöscht hat (ab 0.6.2) */
	erasedAt?: string;
	templateVersion: string | null;
	layoutVersion: string | null;
	createdAt: string;
	updatedAt: string;
	/** Ab wann die Adresse gelöscht wird (gesetzt mit dem Endstatus) */
	purgeAt: string | null;
}

/** Adresse zum Vergleichen; leer, wenn keine da ist */
export function normalAddress(value: unknown): string {
	return typeof value === "string" ? value.trim().toLowerCase() : "";
}

/** Vermerk ohne Namen: Beim Abbrechen im Admin steht die Person aus dem Team dahinter */
export function noteWithoutStaff(note: string | null): string | null {
	if (!note) return note;
	return note.startsWith("abgebrochen von ") ? "von Hand abgebrochen" : scrubAddresses(note);
}

export interface GroupLink {
	group: string;
	key: string;
}

export const QUEUE_INDEXES = STORAGE.queue.indexes;
export const GROUP_INDEXES = STORAGE.queueGroups.indexes;
export const OPTOUT_INDEXES = STORAGE.optout.indexes;

/** Ausschnitt aus EmDashs StorageCollection, den die Warteschlange nutzt */
export interface Collection<T> {
	get(id: string): Promise<T | null>;
	getVersioned(id: string): Promise<{ value: T; revision: string } | null>;
	put(id: string, data: T): Promise<void>;
	delete(id: string): Promise<boolean>;
	compareAndSet(id: string, expected: string | null, data: T): Promise<{ applied: boolean; revision?: string }>;
	compareAndDelete(id: string, expected: string): Promise<{ applied: boolean }>;
	/** Achtung: ändert die Revision nicht, also nicht mit compareAndSet/compareAndDelete im selben Speicher mischen */
	updateIf(id: string, args: { where: Record<string, unknown>; set?: Partial<T> }): Promise<{ applied: boolean; data?: T }>;
	query(o: { where?: Record<string, unknown>; orderBy?: Record<string, "asc" | "desc">; limit?: number; cursor?: string }): Promise<{ items: Array<{ id: string; data: T }>; hasMore?: boolean; cursor?: string }>;
	count(where?: Record<string, unknown>): Promise<number>;
}

export interface QueueStores {
	queue: Collection<QueueEntry>;
	groups: Collection<GroupLink>;
	optout: Collection<OptOutEntry>;
}

/** Speicher aus dem Plugin-Kontext von emdash-smtp */
export function storesOf(storage: Record<string, unknown>): QueueStores {
	return { queue: storage.queue as Collection<QueueEntry>, groups: storage.queueGroups as Collection<GroupLink>, optout: storage.optout as Collection<OptOutEntry> };
}

let testStores: QueueStores | null = null;

/**
 * Speicher von emdash-smtp aus einem anderen Plugin heraus (gleicher Worker, gleiche Datenbank).
 *
 * Bei jedem Aufruf neu, nie merken: `getDb()` liefert in einer Anfrage die Datenbank-Sitzung genau dieser Anfrage.
 * Nutzt eine andere Anfrage sie mit, bricht der Worker mit „different request context“ ab. Die Importe merkt sich
 * die Laufzeit, `getDb()` kostet keinen Netzaufruf.
 */
export async function foreignStores(): Promise<QueueStores> {
	if (testStores) return testStores;
	const [{ PluginStorageRepository }, { getDb }] = await Promise.all([import("emdash"), import("emdash/runtime")]);
	const db = await getDb();
	const repo = <T>(name: string, indexes: readonly (string | readonly string[])[]) =>
		new PluginStorageRepository<T>(db as never, PLUGIN_ID, name, indexes as Array<string | string[]>) as unknown as Collection<T>;
	return { queue: repo<QueueEntry>("queue", QUEUE_INDEXES), groups: repo<GroupLink>("queueGroups", GROUP_INDEXES), optout: repo<OptOutEntry>("optout", OPTOUT_INDEXES) };
}

/** Nur für Tests */
export function setForeignStores(s: QueueStores | null) {
	testStores = s;
}

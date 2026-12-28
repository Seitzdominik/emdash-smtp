/**
 * Protokoll (nur anhängen): Änderungen an den Zugangsdaten und Testmails. Wer, wann, was. Nie das Passwort,
 * nie eine Empfängeradresse.
 */
import { FIELD_LABELS, type FieldKey, type Source } from "./config";
import type { SmtpErrorKind } from "./errors";

export type AuditAction = "saved" | "removed" | "test_ok" | "test_failed" | "layout_saved" | "mail_saved" | "mail_reset" | "mail_restored" | "mail_proposed" | "mail_proposal_accepted" | "mail_proposal_discarded" | "mail_approved" | "mail_unapproved" | "queue_cancelled" | "queue_retried" | "optout_added" | "optout_removed" | "ki_changed";

export interface AuditEntry {
	at: string;
	action: AuditAction;
	/** E-Mail der angemeldeten Person (Admin) */
	by: string | null;
	message: string;
	/** Geänderte Felder (nur Namen) */
	fields?: FieldKey[];
	source?: Source | null;
	kind?: SmtpErrorKind;
	ms?: number;
}

export interface AuditStore {
	put(id: string, data: AuditEntry): Promise<void>;
	query(options: { orderBy: Record<string, "asc" | "desc">; limit: number }): Promise<{ items: Array<{ id: string; data: AuditEntry }> }>;
}

function newId(now: Date): string {
	const rand = crypto.getRandomValues(new Uint8Array(6));
	return `log_${now.getTime().toString(36)}_${Array.from(rand, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

export function fieldList(fields: FieldKey[]): string {
	return fields.map((f) => FIELD_LABELS[f]).join(", ");
}

export function savedMessage(fields: FieldKey[], first: boolean): string {
	if (first) return "Zugangsdaten im Admin eingetragen";
	return fields.length ? `Zugangsdaten geändert: ${fieldList(fields)}` : "Zugangsdaten gespeichert (keine Änderung)";
}

export async function audit(store: AuditStore, entry: Omit<AuditEntry, "at">, now = new Date()): Promise<void> {
	const clean: AuditEntry = { at: now.toISOString(), ...entry };
	for (const k of Object.keys(clean) as (keyof AuditEntry)[]) if (clean[k] === undefined) delete clean[k];
	await store.put(newId(now), clean);
}

export async function recent(store: AuditStore, limit = 30): Promise<AuditEntry[]> {
	const res = await store.query({ orderBy: { at: "desc" }, limit });
	return res.items.map((i) => i.data);
}

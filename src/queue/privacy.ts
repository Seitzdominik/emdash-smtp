/**
 * Datenschutz für die Warteschlange (ab 0.6.2): Daten einer Person löschen (Art. 17 DSGVO) und ausgeben (Art. 15).
 * Aufruf aus Commerce oder Kurse über `emdash-smtp/server`.
 *
 * Gesucht wird über Adresse und Kundennummer, nicht über Gruppen. So sind auch Mails anderer Plugins dabei und Mails an
 * eine frühere Adresse. Adressen kommen nie ins Log und in keine Fehlermeldung.
 */
import { getTrigger } from "../templates/registry";
import type { MailVariable } from "../templates/types";
import type { QueueOptions } from "./api";
import { foreignStores, normalAddress, noteWithoutStaff, type QueueEntry, type QueueStatus, type QueueStores } from "./store";

export interface RecipientInput {
	/** Aktuelle und frühere Adressen der Person */
	to?: string | readonly string[];
	/** Kundennummer wie bei `scheduleMail` (in Commerce und Kurse die ID des EmDash-Kontos) */
	customerId?: string;
}

export const ERASED_NOTE = "Kundendaten gelöscht";
const MAX_PASSES = 5;

/** Leere oder falsche Angaben sind ein Fehler im Aufruf. Still nichts zu finden sähe wie eine fertige Löschung aus. */
function matcher(name: string, input: RecipientInput): (e: QueueEntry) => boolean {
	const list = input?.to === undefined ? [] : typeof input.to === "string" ? [input.to] : input.to;
	if (!Array.isArray(list)) throw new Error(`${name}: Adressen ungültig`);
	const addresses = new Set(list.map(normalAddress));
	if (addresses.has("")) throw new Error(`${name}: Adresse leer oder ungültig`);
	const { customerId } = input ?? {};
	if (customerId !== undefined && (typeof customerId !== "string" || !customerId)) throw new Error(`${name}: Kundennummer ungültig`);
	if (!addresses.size && customerId === undefined) throw new Error(`${name}: Adresse oder Kundennummer fehlt`);
	return (e) => addresses.has(normalAddress(e.to)) || (customerId !== undefined && e.customerId === customerId);
}

async function* entries(stores: QueueStores, where: Record<string, unknown>): AsyncGenerator<{ id: string; data: QueueEntry }> {
	let cursor: string | undefined;
	do {
		const page = await stores.queue.query({ where, orderBy: { createdAt: "asc" }, limit: 100, cursor });
		yield* page.items;
		cursor = page.hasMore ? page.cursor : undefined;
	} while (cursor);
}

/** Noch offene Einträge, danach alle beendeten, deren Adresse der Cron noch nicht gelöscht hat */
const WITH_DATA: Record<string, unknown>[] = [{ status: { in: ["geplant", "sendet"] satisfies QueueStatus[] } }, { purgeAt: { gt: "" } }];

const isEmpty = (e: QueueEntry) => e.to === null && !Object.keys(e.vars ?? {}).length && e.status !== "geplant";

/**
 * Adresse und Platzhalterwerte einer Person aus allen Einträgen löschen, in jedem Status. Geplante Mails werden dabei
 * abgebrochen, „Erneut senden“ geht danach nicht mehr. Gibt die Anzahl geleerter Einträge zurück.
 *
 * Darf mehrfach laufen. Fehler werden geworfen: Eine Löschung erst danach als fertig markieren. Vorher dafür sorgen, dass
 * nichts mehr für die Person eingeplant wird. Eine Mail, die gerade übertragen wird, lässt sich nicht mehr aufhalten.
 */
export async function forgetRecipient(input: RecipientInput, options: QueueOptions = {}): Promise<number> {
	const matches = matcher("forgetRecipient", input);
	const stores = options.stores ?? (await foreignStores());
	const now = (options.now ?? new Date()).toISOString();
	const cleared = { to: null, vars: {}, note: ERASED_NOTE, purgeAt: null, erasedAt: now, updatedAt: now };
	let n = 0;
	// Wiederholen, bis nichts mehr da ist: Ein Eintrag kann während der Suche den Status wechseln oder neu dazukommen
	for (let pass = 0; pass < MAX_PASSES; pass++) {
		let found = 0;
		for (const where of WITH_DATA) {
			for await (const { id, data } of entries(stores, where)) {
				if (!matches(data) || isEmpty(data)) continue;
				found++;
				const cancelled = await stores.queue.updateIf(id, { where: { status: "geplant" }, set: { ...cleared, status: "abgebrochen" } });
				if (cancelled.applied || (await stores.queue.updateIf(id, { where: {}, set: cleared })).applied) n++;
			}
		}
		if (!found) {
			if (n) options.log?.info("Warteschlange: Kundendaten gelöscht", { count: n });
			return n;
		}
	}
	throw new Error("forgetRecipient: Es kommen laufend neue Einträge dazu, bitte noch einmal starten");
}

// ------------------------------------------------------------------ Auskunft

export interface RecipientMail {
	mailId: string;
	/** Titel der Mail im Admin, nicht der Betreff */
	titel: string;
	produkt: string;
	productId: string;
	trigger: string;
	status: QueueStatus;
	art: "info" | "werbung" | null;
	customerId: string;
	/** null = schon gelöscht */
	to: string | null;
	/** Gespeicherte Platzhalterwerte, ohne Einmal-Links */
	vars: Record<string, unknown>;
	/** Namen der Platzhalter, deren Wert hier fehlt (Einmal-Links; ohne angemeldeten Auslöser alle) */
	omitted: string[];
	/** Zugehörige Vorgänge, z. B. `order:<id>` */
	groups: string[];
	createdAt: string;
	plannedAt: string;
	sentAt: string | null;
	/** Grund bei abgebrochenen oder gescheiterten Mails, ohne Personen aus dem Team */
	note: string | null;
	/** Ab wann Adresse und Werte gelöscht werden; null = noch offen oder schon gelöscht */
	purgeAt: string | null;
}

const isSecret = (v: MailVariable) => v.secret === true || Boolean(v.felder?.some((f) => (f as MailVariable).secret === true));

function withoutSecrets(trigger: string, vars: Record<string, unknown>): Pick<RecipientMail, "vars" | "omitted"> {
	const known = getTrigger(trigger)?.variablen;
	const secret = known && new Set(known.filter(isSecret).map((v) => v.name));
	const omitted: string[] = [];
	const visit = (value: Record<string, unknown>, prefix: string): Record<string, unknown> =>
		Object.fromEntries(
			Object.entries(value).flatMap(([k, v]) => {
				const name = `${prefix}${k}`;
				if (secret?.has(name)) return omitted.push(name), [];
				if (v && typeof v === "object" && !Array.isArray(v)) return [[k, visit(v as Record<string, unknown>, `${name}.`)]];
				if (!secret) return omitted.push(name), [];
				return [[k, v]];
			}),
		);
	return { vars: visit(vars ?? {}, ""), omitted };
}

/**
 * Alle Einträge einer Person für die Auskunft, älteste zuerst. Mit `customerId` sind auch Mails dabei, deren Adresse schon
 * gelöscht ist. Den Widerspruch gegen Werbung liefert `optoutAt`.
 */
export async function exportRecipient(input: RecipientInput, options: Pick<QueueOptions, "stores"> = {}): Promise<RecipientMail[]> {
	const matches = matcher("exportRecipient", input);
	const stores = options.stores ?? (await foreignStores());
	const out: RecipientMail[] = [];
	for await (const { data: e } of entries(stores, {})) {
		if (!matches(e)) continue;
		out.push({
			mailId: e.mailId,
			titel: e.snapshot?.titel ?? "",
			produkt: e.produkt?.titel ?? "",
			productId: e.productId,
			trigger: e.trigger,
			status: e.status,
			art: e.art,
			customerId: e.customerId,
			to: e.to,
			...withoutSecrets(e.trigger, e.vars),
			groups: [...(e.groups ?? [])],
			createdAt: e.createdAt,
			plannedAt: e.plannedAt,
			sentAt: e.sentAt,
			note: noteWithoutStaff(e.note),
			purgeAt: e.purgeAt,
		});
	}
	return out;
}

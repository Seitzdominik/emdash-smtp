/**
 * Einplanen und Abbrechen (ab 0.3.0). Aufruf aus Commerce oder Kurse über `emdash-smtp/server`.
 *
 * Genau einmal je Kunde und Mail: Der Schlüssel `<productId>:<mailId>:<customerId>` ist die ID des Eintrags und
 * wird nur angelegt, wenn es ihn noch nicht gibt (auch bei doppeltem Ereignis oder erneutem Cron-Lauf).
 * Die Texte werden erst beim Versand gelesen; die Variablen werden beim Einplanen festgehalten.
 */
import type { MailLog } from "../engine/transport";
import { asProductEmails, productMailManifest, validateProductMail, type ProductMail } from "../templates/product";
import { getTrigger } from "../templates/registry";
import type { Anrede } from "../templates/types";
import { checkVars } from "../templates/vars";
import { approvalState, loadApproval } from "./approval";
import { foreignStores, type QueueEntry, type QueueStatus, type QueueStores } from "./store";

const DAY = 86_400_000;
const MAX_GROUPS = 10;
const ADDRESS = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface ScheduleMailInput {
	/** Standard `<productId>:<mailId>:<customerId>` */
	key?: string;
	productId: string;
	/** Sammlung des Produkts, damit beim Versand der aktuelle Text gelesen wird (z. B. "produkte") */
	collection?: string;
	/** Feld „E-Mails“ am Produkt, Standard "emails" */
	field?: string;
	/** Die Mail aus dem Produktfeld (Stand beim Einplanen) */
	mail: ProductMail;
	customerId: string;
	to: string;
	/** Ohne Angabe die Anrede aus den Layout-Einstellungen beim Versand */
	anrede?: Anrede;
	/** Werte für die Platzhalter des Auslösers */
	vars: Record<string, unknown>;
	produkt: { titel: string; url?: string };
	sendAt: Date | string;
	/** Gruppen für cancelMails, z. B. `order:<id>`, `subscription:<id>` */
	cancelGroups?: string[];
	/**
	 * Ab 0.3.1: Darf für diesen Vorgang Werbung an die Adresse gehen? Standard false: Dann gehen nur Mails raus,
	 * die ein Admin als „Info zum Produkt“ freigegeben hat. Das auslösende Plugin setzt true nur, wenn die
	 * Voraussetzungen erfüllt sind (z. B. Widerspruchshinweis bei der Bestellung nachweislich angezeigt).
	 */
	werbungErlaubt?: boolean;
}

export type ScheduleResult =
	| { status: "geplant"; key: string; sendAt: string }
	| { status: "vorhanden"; key: string }
	| { status: "ohne_freigabe" | "ohne_werbeerlaubnis" | "inaktiv" | "ungueltig"; key: string; reason: string };

export interface QueueOptions {
	stores?: QueueStores;
	log?: MailLog;
	kv?: { get<T>(key: string): Promise<T | null> };
	now?: Date;
}

export async function scheduleMail(input: ScheduleMailInput, options: QueueOptions = {}): Promise<ScheduleResult> {
	const mail = input.mail;
	const key = input.key ?? `${input.productId}:${mail?.id}:${input.customerId}`;
	const bad = (reason: string): ScheduleResult => {
		options.log?.warn("Produktmail nicht eingeplant", { mailId: mail?.id ?? null, reason });
		return { status: "ungueltig", key, reason };
	};
	if (typeof input.productId !== "string" || !input.productId || typeof input.customerId !== "string" || !input.customerId) return bad("productId oder customerId fehlt");
	if (typeof input.to !== "string" || !ADDRESS.test(input.to.trim())) return bad("Adresse ungültig");
	if (key.length > 200) return bad("Schlüssel zu lang");
	const issues = validateProductMail(mail, "mail");
	if (issues.length) return bad(`${issues[0]!.at}: ${issues[0]!.message}`);
	if (!mail.aktiv) return { status: "inaktiv", key, reason: "Mail ist ausgeschaltet" };
	const trigger = getTrigger(mail.ausloeser)!;
	const problems = checkVars(productMailManifest(trigger), { ...input.vars, produkt: { titel: input.produkt?.titel ?? "", url: input.produkt?.url ?? "" } });
	if (problems.length) return bad(problems[0]!);

	const state = await approvalState(mail, await loadApproval(mail.id, options.kv));
	if (state.state !== "freigegeben") {
		const reason = state.state === "wartet" ? "wartet auf Freigabe (Werbung oder Info)" : "Text nach der Freigabe als Info geändert";
		options.log?.info("Produktmail nicht eingeplant", { mailId: mail.id, reason });
		return { status: "ohne_freigabe", key, reason };
	}
	const werbungErlaubt = input.werbungErlaubt === true;
	if (state.art === "werbung" && !werbungErlaubt) {
		options.log?.info("Produktmail nicht eingeplant", { mailId: mail.id, reason: "keine Werbeerlaubnis" });
		return { status: "ohne_werbeerlaubnis", key, reason: "Werbung, aber für diesen Vorgang keine Werbeerlaubnis" };
	}

	const sendAt = new Date(input.sendAt);
	if (Number.isNaN(sendAt.getTime())) return bad("sendAt ungültig");
	const groups = [...new Set((input.cancelGroups ?? []).filter((g) => typeof g === "string" && g && g.length <= 120))].slice(0, MAX_GROUPS);
	const now = (options.now ?? new Date()).toISOString();
	const entry: QueueEntry = {
		key,
		productId: input.productId,
		collection: input.collection ?? null,
		field: input.field ?? "emails",
		mailId: mail.id,
		trigger: mail.ausloeser,
		customerId: input.customerId,
		to: input.to.trim(),
		anrede: input.anrede ?? null,
		vars: JSON.parse(JSON.stringify(input.vars ?? {})),
		produkt: { titel: String(input.produkt?.titel ?? ""), url: input.produkt?.url },
		snapshot: { titel: mail.titel, du: mail.du, sie: mail.sie },
		sendAt: sendAt.toISOString(),
		plannedAt: sendAt.toISOString(),
		groups,
		status: "geplant",
		attempts: 0,
		claimedAt: null,
		sentAt: null,
		error: null,
		note: null,
		art: state.art,
		werbungErlaubt,
		templateVersion: null,
		layoutVersion: null,
		createdAt: now,
		updatedAt: now,
		purgeAt: null,
	};
	const stores = options.stores ?? (await foreignStores());
	const res = await stores.queue.compareAndSet(key, null, entry);
	if (!res.applied) return { status: "vorhanden", key };
	for (const group of groups) await stores.groups.put(`${group}|${key}`, { group, key });
	options.log?.info("Produktmail eingeplant", { mailId: mail.id, trigger: mail.ausloeser, sendAt: entry.sendAt });
	return { status: "geplant", key, sendAt: entry.sendAt };
}

export interface ScheduleProductMailsInput {
	/** Auslöser, z. B. `commerce.purchase` */
	trigger: string;
	collection?: string;
	field?: string;
	/** Produkte mit dem Wert ihres Felds „E-Mails“ */
	products: Array<{ productId: string; emails: unknown; produkt: { titel: string; url?: string } }>;
	customerId: string;
	to: string;
	anrede?: Anrede;
	vars: Record<string, unknown>;
	/** Zeitpunkt des Ereignisses (Standard: jetzt); die Verzögerung der Mail zählt ab hier */
	at?: Date | string;
	cancelGroups?: string[];
	/** Ab 0.3.1, Standard false; siehe ScheduleMailInput.werbungErlaubt */
	werbungErlaubt?: boolean;
}

/** Alle aktiven Mails der Produkte mit diesem Auslöser einplanen (Verzögerung je Mail) */
export async function scheduleProductMails(input: ScheduleProductMailsInput, options: QueueOptions = {}): Promise<ScheduleResult[]> {
	const at = new Date(input.at ?? options.now ?? new Date()).getTime();
	const out: ScheduleResult[] = [];
	for (const p of input.products ?? []) {
		for (const mail of asProductEmails(p.emails)?.mails ?? []) {
			if (mail?.ausloeser !== input.trigger || !mail.aktiv) continue;
			out.push(
				await scheduleMail(
					{
						productId: p.productId,
						collection: input.collection,
						field: input.field,
						mail,
						customerId: input.customerId,
						to: input.to,
						anrede: input.anrede,
						vars: input.vars,
						produkt: p.produkt,
						sendAt: new Date(at + mail.tage * DAY),
						cancelGroups: input.cancelGroups,
						werbungErlaubt: input.werbungErlaubt,
					},
					options,
				),
			);
		}
	}
	return out;
}

/** Geplante Mails einer Gruppe abbrechen (z. B. bei Erstattung, Widerruf, Kündigung). Gibt die Anzahl zurück. */
export async function cancelMails(input: { group: string; reason?: string }, options: QueueOptions = {}): Promise<number> {
	if (typeof input?.group !== "string" || !input.group) return 0;
	const stores = options.stores ?? (await foreignStores());
	const now = (options.now ?? new Date()).toISOString();
	let cursor: string | undefined;
	let n = 0;
	do {
		const page = await stores.groups.query({ where: { group: input.group }, limit: 100, cursor });
		for (const { data } of page.items) if (await cancelEntry(stores, data.key, input.reason ?? `abgebrochen (${input.group})`, now)) n++;
		cursor = page.hasMore ? page.cursor : undefined;
	} while (cursor);
	if (n) options.log?.info("Produktmails abgebrochen", { group: input.group, count: n });
	return n;
}

/** Status, in denen eine Mail noch rausgehen kann; „fehlgeschlagen“, weil Admins sie erneut einplanen können */
const OPEN_STATUSES: QueueStatus[] = ["geplant", "sendet", "fehlgeschlagen"];

/**
 * Geplante Werbung an eine Adresse stoppen, z. B. nach einem Widerruf der Einwilligung (ab 0.5.13). Mit `group` nur in
 * dieser Gruppe, sonst alles an die Adresse, auch aus anderen Plugins.
 *
 * Ob eine Mail Werbung ist, steht erst beim Versand fest. Deshalb verlieren die Einträge nur ihre Werbeerlaubnis: Mails, die
 * dann als „Info zum Produkt“ freigegeben sind, gehen weiter raus. Der Versandlauf prüft das direkt vor dem Senden noch einmal.
 *
 * Gibt die Anzahl umgestellter Einträge zurück, auch solcher für Info-Mails. Eine Mail, die gleichzeitig eingeplant wird,
 * kann fehlen: Erst den Widerruf speichern, dann stoppen, und nach dem Einplanen die Einwilligung noch einmal prüfen.
 */
export async function stopAdMails(input: { to: string; group?: string }, options: QueueOptions = {}): Promise<number> {
	const normal = (v: unknown) => (typeof v === "string" ? v.trim().toLowerCase() : "");
	const to = normal(input?.to);
	if (!to) throw new Error("stopAdMails: Adresse fehlt");
	// Eine leere Gruppe ist ein Fehler im Aufruf und heißt nicht „alles“
	if (input.group !== undefined && (typeof input.group !== "string" || !input.group)) throw new Error("stopAdMails: Gruppe ungültig");
	const stores = options.stores ?? (await foreignStores());
	const now = (options.now ?? new Date()).toISOString();
	let n = 0;
	const stop = async (key: string, e: QueueEntry | null) => {
		if (!e || e.werbungErlaubt !== true || normal(e.to) !== to) return;
		const r = await stores.queue.updateIf(key, { where: { status: { in: OPEN_STATUSES } }, set: { werbungErlaubt: false, werbungGestopptAt: now, updatedAt: now } });
		if (r.applied) n++;
	};
	let cursor: string | undefined;
	do {
		if (input.group) {
			const page = await stores.groups.query({ where: { group: input.group }, limit: 100, cursor });
			for (const { data } of page.items) await stop(data.key, await stores.queue.get(data.key));
			cursor = page.hasMore ? page.cursor : undefined;
		} else {
			// Nach createdAt, weil es sich nie ändert: Ein Eintrag, der dabei den Status wechselt, geht nicht verloren
			const page = await stores.queue.query({ where: { status: { in: OPEN_STATUSES } }, orderBy: { createdAt: "asc" }, limit: 100, cursor });
			for (const { id, data } of page.items) await stop(id, data);
			cursor = page.hasMore ? page.cursor : undefined;
		}
	} while (cursor);
	if (n) options.log?.info("Werbung in geplanten Produktmails gestoppt", { count: n });
	return n;
}

export const RETENTION_DAYS = 90;

export function purgeAtFrom(nowIso: string): string {
	return new Date(new Date(nowIso).getTime() + RETENTION_DAYS * DAY).toISOString();
}

export async function cancelEntry(stores: QueueStores, key: string, note: string, nowIso: string): Promise<boolean> {
	const res = await stores.queue.updateIf(key, { where: { status: "geplant" }, set: { status: "abgebrochen" as QueueStatus, note: note.slice(0, 200), updatedAt: nowIso, purgeAt: purgeAtFrom(nowIso) } });
	return res.applied;
}

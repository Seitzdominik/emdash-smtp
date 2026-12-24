/**
 * Widerspruchsliste lesen, eintragen (ab 0.5.12) und aufheben (ab 0.5.13). `listOptouts`, `optoutAt`, `optoutHash` und `liftOptout` sind für andere Plugins
 * gedacht (über `emdash-smtp/server`), z. B. damit der Shop einen Widerspruch an seinen Newsletter-Dienst weitergibt.
 *
 * Es gibt nur Prüfwerte, nie Adressen. Der Prüfwert ist ein SHA-256 ohne Schlüssel: Wer eine Adresse kennt, kann ihn
 * nachrechnen. Er ist also personenbezogen und gehört weder ins Log noch zu Dritten.
 */
import type { MailLog } from "../engine/transport";
import { addressHash, type OptOutEntry, type OptOutSource } from "./optout";
import { foreignStores, type Collection, type QueueStores } from "./store";

const LIST_MAX = 100;
const TRIES = 3;
/** Spielraum für ungenaue Uhren; eine Einwilligung weiter in der Zukunft ist ein Fehler im Aufruf */
const CLOCK_SKEW_MS = 60_000;
/**
 * So alt muss ein Eintrag sein, bevor `listOptouts` ihn liefert. Zwei Worker können kurz nacheinander in anderer
 * Reihenfolge speichern, als ihre Zeitstempel sagen; ohne die Pause läge der spätere hinter dem Cursor und fehlte.
 */
export const LIST_DELAY_MS = 60_000;

/**
 * Widerspruch eintragen. Jeder neue zählt mit seinem Zeitpunkt (`at`), der erste bleibt in `firstAt`: Zwischen zwei
 * Widersprüchen kann eine neue Einwilligung liegen.
 *
 * Ausnahme „link“: Das kann auch ein Programm sein, das Links in Mails vorab aufruft. Es überschreibt keinen
 * bestätigten Widerspruch (Abmeldeseite, Ein-Klick, Admin), sondern steht dort nur in `linkAt`, damit `liftOptout` ihn
 * nicht übergeht. Umgekehrt ersetzt ein bestätigter einen Eintrag mit „link“.
 *
 * `existed`: stand schon auf der Liste; `changed`: Eintrag ist neu oder hat einen neuen Zeitpunkt
 */
export async function recordOptout(coll: Collection<OptOutEntry>, hash: string, source: OptOutSource, now = new Date()): Promise<{ existed: boolean; changed: boolean }> {
	const entry = (cur: OptOutEntry | null | undefined): OptOutEntry => ({ at: now.toISOString(), source, firstAt: cur ? (cur.firstAt ?? cur.at) : now.toISOString() });
	if (source !== "link") {
		const cur = await coll.get(hash);
		await coll.put(hash, entry(cur));
		return { existed: Boolean(cur), changed: true };
	}
	for (let i = 0; i < TRIES; i++) {
		const cur = await coll.getVersioned(hash);
		const confirmed = cur && cur.value.source !== "link";
		// Nur schreiben, wenn sich seit dem Lesen nichts geändert hat (sonst ginge ein bestätigter Widerspruch verloren)
		const next = confirmed ? { ...cur.value, linkAt: now.toISOString() } : entry(cur?.value);
		if ((await coll.compareAndSet(hash, cur?.revision ?? null, next)).applied) return { existed: Boolean(cur), changed: !confirmed };
	}
	// Jemand anderes trägt dieselbe Adresse gerade ein
	if (await coll.get(hash)) return { existed: true, changed: false };
	throw new Error("Widerspruch nicht gespeichert");
}

export interface OptoutItem {
	/** Prüfwert der Adresse, siehe `optoutHash`. Personenbezogen: nicht loggen, nicht an Dritte. */
	hash: string;
	/** Zeitpunkt des letzten Widerspruchs (ISO) */
	at: string;
	/**
	 * Herkunft. „link“ ist nicht bestätigt: Ohne `unsubscribePage` meldet schon der Aufruf des Links ab, auch durch ein
	 * Prüfprogramm im Postfach. Bestätigt sind „seite“ (Abmeldeseite), „one-click“ (Mailprogramm) und „admin“.
	 */
	source: OptOutSource;
}

export interface OptoutPage {
	items: OptoutItem[];
	/** Für den nächsten Aufruf als `after` speichern; bleibt ohne neue Einträge gleich, null = noch nie einer */
	cursor: string | null;
	/** Es gibt schon jetzt weitere Einträge */
	hasMore: boolean;
}

interface ReadOptions {
	/** nur für Tests */
	stores?: Pick<QueueStores, "optout">;
	now?: Date;
}

const CURSOR = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z)_([0-9a-f]{64})$/;

/**
 * Widersprüche nach `after`, älteste zuerst, höchstens 100 je Aufruf. Ein neuer Eintrag erscheint nach einer Minute.
 * Widerspricht jemand noch einmal, erscheint die Adresse erneut. Ein entfernter Widerspruch erscheint nicht.
 */
export async function listOptouts(input: { after?: string | null; limit?: number } = {}, options: ReadOptions = {}): Promise<OptoutPage> {
	const after = input.after ? CURSOR.exec(input.after) : null;
	// Laut scheitern: Von vorn zu beginnen oder nichts zu liefern fiele beides nicht auf
	if (input.after && !after) throw new Error("listOptouts: ungültiger Cursor");
	const limit = Math.max(1, Math.min(Math.trunc(Number(input.limit ?? LIST_MAX)) || 1, LIST_MAX));
	const { optout } = options.stores ?? (await foreignStores());
	const until = new Date((options.now ?? new Date()).getTime() - LIST_DELAY_MS).toISOString();
	const items: OptoutItem[] = [];
	let page: string | undefined;
	do {
		// EmDash sortiert bei gleichem Zeitpunkt nach ID, also nach dem Prüfwert
		const res = await optout.query({ where: { at: { ...(after ? { gte: after[1] } : {}), lte: until } }, orderBy: { at: "asc" }, limit: LIST_MAX, ...(page ? { cursor: page } : {}) });
		for (const { id, data } of res.items) if (!after || data.at !== after[1] || id > after[2]!) items.push({ hash: id, at: data.at, source: data.source });
		page = res.hasMore ? res.cursor : undefined;
	} while (page && items.length <= limit);
	const out = items.slice(0, limit);
	const last = out.at(-1);
	return { items: out, cursor: last ? `${last.at}_${last.hash}` : (input.after ?? null), hasMore: items.length > limit };
}

/** Letzter Widerspruch dieser Adresse, null = keiner. Gilt sofort, z. B. als Prüfung direkt vor einer Übergabe. */
export async function optoutAt(address: string, options: Pick<ReadOptions, "stores"> = {}): Promise<Pick<OptoutItem, "at" | "source"> | null> {
	const { optout } = options.stores ?? (await foreignStores());
	const entry = await optout.get(await addressHash(address));
	return entry && { at: entry.at, source: entry.source };
}

/** Prüfwert einer Adresse wie in der Liste (Leerzeichen am Rand weg, kleingeschrieben, SHA-256). Personenbezogen. */
export const optoutHash = (address: string): Promise<string> => addressHash(address);

export interface LiftOptoutResult {
	/** Ein Widerspruch wurde aufgehoben */
	lifted: boolean;
	/** `lifted`: der aufgehobene Widerspruch. Sonst der Widerspruch, der weiter gilt; null = es gab keinen. */
	optout: Pick<OptoutItem, "at" | "source"> | null;
}

/**
 * Widerspruch nach einer neuen, bestätigten Einwilligung aufheben (ab 0.5.13). `consentAt` ist der Zeitpunkt der
 * Bestätigung. Aufgehoben wird nur ein älterer Widerspruch; gleichzeitig oder danach gewinnt immer der Widerspruch.
 *
 * Der Eintrag wird gelöscht: Seinen Zweck, Werbung zu sperren, hat er nicht mehr. Der Nachweis ist die Einwilligung beim
 * aufrufenden Plugin; dort lassen sich `at` und `source` des aufgehobenen Widerspruchs vermerken.
 */
export async function liftOptout(input: { address: string; consentAt: Date | string }, options: Pick<ReadOptions, "stores" | "now"> & { log?: MailLog } = {}): Promise<LiftOptoutResult> {
	if (typeof input?.address !== "string" || !input.address.trim()) throw new Error("liftOptout: Adresse fehlt");
	const consent = input.consentAt ? new Date(input.consentAt).getTime() : Number.NaN;
	if (Number.isNaN(consent)) throw new Error("liftOptout: consentAt ungültig");
	// Sonst würde auch ein Widerspruch aufgehoben, der erst nach der Einwilligung kam
	if (consent > (options.now ?? new Date()).getTime() + CLOCK_SKEW_MS) throw new Error("liftOptout: consentAt liegt in der Zukunft");
	const { optout } = options.stores ?? (await foreignStores());
	const hash = await addressHash(input.address);
	for (let i = 0; i < TRIES; i++) {
		const cur = await optout.getVersioned(hash);
		if (!cur) return { lifted: false, optout: null };
		const { at, source, linkAt } = cur.value;
		// „Nicht älter“ statt „neuer“: Auch ein unlesbarer Zeitpunkt bleibt so ein Widerspruch
		if (!(Date.parse(at) < consent)) return { lifted: false, optout: { at, source } };
		if (linkAt && !(Date.parse(linkAt) < consent)) return { lifted: false, optout: { at: linkAt, source: "link" } };
		// Nur löschen, wenn seit dem Lesen kein neuer Widerspruch kam
		if ((await optout.compareAndDelete(hash, cur.revision)).applied) {
			options.log?.info("Widerspruch nach neuer Einwilligung aufgehoben", { source });
			return { lifted: true, optout: { at, source } };
		}
	}
	throw new Error("liftOptout: Der Eintrag ändert sich gerade, bitte erneut versuchen");
}

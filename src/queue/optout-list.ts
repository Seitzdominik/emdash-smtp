/**
 * Widerspruchsliste lesen und eintragen (ab 0.5.12). `listOptouts`, `optoutAt` und `optoutHash` sind für andere Plugins
 * gedacht (über `emdash-smtp/server`), z. B. damit der Shop einen Widerspruch an seinen Newsletter-Dienst weitergibt.
 *
 * Es gibt nur Prüfwerte, nie Adressen. Der Prüfwert ist ein SHA-256 ohne Schlüssel: Wer eine Adresse kennt, kann ihn
 * nachrechnen. Er ist also personenbezogen und gehört weder ins Log noch zu Dritten.
 */
import { addressHash, type OptOutEntry, type OptOutSource } from "./optout";
import { foreignStores, type Collection, type QueueStores } from "./store";

const LIST_MAX = 100;
const LINK_TRIES = 3;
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
 * bestätigten Widerspruch (Abmeldeseite, Ein-Klick, Admin). Umgekehrt ersetzt ein bestätigter einen Eintrag mit „link“.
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
	for (let i = 0; i < LINK_TRIES; i++) {
		const cur = await coll.getVersioned(hash);
		if (cur && cur.value.source !== "link") return { existed: true, changed: false };
		// Nur schreiben, wenn sich seit dem Lesen nichts geändert hat (sonst ginge ein bestätigter Widerspruch verloren)
		if ((await coll.compareAndSet(hash, cur?.revision ?? null, entry(cur?.value))).applied) return { existed: Boolean(cur), changed: true };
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

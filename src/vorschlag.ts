/**
 * „Vorschlag der KI“ (ab 0.7.0): Schreibt eine KI einen neuen fremden Link, ein fremdes Bild oder Kontodaten in eine Mail,
 * gilt die Fassung erst, wenn ein Mensch sie im Admin übernimmt. Was als neu und fremd zählt, steht in templates/fremd.ts.
 *
 * - Der Vorschlag liegt unter einem eigenen Schlüssel, getrennt von der geltenden Fassung. Der Versand liest ihn nie.
 * - Je Mail und Anrede gibt es höchstens einen; ein neuer ersetzt den alten und bekommt eine neue Kennung.
 * - Übernehmen und Verwerfen (mails.ts) gehen nur im Browser und nur mit der Kennung, die dort angezeigt wird.
 */
import type { PluginContext } from "emdash";
import { gleich } from "./templates/gleich";
import type { Fremd, FremdArt } from "./templates/fremd";
import type { Anrede, MailContent } from "./templates/types";

const PREFIX = "vorschlag:";
const kvKey = (id: string, anrede: Anrede) => `${PREFIX}${id}:${anrede}`;

export interface Vorschlag {
	kennung: string;
	content: MailContent;
	/** Version der Mail, als die KI den Vorschlag gemacht hat (0 = Standardtext) */
	basis: number;
	at: string;
	/** Konto des Tokens */
	by: string | null;
	/** Aus welcher Version wiederhergestellt */
	from?: number;
}

function asVorschlag(value: unknown): Vorschlag | null {
	const v = value as Partial<Vorschlag> | null | undefined;
	return v && typeof v === "object" && typeof v.kennung === "string" && v.kennung && v.content && typeof v.content === "object" ? (v as Vorschlag) : null;
}

/**
 * Der offene Vorschlag, sonst null. Gleicht er schon der geltenden Fassung, ist er erledigt (z. B. übernommen, aber nicht
 * mehr gelöscht) und wird hier aufgeräumt.
 */
export async function offenerVorschlag(ctx: PluginContext, id: string, anrede: Anrede, geltend: MailContent): Promise<{ vorschlag: Vorschlag; revision: string } | null> {
	const key = kvKey(id, anrede);
	const v = await ctx.kv.getVersioned<unknown>(key);
	const vorschlag = asVorschlag(v?.value);
	if (!v || !vorschlag) return null;
	if (!gleich(vorschlag.content, geltend)) return { vorschlag, revision: v.revision };
	await ctx.kv.compareAndDelete(key, v.revision);
	return null;
}

/** Alle gespeicherten Vorschläge, mit einer Abfrage. `offen` gibt den Vorschlag zurück, wenn er noch nicht erledigt ist. */
export async function alleVorschlaege(ctx: PluginContext): Promise<{ anzahl: number; offen(id: string, anrede: Anrede, geltend: MailContent): Vorschlag | null }> {
	const alle = new Map((await ctx.kv.list(PREFIX)).map(({ key, value }) => [key, asVorschlag(value)]));
	return {
		anzahl: alle.size,
		offen(id, anrede, geltend) {
			const v = alle.get(kvKey(id, anrede));
			return v && !gleich(v.content, geltend) ? v : null;
		},
	};
}

/** Ablegen. Derselbe Inhalt noch einmal behält die Kennung, damit eine offene Karte gültig bleibt. */
export async function vorschlagSpeichern(ctx: PluginContext, id: string, anrede: Anrede, neu: Omit<Vorschlag, "kennung" | "at">): Promise<boolean> {
	const key = kvKey(id, anrede);
	const alt = asVorschlag(await ctx.kv.get<unknown>(key));
	if (alt && alt.basis === neu.basis && gleich(alt.content, neu.content)) return false;
	await ctx.kv.set(key, { ...neu, kennung: crypto.randomUUID(), at: new Date().toISOString() } satisfies Vorschlag);
	return true;
}

/** Löschen, aber nur genau den gelesenen Stand */
export async function vorschlagLoeschen(ctx: PluginContext, id: string, anrede: Anrede, revision: string): Promise<boolean> {
	return (await ctx.kv.compareAndDelete(kvKey(id, anrede), revision)).applied;
}

const NAMEN: Record<FremdArt, [eins: string, mehr: string]> = {
	link: ["fremder Link", "fremde Links"],
	bild: ["fremdes Bild", "fremde Bilder"],
	mail: ["E-Mail-Adresse", "E-Mail-Adressen"],
	telefon: ["Telefonnummer", "Telefonnummern"],
	konto: ["Bankverbindung", "Bankverbindungen"],
};

/** „2 fremde Links, 1 Bankverbindung“, ohne die Ziele selbst (fürs Protokoll und die Antwort an die KI) */
export function zaehlen(neu: readonly Fremd[]): string {
	return (Object.keys(NAMEN) as FremdArt[])
		.map((art) => [art, neu.filter((f) => f.art === art).length] as const)
		.filter(([, n]) => n > 0)
		.map(([art, n]) => `${n} ${NAMEN[art][n === 1 ? 0 : 1]}`)
		.join(", ");
}

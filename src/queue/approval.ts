/**
 * Freigabe einer Produktmail durch einen Admin (ab 0.3.0): „Info zum Produkt“ oder „Werbung“.
 *
 * Liegt als Plugin-Einstellung `freigabe:<mailId>` in emdash-smtp, nicht im Produktfeld (das dürfen
 * Redakteur:innen ändern). „Info“ gilt nur für genau den freigegebenen Text (Prüfsumme): Ändert sich der Text, wartet
 * die Mail wieder auf Freigabe, weil aus einer Info sonst unbemerkt Werbung werden könnte. „Werbung“ bleibt bei
 * Textänderungen gültig, denn sie bekommt immer Abmeldelink und Widerspruchsprüfung.
 */
import { PLUGIN_ID } from "../meta";
import { productMailHash, type ProductMail } from "../templates/product";

export const APPROVAL_PREFIX = "freigabe:";
export const kvApprovalKey = (mailId: string) => `settings:${APPROVAL_PREFIX}${mailId}`;

export type MailArt = "info" | "werbung";

export interface Approval {
	art: MailArt;
	/** Prüfsumme der Texte bei der Freigabe */
	hash: string;
	by: string;
	at: string;
}

export type ApprovalState = { state: "freigegeben"; art: MailArt; by: string; at: string } | { state: "wartet" } | { state: "geaendert"; art: MailArt; by: string; at: string };

export function asApproval(v: unknown): Approval | null {
	const a = v as Approval | null;
	return a && (a.art === "info" || a.art === "werbung") && typeof a.hash === "string" ? a : null;
}

export async function approvalState(mail: Pick<ProductMail, "du" | "sie">, approval: Approval | null): Promise<ApprovalState> {
	if (!approval) return { state: "wartet" };
	if (approval.art === "werbung") return { state: "freigegeben", art: "werbung", by: approval.by, at: approval.at };
	return (await productMailHash(mail)) === approval.hash ? { state: "freigegeben", art: approval.art, by: approval.by, at: approval.at } : { state: "geaendert", art: approval.art, by: approval.by, at: approval.at };
}

/** Freigabe lesen: im eigenen Kontext über kv, aus anderen Plugins über getPluginSetting */
export async function loadApproval(mailId: string, kv?: { get<T>(key: string): Promise<T | null> }): Promise<Approval | null> {
	if (kv) return asApproval(await kv.get<unknown>(kvApprovalKey(mailId)));
	const { getPluginSetting } = await import("emdash");
	return asApproval(await getPluginSetting<unknown>(PLUGIN_ID, `${APPROVAL_PREFIX}${mailId}`));
}

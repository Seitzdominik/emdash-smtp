/**
 * Widerspruchsliste (ab 0.3.0, § 7 Abs. 3 UWG): Adressen, an die keine Werbemail mehr geht.
 *
 * Gespeichert wird nur der SHA-256 der kleingeschriebenen Adresse (Speicher „optout“, ID = Hash). Der Abmeldelink
 * trägt ebenfalls nur diesen Hash, signiert mit HMAC (Schlüssel per HKDF aus EMDASH_ENCRYPTION_KEY, eigener Zweck).
 * So steht nie eine Adresse in einer URL oder im Log.
 */
import { readEncryptionKey } from "emdash-secrets";
import { PLUGIN_ID } from "../meta";

export const UNSUBSCRIBE_ROUTE = "unsubscribe";
const HKDF_SALT = "emdash-smtp";
const HKDF_PURPOSE = "unsubscribe:hmac";
const SIG_BYTES = 16;

export interface OptOutEntry {
	at: string;
	/** "link" (Abmeldelink), "one-click" (Mailprogramm), "admin" */
	source: "link" | "one-click" | "seite" | "admin";
}

export async function addressHash(address: string): Promise<string> {
	const bytes = new TextEncoder().encode(address.trim().toLowerCase());
	const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
	return [...digest].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

let keyCache: { secret: string; key: CryptoKey } | null = null;

async function hmacKey(secretOverride?: string): Promise<CryptoKey> {
	const secret = secretOverride ?? (await readEncryptionKey());
	if (!secret) throw new Error("EMDASH_ENCRYPTION_KEY fehlt (für den Abmeldelink nötig)");
	if (keyCache?.secret === secret) return keyCache.key;
	const enc = new TextEncoder();
	const ikm = await crypto.subtle.importKey("raw", enc.encode(secret), "HKDF", false, ["deriveBits"]);
	const bits = await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: enc.encode(HKDF_SALT), info: enc.encode(HKDF_PURPOSE) }, ikm, 256);
	const key = await crypto.subtle.importKey("raw", bits, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
	keyCache = { secret, key };
	return key;
}

async function sign(hash: string, secret?: string): Promise<string> {
	const sig = new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(secret), new TextEncoder().encode(`optout:${hash}`)));
	return b64url(sig.slice(0, SIG_BYTES));
}

/** Token für den Abmeldelink: `<hash>.<signatur>` */
export async function unsubscribeToken(address: string, secret?: string): Promise<string> {
	const hash = await addressHash(address);
	return `${hash}.${await sign(hash, secret)}`;
}

/** Token prüfen; gibt den Hash zurück oder null (Vergleich in konstanter Zeit) */
export async function verifyUnsubscribeToken(token: unknown, secret?: string): Promise<string | null> {
	if (typeof token !== "string" || token.length > 200) return null;
	const m = /^([0-9a-f]{64})\.([A-Za-z0-9_-]{10,40})$/.exec(token);
	if (!m) return null;
	const expected = await sign(m[1]!, secret);
	if (expected.length !== m[2]!.length) return null;
	let diff = 0;
	for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ m[2]!.charCodeAt(i);
	return diff === 0 ? m[1]! : null;
}

export function unsubscribeUrl(origin: string, token: string): string {
	return `${origin.replace(/\/+$/, "")}/_emdash/api/plugins/${PLUGIN_ID}/${UNSUBSCRIBE_ROUTE}?t=${encodeURIComponent(token)}`;
}

/** Text für Fußzeile (§ 7 Abs. 3 Nr. 4 UWG). Wortlaut prüft Dominik rechtlich. */
/**
 * Abmeldeseite der Website (ab 0.3.2, Option `unsubscribePage`): nur ein Pfad auf derselben Website, mit führendem
 * „/“, ohne „//“, ohne Query oder Fragment, ohne „..“. Ungültig → null (dann meldet der Link wie bisher direkt ab).
 */
export function validUnsubscribePage(value: unknown): string | null {
	if (typeof value !== "string" || value.length < 2 || value.length > 200) return null;
	if (!value.startsWith("/") || value.startsWith("//") || /[?#\\\s]/.test(value)) return null;
	if (!/^\/[A-Za-z0-9\-._~/%]*$/.test(value)) return null;
	if (value.split("/").some((seg) => seg === ".." || seg === ".")) return null;
	return value;
}

export function unsubscribeNotice(anrede: "du" | "sie") {
	return anrede === "sie"
		? { text: "Sie können der Verwendung Ihrer E-Mail-Adresse für Werbung jederzeit widersprechen, ohne dass dafür andere als die Übermittlungskosten nach den Basistarifen entstehen.", linkText: "Keine Werbung mehr erhalten" }
		: { text: "Du kannst der Verwendung deiner E-Mail-Adresse für Werbung jederzeit widersprechen, ohne dass dafür andere als die Übermittlungskosten nach den Basistarifen entstehen.", linkText: "Keine Werbung mehr erhalten" };
}

/**
 * Widerspruchsliste (ab 0.3.0, § 7 Abs. 3 UWG): Adressen, an die keine Werbemail mehr geht.
 *
 * Gespeichert wird nur der SHA-256 der kleingeschriebenen Adresse (Speicher „optout“, ID = Hash). Der Abmeldelink
 * trägt ebenfalls nur diesen Hash, signiert mit HMAC (Schlüssel per HKDF aus EMDASH_ENCRYPTION_KEY, eigener Zweck).
 * Ab 0.5.7 mit Schlüsselliste wie EmDash: signiert wird mit dem ersten Schlüssel, geprüft gegen alle (und den Rohwert
 * einer schon früher gesetzten Liste). Links in verschickten Mails bleiben so nach einem Schlüsselwechsel gültig.
 * So steht nie eine Adresse in einer URL oder im Log.
 */
import { parseEncryptionKeys, readEncryptionKey } from "emdash-secrets";
import { isEmail } from "../engine/config";
import { SmtpError } from "../engine/errors";
import { PLUGIN_ID } from "../meta";

export const UNSUBSCRIBE_ROUTE = "unsubscribe";
const HKDF_SALT = "emdash-smtp";
const HKDF_PURPOSE = "unsubscribe:hmac";
const SIG_BYTES = 16;

/** "link" (Aufruf des Abmeldelinks, unbestätigt), "one-click" (Mailprogramm), "seite" (Abmeldeseite), "admin" */
export type OptOutSource = "link" | "one-click" | "seite" | "admin";

export interface OptOutEntry {
	/** Letzter Widerspruch */
	at: string;
	source: OptOutSource;
	/** Erster Widerspruch (ab 0.5.12); fehlt bei älteren Einträgen, dann gilt `at` */
	firstAt?: string;
	/** Späterer Aufruf des Abmeldelinks, der einen bestätigten Eintrag nicht ersetzt (ab 0.5.13, für `liftOptout`) */
	linkAt?: string;
}

export async function sha256Hex(text: string): Promise<string> {
	const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
	return [...digest].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const addressHash = (address: string): Promise<string> => sha256Hex(address.trim().toLowerCase());

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

const keyCache = new Map<string, Promise<CryptoKey>>();

function hmacKeyFor(secret: string): Promise<CryptoKey> {
	let k = keyCache.get(secret);
	if (!k) {
		k = (async () => {
			const enc = new TextEncoder();
			const ikm = await crypto.subtle.importKey("raw", enc.encode(secret), "HKDF", false, ["deriveBits"]);
			const bits = await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: enc.encode(HKDF_SALT), info: enc.encode(HKDF_PURPOSE) }, ikm, 256);
			return crypto.subtle.importKey("raw", bits, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
		})();
		k.catch(() => keyCache.delete(secret));
		keyCache.set(secret, k);
	}
	return k;
}

/** Schlüssel aus EMDASH_ENCRYPTION_KEY (oder Test-Wert): erster signiert, alle prüfen */
async function hmacSecrets(secretOverride?: string): Promise<{ signWith: string; verifyWith: string[] }> {
	const raw = secretOverride ?? (await readEncryptionKey());
	const parsed = parseEncryptionKeys(raw);
	if (!parsed) throw new Error("EMDASH_ENCRYPTION_KEY fehlt (für den Abmeldelink nötig)");
	return { signWith: parsed.keys[0]!, verifyWith: parsed.legacy ? [...parsed.keys, parsed.legacy] : parsed.keys };
}

async function signWith(secret: string, hash: string): Promise<string> {
	const sig = new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKeyFor(secret), new TextEncoder().encode(`optout:${hash}`)));
	return b64url(sig.slice(0, SIG_BYTES));
}

async function sign(hash: string, secret?: string): Promise<string> {
	return signWith((await hmacSecrets(secret)).signWith, hash);
}

function sameText(a: string, b: string): boolean {
	if (a.length !== b.length) return false;
	let diff = 0;
	for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
	return diff === 0;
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
	let ok = false;
	// Alle Schlüssel prüfen (kein frühes Ende), damit die Laufzeit nicht verrät, welcher passt
	for (const s of (await hmacSecrets(secret)).verifyWith) ok = sameText(await signWith(s, m[1]!), m[2]!) || ok;
	return ok ? m[1]! : null;
}

export function unsubscribeUrl(origin: string, token: string): string {
	return `${origin.replace(/\/+$/, "")}/_emdash/api/plugins/${PLUGIN_ID}/${UNSUBSCRIBE_ROUTE}?t=${encodeURIComponent(token)}`;
}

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

let activePage: string | null = null;

/** Option beim Start übernehmen (createPlugin); ungültig oder ohne Angabe → null */
export function registerUnsubscribePage(value: unknown): string | null {
	activePage = validUnsubscribePage(value);
	return activePage;
}

/**
 * Eingestellte Abmeldeseite, z. B. „/abmelden“ (ab 0.5.12, für andere Plugins). null = keine oder ungültige Angabe:
 * Dann meldet schon der Aufruf des Links ab, und Widersprüche tragen die unbestätigte Herkunft „link“. Erst zur
 * Laufzeit aufrufen (Route, Hook, Cron), beim Laden der Module steht der Wert noch nicht fest. Ob es die Seite auf der
 * Website wirklich gibt, ist damit nicht geprüft.
 */
export const unsubscribePage = (): string | null => activePage;

/**
 * Hinweis auf das Widerspruchsrecht und Text des Abmeldelinks (§ 7 Abs. 3 Nr. 4 UWG), für andere Plugins ab 0.8.0: So ist der
 * Wortlaut in jeder Mail gleich. Den Wortlaut prüft Dominik rechtlich.
 */
export function unsubscribeNotice(anrede: "du" | "sie"): { text: string; linkText: string } {
	return anrede === "sie"
		? { text: "Sie können der Verwendung Ihrer E-Mail-Adresse für Werbung jederzeit widersprechen, ohne dass dafür andere als die Übermittlungskosten nach den Basistarifen entstehen.", linkText: "Keine Werbung mehr erhalten" }
		: { text: "Du kannst der Verwendung deiner E-Mail-Adresse für Werbung jederzeit widersprechen, ohne dass dafür andere als die Übermittlungskosten nach den Basistarifen entstehen.", linkText: "Keine Werbung mehr erhalten" };
}

/**
 * Was jede Werbemail braucht: Hinweis und Abmeldelink für die Fußzeile, dazu die Kopfzeilen für die Ein-Klick-Abmeldung im
 * Mailprogramm. Gemeinsam für Warteschlange und `sendTemplate({ werbung: true })`. Ohne Website-Adresse ein Fehler.
 */
export function adParts(origin: string | null | undefined, token: string, anrede: "du" | "sie") {
	if (!origin || !/^https?:\/\/[^\s<>"]+$/i.test(origin) || !URL.canParse(origin)) throw new SmtpError("config", "Website-Adresse fehlt", "Für den Abmeldelink braucht die Website eine Adresse (Einstellungen › Website-URL).");
	const url = unsubscribeUrl(origin, token);
	return {
		unsubscribe: { ...unsubscribeNotice(anrede), url },
		headers: { "List-Unsubscribe": `<${url}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
	};
}

/**
 * Abmeldelink für eine Adresse (ab 0.8.0, für andere Plugins), z. B. für einen Werbeabschnitt in einer Mail, die sonst keine
 * Werbung ist. null = kein Link möglich: keine gültige Adresse, keine Website-URL oder kein EMDASH_ENCRYPTION_KEY. Dann gehört
 * auch die Werbung nicht in die Mail.
 *
 * Der Link gehört zu genau dieser Person: nur in eine Mail an genau diese Adresse einsetzen, nie protokollieren, nicht auf
 * einer Seite zeigen. Widerspruch und Einwilligung prüft das aufrufende Plugin (`optoutAt`).
 */
export async function unsubscribeLink(address: string, options: { /** Ohne Angabe die Website-URL aus EmDash */ origin?: string | null } = {}): Promise<string | null> {
	if (typeof address !== "string" || !isEmail(address.trim())) return null;
	const { siteOrigin } = await import("../templates/brand");
	const origin = await siteOrigin(options.origin);
	if (!origin) return null;
	try {
		return unsubscribeUrl(origin, await unsubscribeToken(address));
	} catch {
		return null;
	}
}

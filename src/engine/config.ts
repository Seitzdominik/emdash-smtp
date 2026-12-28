/**
 * Zugangsdaten: Eingabe im Admin (verschlüsseltes Passwort) oder Rückfall auf die SMTP_*-Secrets.
 *
 * Regel: Die Angaben im Admin gelten nur, wenn sie vollständig sind (Server, Benutzer, Passwort). Sonst gelten die
 * Secrets komplett; Feld für Feld gemischt wird nie. Lässt sich ein Passwort im Admin nicht entschlüsseln
 * (EMDASH_ENCRYPTION_KEY fehlt oder wurde gewechselt), gibt es bewusst keinen Rückfall: Versand schlägt fehl und
 * der Admin zeigt „Passwort bitte neu eintragen“.
 *
 * Das Passwort ist an Server und Benutzer gebunden (Kontext der Verschlüsselung). Wer nur den Server in der
 * Datenbank ändert, bekommt kein lesbares Passwort, das an einen fremden Server ginge.
 */
import { createSecretBox, isSealed, type SecretBox } from "emdash-secrets";
import { CRYPTO_PURPOSE, CRYPTO_SALT } from "../meta";
import { PORTS, type Port } from "./presets";

/** Gespeicherte Angaben aus dem Admin (Plugin-Einstellung „smtp“). Das Passwort nur verschlüsselt. */
export interface StoredSmtp {
	v: 1;
	host: string;
	port: Port;
	user: string;
	/** Absenderadresse; leer = Benutzer, wenn der eine Adresse ist */
	from: string;
	fromName: string;
	replyTo: string;
	/** v1.<kennung>.<iv>.<daten> (emdash-secrets) oder null */
	password: string | null;
	passwordSetAt: string | null;
	updatedAt: string;
	updatedBy: string | null;
}

/** Fertige Verbindungsdaten mit Klartext-Passwort. Verlässt nie den Worker. */
export interface SmtpConfig {
	host: string;
	port: number;
	user: string;
	pass: string;
	from: string;
	fromName: string;
	replyTo: string;
}

export type Source = "admin" | "secrets";
export type Problem = "password_unreadable" | "no_encryption_key";
export type PasswordState = "set" | "unset" | "unreadable";

export interface Resolved {
	source: Source | null;
	config: SmtpConfig | null;
	problem: Problem | null;
}

export type Env = (name: string) => Promise<string | undefined>;

export const SECRET_NAMES = ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS", "SMTP_FROM", "SMTP_FROM_NAME"] as const;

// ------------------------------------------------------------------ Prüfung

/** Vor dem @ alles, was RFC 5321 ohne Anführungszeichen erlaubt, auch den Apostroph (o'neil@…). Steuerzeichen nie: Die Adresse steht in Kopfzeilen und SMTP-Befehlen. */
const EMAIL = /^[^\s@<>",;:()\u0000-\u001f\u007f]+@[^\s@<>"',;:()\u0000-\u001f\u007f]+\.[^\s@<>"',;:()\u0000-\u001f\u007f]+$/;
const HOST = /^(?=.{1,253}$)(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))+$/;
const CONTROL = /[\u0000-\u001f\u007f]/;

export function isEmail(value: string): boolean {
	return value.length <= 254 && EMAIL.test(value);
}

export function isHost(value: string): boolean {
	return HOST.test(value);
}

/** Eingabe aus dem Admin-Formular. password: undefined/leer = gespeichertes behalten. */
export interface SmtpInput {
	host: string;
	port: number;
	user: string;
	from: string;
	fromName: string;
	replyTo: string;
	password?: string;
}

export type FieldKey = keyof SmtpInput;
export interface FieldIssue {
	field: FieldKey;
	message: string;
}

export const FIELD_LABELS: Record<FieldKey, string> = {
	host: "Server",
	port: "Port",
	user: "Benutzer",
	password: "Passwort",
	from: "Absender",
	fromName: "Anzeigename",
	replyTo: "Antwort-Adresse",
};

function str(v: unknown): string {
	return typeof v === "string" ? v.trim() : "";
}

/** Eingabe bereinigen und prüfen. Gibt die Probleme je Feld zurück (leer = in Ordnung). */
export function normalizeInput(raw: unknown): { input: SmtpInput; issues: FieldIssue[] } {
	const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
	const input: SmtpInput = {
		host: str(r.host).toLowerCase().replace(/\.$/, ""),
		port: typeof r.port === "number" ? r.port : Number(str(r.port)),
		user: str(r.user),
		from: str(r.from).toLowerCase(),
		fromName: str(r.fromName),
		replyTo: str(r.replyTo).toLowerCase(),
		password: typeof r.password === "string" && r.password !== "" ? r.password : undefined,
	};
	const issues: FieldIssue[] = [];
	if (!input.host) issues.push({ field: "host", message: "Bitte den SMTP-Server eintragen, z. B. smtp.ionos.de." });
	else if (!isHost(input.host)) issues.push({ field: "host", message: "Das ist kein gültiger Servername (nur Name, ohne https:// und ohne Port)." });
	if (!PORTS.includes(input.port as Port)) issues.push({ field: "port", message: "Port 465 (SSL/TLS) oder 587 (STARTTLS) wählen. Port 25 ist bei Cloudflare gesperrt." });
	if (!input.user) issues.push({ field: "user", message: "Bitte den Benutzernamen eintragen (meist die E-Mail-Adresse)." });
	else if (input.user.length > 254 || CONTROL.test(input.user)) issues.push({ field: "user", message: "Der Benutzername ist ungültig." });
	if (!input.from && !isEmail(input.user.toLowerCase())) issues.push({ field: "from", message: "Bitte eine Absenderadresse eintragen." });
	else if (input.from && !isEmail(input.from)) issues.push({ field: "from", message: "Die Absenderadresse ist ungültig." });
	if (input.fromName.length > 100 || CONTROL.test(input.fromName)) issues.push({ field: "fromName", message: "Der Anzeigename ist zu lang oder enthält Steuerzeichen." });
	if (input.replyTo && !isEmail(input.replyTo)) issues.push({ field: "replyTo", message: "Die Antwort-Adresse ist ungültig." });
	if (input.password !== undefined && (input.password.length > 512 || /[\r\n\u0000]/.test(input.password))) {
		issues.push({ field: "password", message: "Das Passwort ist zu lang oder enthält einen Zeilenumbruch." });
	}
	return { input, issues };
}

// ------------------------------------------------------------------ Verschlüsselung

export function passwordContext(host: string, user: string): string {
	return `${CRYPTO_PURPOSE}|${host.toLowerCase()}|${user}`;
}

export function secretBox(encryptionKey: string): SecretBox {
	return createSecretBox({ secret: encryptionKey, salt: CRYPTO_SALT, purpose: CRYPTO_PURPOSE });
}

export async function sealPassword(encryptionKey: string, host: string, user: string, password: string): Promise<string> {
	return secretBox(encryptionKey).seal(password, passwordContext(host, user));
}

/** Wirft SecretUnreadableError (emdash-secrets), wenn nicht lesbar. */
export async function openPassword(encryptionKey: string, stored: StoredSmtp): Promise<string> {
	if (!stored.password) throw new Error("kein Passwort gespeichert");
	return secretBox(encryptionKey).open(stored.password, passwordContext(stored.host, stored.user));
}

/** Gespeicherten Wert prüfen (alte oder kaputte Einträge zählen als nicht vorhanden). */
export function asStored(value: unknown): StoredSmtp | null {
	if (!value || typeof value !== "object") return null;
	const v = value as Partial<StoredSmtp>;
	if (v.v !== 1 || typeof v.host !== "string" || typeof v.user !== "string") return null;
	return {
		v: 1,
		host: v.host,
		port: PORTS.includes(v.port as Port) ? (v.port as Port) : 465,
		user: v.user,
		from: typeof v.from === "string" ? v.from : "",
		fromName: typeof v.fromName === "string" ? v.fromName : "",
		replyTo: typeof v.replyTo === "string" ? v.replyTo : "",
		password: isSealed(v.password) ? v.password : null,
		passwordSetAt: typeof v.passwordSetAt === "string" ? v.passwordSetAt : null,
		updatedAt: typeof v.updatedAt === "string" ? v.updatedAt : "",
		updatedBy: typeof v.updatedBy === "string" ? v.updatedBy : null,
	};
}

export function isAdminComplete(stored: StoredSmtp | null): stored is StoredSmtp & { password: string } {
	return Boolean(stored && stored.host && stored.user && stored.password);
}

// ------------------------------------------------------------------ Quelle bestimmen

export async function readSecrets(env: Env): Promise<SmtpConfig | null> {
	const [host, port, user, pass, from, fromName] = await Promise.all(SECRET_NAMES.map((n) => env(n)));
	if (!host || !user || !pass) return null;
	return {
		host: host.trim(),
		port: Number(port || 465),
		user: user.trim(),
		pass,
		from: (from || user).trim(),
		fromName: (fromName || "").trim(),
		replyTo: "",
	};
}

/** Welche Secrets sind gesetzt (nur ja/nein, ohne Werte). */
export async function secretsPresence(env: Env): Promise<Record<(typeof SECRET_NAMES)[number], boolean>> {
	const values = await Promise.all(SECRET_NAMES.map((n) => env(n)));
	return Object.fromEntries(SECRET_NAMES.map((n, i) => [n, Boolean(values[i])])) as Record<(typeof SECRET_NAMES)[number], boolean>;
}

export function adminConfig(stored: StoredSmtp, pass: string): SmtpConfig {
	return {
		host: stored.host,
		port: stored.port,
		user: stored.user,
		pass,
		from: stored.from || stored.user,
		fromName: stored.fromName,
		replyTo: stored.replyTo,
	};
}

/** Aktive Zugangsdaten: Admin (vollständig) vor Secrets. */
export async function resolveConfig(stored: StoredSmtp | null, env: Env): Promise<Resolved> {
	if (isAdminComplete(stored)) {
		const key = await env("EMDASH_ENCRYPTION_KEY");
		if (!key) return { source: "admin", config: null, problem: "no_encryption_key" };
		try {
			return { source: "admin", config: adminConfig(stored, await openPassword(key, stored)), problem: null };
		} catch {
			return { source: "admin", config: null, problem: "password_unreadable" };
		}
	}
	const secrets = await readSecrets(env);
	return secrets ? { source: "secrets", config: secrets, problem: null } : { source: null, config: null, problem: null };
}

/**
 * Ist das gespeicherte Passwort lesbar, aber mit einem älteren Schlüssel aus EMDASH_ENCRYPTION_KEY verschlüsselt?
 * Dann vor dem Entfernen des alten Schlüssels neu eintragen. Nie automatisch neu verschlüsseln (ab 0.5.7).
 */
export async function passwordOnOldKey(stored: StoredSmtp | null, env: Env): Promise<boolean> {
	if (!stored?.password) return false;
	const key = await env("EMDASH_ENCRYPTION_KEY");
	if (!key) return false;
	try {
		const box = secretBox(key);
		return (await box.isOwn(stored.password)) && !(await box.isPrimary(stored.password));
	} catch {
		return false;
	}
}

/** Zustand des Passworts für den Admin (nie der Wert, auch nicht verschlüsselt). */
export async function passwordState(stored: StoredSmtp | null, env: Env): Promise<PasswordState> {
	if (!stored?.password) return "unset";
	const key = await env("EMDASH_ENCRYPTION_KEY");
	if (!key) return "unreadable";
	try {
		await openPassword(key, stored);
		return "set";
	} catch {
		return "unreadable";
	}
}

// ------------------------------------------------------------------ Speichern

export interface SaveDeps {
	env: Env;
	now: () => Date;
	by: string | null;
}

export type BuildResult =
	| { ok: true; stored: StoredSmtp; changed: FieldKey[] }
	| { ok: false; error: "INVALID"; issues: FieldIssue[] }
	| { ok: false; error: "NO_ENCRYPTION_KEY" | "PASSWORD_UNREADABLE" | "PASSWORD_REQUIRED"; message: string };

const COMPARED: FieldKey[] = ["host", "port", "user", "from", "fromName", "replyTo"];

/**
 * Neuen gespeicherten Stand bauen. Ohne neues Passwort bleibt das alte, solange Server und Benutzer gleich bleiben;
 * ändern sie sich, muss das Passwort neu eingetragen werden (ab 0.5.6, kein Umschlüsseln des alten).
 */
export async function buildStored(raw: unknown, previous: StoredSmtp | null, deps: SaveDeps): Promise<BuildResult> {
	const { input, issues } = normalizeInput(raw);
	if (issues.length) return { ok: false, error: "INVALID", issues };
	const key = await deps.env("EMDASH_ENCRYPTION_KEY");
	const needsKey = input.password !== undefined || Boolean(previous?.password);
	if (needsKey && !key) {
		return { ok: false, error: "NO_ENCRYPTION_KEY", message: "EMDASH_ENCRYPTION_KEY fehlt. Ohne ihn lässt sich das Passwort nicht sicher speichern (Secret setzen, siehe EINBAU.md)." };
	}
	const at = deps.now().toISOString();
	let password: string | null = null;
	let passwordSetAt: string | null = previous?.passwordSetAt ?? null;
	if (input.password !== undefined) {
		password = await sealPassword(key!, input.host, input.user, input.password);
		passwordSetAt = at;
	} else if (previous?.password) {
		const sameContext = previous.host === input.host && previous.user === input.user;
		if (sameContext) {
			// Lesbar? Sonst nicht still einen unlesbaren Wert weitertragen.
			try {
				await openPassword(key!, previous);
				password = previous.password;
			} catch {
				return { ok: false, error: "PASSWORD_UNREADABLE", message: "Das gespeicherte Passwort lässt sich nicht mehr lesen. Bitte neu eintragen." };
			}
		} else {
			// Ab 0.5.6 (S-3): nie das gespeicherte Passwort an einen anderen Server oder Benutzer weitergeben
			return { ok: false, error: "PASSWORD_REQUIRED", message: "Server oder Benutzer geändert: Bitte das Passwort neu eintragen. Das gespeicherte Passwort geht nicht an einen anderen Server oder Benutzer." };
		}
	} else {
		return { ok: false, error: "PASSWORD_REQUIRED", message: "Bitte das Passwort eintragen." };
	}
	const stored: StoredSmtp = {
		v: 1,
		host: input.host,
		port: input.port as Port,
		user: input.user,
		from: input.from,
		fromName: input.fromName,
		replyTo: input.replyTo,
		password,
		passwordSetAt,
		updatedAt: at,
		updatedBy: deps.by,
	};
	const changed: FieldKey[] = previous ? COMPARED.filter((k) => String(previous[k as keyof StoredSmtp]) !== String(stored[k as keyof StoredSmtp])) : [...COMPARED].filter((k) => String(stored[k as keyof StoredSmtp]) !== "");
	if (input.password !== undefined) changed.push("password");
	return { ok: true, stored, changed };
}

// ------------------------------------------------------------------ Sicht für den Admin

/** Was der Admin über die Angaben im Admin erfährt: alles außer dem Passwort, das nur als Zustand. */
export interface AdminSmtpView {
	host: string;
	port: Port;
	user: string;
	from: string;
	fromName: string;
	replyTo: string;
	password: PasswordState;
	/** Lesbar, aber mit einem älteren Schlüssel der Liste verschlüsselt: neu eintragen (ab 0.5.7) */
	passwordOldKey: boolean;
	passwordSetAt: string | null;
	updatedAt: string;
	updatedBy: string | null;
}

/** Was der Admin über die Secrets erfährt: Server, Port, Benutzer, Absender; das Passwort nur „gesetzt“. */
export interface SecretsView {
	present: Record<(typeof SECRET_NAMES)[number], boolean>;
	complete: boolean;
	host: string | null;
	port: number | null;
	user: string | null;
	from: string | null;
	fromName: string | null;
}

export async function adminView(stored: StoredSmtp | null, env: Env): Promise<AdminSmtpView | null> {
	if (!stored) return null;
	return {
		host: stored.host,
		port: stored.port,
		user: stored.user,
		from: stored.from,
		fromName: stored.fromName,
		replyTo: stored.replyTo,
		password: await passwordState(stored, env),
		passwordOldKey: await passwordOnOldKey(stored, env),
		passwordSetAt: stored.passwordSetAt,
		updatedAt: stored.updatedAt,
		updatedBy: stored.updatedBy,
	};
}

export async function secretsView(env: Env): Promise<SecretsView> {
	const [present, cfg] = await Promise.all([secretsPresence(env), readSecrets(env)]);
	return {
		present,
		complete: Boolean(cfg),
		host: cfg?.host ?? null,
		port: cfg?.port ?? null,
		user: cfg?.user ?? null,
		from: cfg?.from ?? null,
		fromName: cfg?.fromName || null,
	};
}

/**
 * SMTP-Fehler verständlich machen. worker-mailer wirft Texte wie „Invalid MAIL FROM: <a@b> 553 …“ oder
 * „Failed to login authentication: 535 …“; daraus wird eine Art (für die Anzeige) und eine kurze Server-Antwort
 * ohne Adressen (für Admin und Log).
 */

export type SmtpErrorKind = "auth" | "connection" | "sender" | "recipient" | "message" | "config" | "template" | "unknown";

export const KIND_MESSAGES: Record<SmtpErrorKind, string> = {
	auth: "Anmeldung fehlgeschlagen: Der Server lehnt Benutzer oder Passwort ab. Viele Anbieter verlangen ein App-Passwort oder einen SMTP-Token statt des normalen Passworts.",
	connection: "Keine Verbindung zum Mailserver: Server und Port prüfen (465 = SSL/TLS, 587 = STARTTLS). Port 25 ist bei Cloudflare gesperrt.",
	sender: "Absender nicht erlaubt: Der Server lehnt die Absenderadresse ab. Sie muss zum Postfach gehören oder dort als Alias freigegeben sein.",
	recipient: "Empfänger abgelehnt: Der Server nimmt die Empfängeradresse nicht an.",
	message: "Die Mail wurde abgelehnt (Inhalt oder Größe). Details in der Antwort des Servers.",
	config: "SMTP ist nicht eingerichtet.",
	template: "Die Mail-Vorlage passt nicht zu den übergebenen Daten.",
	unknown: "Versand fehlgeschlagen.",
};

/**
 * - before: sicher nicht angenommen. Der Fehler lag vor der Übergabe der Mail, oder der Server hat sie nach dem Inhalt nur
 *   vorübergehend abgelehnt (4xx, ab 0.6.6). Nur dann darf automatisch wiederholt werden.
 * - refused: Inhalt übertragen, der Server hat ihn endgültig abgelehnt (5xx). Kam nicht an.
 * - unclear: Die Mail kann angekommen sein (z. B. Zeitüberschreitung nach der Übertragung).
 */
export type Handover = "before" | "refused" | "unclear";

/** Ablehnung nach dem Übertragen des Inhalts, wie worker-mailer sie meldet: vorübergehend (4xx) oder endgültig (5xx) */
const TEMPORARY = /^Failed send email body: 4\d\d/;
/** Vorübergehende Absage (4xx) beim Verbinden oder nach dem Inhalt: Der Server ist erreichbar, will aber gerade nicht */
const NOT_NOW = /^Failed (?:to connect to SMTP server|to EHLO|to HELO|to start TLS|send email body)[:.] 4\d\d/;
const NOT_NOW_MESSAGE = "Der Mailserver nimmt die Mail gerade nicht an. Bitte später noch einmal versuchen.";
const FINAL = /^Failed send email body: 5\d\d/;

export function handoverAfterContent(error: unknown): Handover {
	const raw = rawMessage(error);
	return TEMPORARY.test(raw) ? "before" : FINAL.test(raw) ? "refused" : "unclear";
}

export class SmtpError extends Error {
	readonly kind: SmtpErrorKind;
	/** Gekürzte Antwort des Servers bzw. technische Meldung, ohne E-Mail-Adressen */
	readonly detail: string | null;
	/** Kann die Mail trotz Fehler angekommen sein? Setzt die Sitzung (transport.ts, ab 0.6.5) */
	handover: Handover = "unclear";
	/** Der Server hat nur vorübergehend abgelehnt (4xx, ab 0.7.0). Die Art bleibt `connection`, der Text ist ein anderer. */
	temporary = false;
	constructor(kind: SmtpErrorKind, detail: string | null = null, message: string = KIND_MESSAGES[kind]) {
		super(message);
		this.name = "SmtpError";
		this.kind = kind;
		this.detail = detail;
	}
}

/** Meldung zu einer gespeicherten Fehlerart (Übersicht); null = unbekannte Art */
export function kindMessage(kind: string, temporary = false): string | null {
	return temporary && kind === "connection" ? NOT_NOW_MESSAGE : (KIND_MESSAGES[kind as SmtpErrorKind] ?? null);
}

const MAX_DETAIL = 300;

/** E-Mail-Adressen aus einem Text entfernen (für Log und Admin). */
export function scrubAddresses(text: string): string {
	return text
		.replace(/<[^<>\s]*@[^<>\s]*>/g, "<…>")
		.replace(/[^\s<>"(),;:]+@[^\s<>"'(),;:]+/g, "…@…");
}

const SENDER = /Invalid MAIL FROM|SendAsDenied|Sender address rejected|sender address .*(not|denied|reject)|not owned by|not allowed to send|sender not allowed|from address .*not|5\.7\.60|SenderNotAllowed|unauthenticated sender/i;
const AUTH = /Invalid login|Failed to (login|plain|cram-md5) authentication|authenticat|No supported auth method|requires authentication|\b53[0458]\b|5\.7\.(8|9|139|57)\b/i;
const RECIPIENT = /Invalid RCPT TO/i;
const MESSAGE = /Failed to send DATA|message (size|too large)|\b552\b/i;
const CONNECTION = /timeout|timed out|socket|connection (closed|reset|refused|lost)|closed by server|ECONN|ENOTFOUND|EAI_AGAIN|network|refused|proxy|TLS|SSL|handshake|Failed to (EHLO|HELO|connect to SMTP server)|STARTTLS|getaddrinfo|DNS|unreachable|stream/i;

function rawMessage(error: unknown): string {
	if (error instanceof Error) return error.message;
	if (typeof error === "string") return error;
	try {
		return JSON.stringify(error);
	} catch {
		return String(error);
	}
}

/** Server-Antwort aus der worker-mailer-Meldung holen („Invalid MAIL FROM: <x> 553 5.7.1 …“ → „553 5.7.1 …“). */
function serverPart(raw: string): string {
	const m = raw.match(/^(?:Invalid (?:MAIL FROM|RCPT TO):\s*<[^>]*>[^\s]*\s*|Failed to [^:.]+[:.]\s*|Invalid login:\s*)(.*)$/is);
	return (m?.[1] ?? raw).trim();
}

export function detailOf(error: unknown): string {
	const d = scrubAddresses(serverPart(rawMessage(error))).replace(/\s+/g, " ").trim();
	return d.length > MAX_DETAIL ? `${d.slice(0, MAX_DETAIL - 1)}…` : d;
}

/** Beliebigen Fehler in einen SmtpError mit Art und bereinigter Antwort übersetzen. */
export function classifySmtpError(error: unknown): SmtpError {
	if (error instanceof SmtpError) return error;
	const raw = rawMessage(error);
	const detail = detailOf(error) || null;
	// Reihenfolge wichtig: Manche Server lehnen den Absender erst bei RCPT TO oder nach DATA ab (Postfix, Microsoft).
	if (SENDER.test(raw)) return new SmtpError("sender", detail);
	if (AUTH.test(raw)) return new SmtpError("auth", detail);
	if (RECIPIENT.test(raw)) return new SmtpError("recipient", detail);
	if (NOT_NOW.test(raw)) return Object.assign(new SmtpError("connection", detail, NOT_NOW_MESSAGE), { temporary: true });
	if (MESSAGE.test(raw)) return new SmtpError("message", detail);
	if (CONNECTION.test(raw)) return new SmtpError("connection", detail);
	return new SmtpError("unknown", detail);
}

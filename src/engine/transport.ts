/**
 * Versand über worker-mailer mit wiederverwendbarer Verbindung.
 *
 * Eine Sitzung baut die Verbindung beim ersten send() auf (TLS, Anmeldung) und nutzt sie für alle weiteren Mails,
 * bis close() kommt. Mails laufen nacheinander. Schlägt eine Mail fehl, wird die Verbindung geschlossen und die
 * nächste Mail baut neu auf. Ins Log kommen Dauer und Anzahlen, nie Adressen oder Inhalte.
 */
import { classifySmtpError, handoverAfterContent, SmtpError } from "./errors";
import type { SmtpConfig } from "./config";
import { isEmail } from "./config";

export interface MailAttachment {
	filename: string;
	/** Inhalt als Bytes oder schon als Base64 */
	content: Uint8Array | ArrayBuffer | string;
	mimeType?: string;
}

export interface MailMessage {
	to: string | string[];
	cc?: string | string[];
	/** Antwort-Adresse; ohne Angabe die aus den Einstellungen */
	replyTo?: string;
	subject: string;
	text: string;
	html?: string;
	attachments?: MailAttachment[];
	/** Zusätzliche Kopfzeilen; nur die freigegebenen Namen (ALLOWED_HEADERS), ohne Zeilenumbrüche */
	headers?: Record<string, string>;
}

/** Kopfzeilen, die Absender setzen dürfen (Abmeldung nach RFC 2369/8058) */
export const ALLOWED_HEADERS = new Set(["List-Unsubscribe", "List-Unsubscribe-Post"]);

export function safeHeaders(headers: Record<string, string> | undefined): Record<string, string> | undefined {
	if (!headers) return undefined;
	const out: Record<string, string> = {};
	for (const [k, v] of Object.entries(headers)) {
		if (!ALLOWED_HEADERS.has(k)) throw new Error(`Kopfzeile ${k} ist nicht erlaubt`);
		if (typeof v !== "string" || /[\r\n]/.test(v) || v.length > 900) throw new Error(`Kopfzeile ${k} ist ungültig`);
		out[k] = v;
	}
	return Object.keys(out).length ? out : undefined;
}

export interface SendTiming {
	/** Verbindung bis angemeldet (0, wenn wiederverwendet) */
	connectMs: number;
	/** Übertragung der Mail bis zur Annahme */
	sendMs: number;
	reused: boolean;
}

export interface MailLog {
	info(message: string, data?: Record<string, unknown>): void;
	warn(message: string, data?: Record<string, unknown>): void;
}

/** Das, was die Sitzung von worker-mailer braucht (in Tests ersetzbar). */
export interface Mailer {
	send(options: {
		from: { email: string; name?: string };
		to: string[];
		cc?: string[];
		reply?: string;
		subject: string;
		text?: string;
		html?: string;
		attachments?: { filename: string; content: string; mimeType?: string }[];
		headers?: Record<string, string>;
	}, beforeContent?: () => void): Promise<void>;
	close(): Promise<void>;
	/** Ruft `beforeContent` direkt vor dem Übertragen des Inhalts auf. Fehlt das, gilt jeder Fehler beim Senden als unklar. */
	reportsContent?: true;
}

export type Connect = (config: SmtpConfig) => Promise<Mailer>;

export interface SmtpSession {
	/**
	 * Mails gehen nacheinander raus. `whenDue` (ab 0.8.0) läuft, wenn diese Mail an der Reihe ist. Wirft es, geht sie nicht raus,
	 * der Fehler kommt unverändert zurück, und die Sitzung bleibt nutzbar.
	 */
	send(message: MailMessage, whenDue?: () => Promise<void>): Promise<SendTiming>;
	close(): Promise<void>;
}

/** Höchstens 25 MB Anhänge je Mail (die meisten Anbieter lehnen größere Mails ohnehin ab). */
export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;
const MAX_RECIPIENTS = 50;

/**
 * Innenleben von worker-mailer 1.3.1, das die strenge Anmeldung braucht. Die Version ist exakt gepinnt; ein Canary-Test
 * (src/__tests__/transport-tls.test.ts) prüft die Namen im installierten Paket.
 */
export interface SmtpInternals {
	secure: boolean;
	supportsStartTls: boolean;
	allowAuth: boolean;
	authTypeSupported: string[];
	supportsDSN: boolean;
	active: boolean;
	waitForSocketConnected(): Promise<void>;
	greet(): Promise<void>;
	ehlo(): Promise<void>;
	tls(): Promise<void>;
	auth(): Promise<void>;
}

const INTERNAL_METHODS = ["waitForSocketConnected", "greet", "ehlo", "tls", "auth", "start", "body"] as const;

/**
 * Sitzung aufbauen wie worker-mailer, aber ohne STARTTLS-Downgrade (ab 0.5.6): Ohne SSL/TLS (Port 587) muss der Server
 * STARTTLS anbieten, sonst Abbruch, bevor Benutzer oder Passwort gesendet werden. Nach STARTTLS gelten nur die
 * Fähigkeiten aus dem neuen EHLO (Angaben aus dem unverschlüsselten Teil werden verworfen).
 */
export async function strictSmtpInit(m: SmtpInternals): Promise<void> {
	await m.waitForSocketConnected();
	await m.greet();
	await m.ehlo();
	if (!m.secure) {
		if (!m.supportsStartTls) {
			throw new SmtpError("connection", "STARTTLS nicht angeboten", "Der Mailserver bietet auf diesem Port keine Verschlüsselung (STARTTLS) an. Ohne sie sendet das Plugin keine Zugangsdaten. Bitte Port 465 (SSL/TLS) nutzen.");
		}
		await m.tls();
		m.allowAuth = false;
		m.authTypeSupported = [];
		m.supportsStartTls = false;
		m.supportsDSN = false;
		await m.ehlo();
	}
	await m.auth();
	m.active = true;
}

/** worker-mailer erst beim ersten Versand laden: so bleibt das Modul ohne Workers-Laufzeit importierbar (Tests). */
export const connectWorkerMailer: Connect = async (cfg) => {
	if (cfg.port === 25) throw new SmtpError("connection", null, "Port 25 ist bei Cloudflare gesperrt. Bitte 465 (SSL/TLS) oder 587 (STARTTLS) nutzen.");
	const { WorkerMailer, LogLevel } = await import("worker-mailer");
	const options = {
		host: cfg.host,
		port: cfg.port,
		secure: cfg.port === 465,
		startTls: cfg.port !== 465,
		credentials: { username: cfg.user, password: cfg.pass },
		authType: ["plain", "login"],
		socketTimeoutMs: 15000,
		responseTimeoutMs: 15000,
		// worker-mailer loggt sonst u. a. „Invalid RCPT TO: <adresse>“ (S-5)
		logLevel: LogLevel.NONE,
	};
	// Nicht WorkerMailer.connect(): das meldet sich auch ohne STARTTLS an. Der Konstruktor öffnet nur den Socket.
	const mailer = Reflect.construct(WorkerMailer as unknown as new (o: unknown) => object, [options]) as SmtpInternals & Mailer & { start(): Promise<void>; body(): Promise<void>; socket?: { close(): Promise<void> } };
	for (const name of INTERNAL_METHODS) {
		if (typeof (mailer as unknown as Record<string, unknown>)[name] !== "function") {
			await mailer.socket?.close().catch(() => {});
			throw new SmtpError("config", `worker-mailer: ${name} fehlt`, "Die installierte Version von worker-mailer passt nicht zu emdash-smtp. Bitte das Paket aktualisieren.");
		}
	}
	try {
		await strictSmtpInit(mailer);
	} catch (error) {
		await mailer.socket?.close().catch(() => {});
		throw error;
	}
	// worker-mailer überträgt den Inhalt in body(). Erst ab da kann die Mail angekommen sein.
	let beforeContent: (() => void) | undefined;
	const body = mailer.body.bind(mailer);
	mailer.body = async () => {
		beforeContent?.();
		await body();
	};
	mailer.start().catch(() => {});
	return {
		reportsContent: true,
		send(options, before) {
			beforeContent = before;
			return mailer.send(options);
		},
		close: () => mailer.close(),
	};
};

function list(v: string | string[] | undefined): string[] {
	if (v === undefined) return [];
	return (Array.isArray(v) ? v : [v]).map((s) => s.trim()).filter(Boolean);
}

export function base64(bytes: Uint8Array): string {
	let bin = "";
	for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	return btoa(bin);
}

function attachmentBytes(a: MailAttachment): number {
	if (typeof a.content === "string") return Math.floor((a.content.replace(/\s/g, "").length * 3) / 4);
	return a.content.byteLength;
}

/** Mail prüfen (Adressen, Kopfzeilen, Größe). Wirft SmtpError("message"). */
export function checkMessage(m: MailMessage): { to: string[]; cc: string[] } {
	const to = list(m.to);
	const cc = list(m.cc);
	if (!to.length) throw new SmtpError("message", null, "Die Mail hat keinen Empfänger.");
	if (to.length + cc.length > MAX_RECIPIENTS) throw new SmtpError("message", null, `Höchstens ${MAX_RECIPIENTS} Empfänger je Mail.`);
	for (const a of [...to, ...cc, ...(m.replyTo ? [m.replyTo] : [])]) {
		if (!isEmail(a)) throw new SmtpError("message", null, "Eine Empfänger- oder Antwort-Adresse ist ungültig.");
	}
	if (typeof m.subject !== "string" || /[\r\n]/.test(m.subject)) throw new SmtpError("message", null, "Der Betreff darf keinen Zeilenumbruch enthalten.");
	if (typeof m.text !== "string" && typeof m.html !== "string") throw new SmtpError("message", null, "Die Mail braucht Text oder HTML.");
	const bytes = (m.attachments ?? []).reduce((s, a) => s + attachmentBytes(a), 0);
	if (bytes > MAX_ATTACHMENT_BYTES) throw new SmtpError("message", null, "Die Anhänge sind zusammen größer als 25 MB.");
	for (const a of m.attachments ?? []) {
		if (!a.filename || /[\r\n"\\/]/.test(a.filename)) throw new SmtpError("message", null, "Ein Anhang hat einen ungültigen Dateinamen.");
	}
	return { to, cc };
}

/**
 * Gesamtzeit je Mail (Verbindung, Anmeldung, Versand). Kürzer als die Zeitgrenze des Hooks email:deliver
 * (HOOK_TIMEOUT_MS), damit der Hook mit einer verständlichen Meldung endet statt mit EmDashs HookTimeoutError.
 */
export const DEFAULT_DEADLINE_MS = 25_000;
/** Zeitgrenze für den Hook email:deliver. EmDash nimmt sonst 5 s; Proton braucht gelegentlich über 10 s. */
export const HOOK_TIMEOUT_MS = 30_000;

export function createSession(config: SmtpConfig, options: { log?: MailLog; connect?: Connect; deadlineMs?: number } = {}): SmtpSession {
	const connect = options.connect ?? connectWorkerMailer;
	const log = options.log;
	const deadlineMs = options.deadlineMs ?? DEFAULT_DEADLINE_MS;
	let mailer: Promise<Mailer> | null = null;
	let queue: Promise<unknown> = Promise.resolve();
	let closed = false;

	// Verbindung schließen, aber höchstens 1 s warten (eine hängende Verbindung soll nichts mehr aufhalten).
	const drop = async () => {
		const m = mailer;
		mailer = null;
		if (!m) return;
		const closing = m.then((x) => x.close()).catch(() => {});
		await Promise.race([closing, new Promise((r) => setTimeout(r, 1000))]);
	};

	const send = (message: MailMessage, whenDue?: () => Promise<void>): Promise<SendTiming> => {
		const run = queue.then(async (): Promise<SendTiming> => {
			let to: string[];
			let cc: string[];
			try {
				if (closed) throw new SmtpError("unknown", null, "Die SMTP-Sitzung ist schon geschlossen.");
				({ to, cc } = checkMessage(message));
			} catch (error) {
				if (error instanceof SmtpError) error.handover = "before";
				throw error;
			}
			await whenDue?.();
			const t0 = Date.now();
			const reused = mailer !== null;
			let t1 = t0;
			let timer: ReturnType<typeof setTimeout> | undefined;
			// Ab wann die Mail angekommen sein kann, und ob die Sitzung vorher aufgegeben hat
			let handedOver = false;
			let givenUp = false;
			const stopIfGivenUp = () => {
				if (givenUp) throw new SmtpError("connection", "Nach der Zeitüberschreitung nicht mehr gesendet");
			};
			try {
				const work = (async () => {
					mailer ??= connect(config);
					const m = await mailer;
					stopIfGivenUp();
					t1 = Date.now();
					const replyTo = message.replyTo || config.replyTo || undefined;
					const mail = {
						from: { email: config.from, name: config.fromName || undefined },
						to,
						cc: cc.length ? cc : undefined,
						reply: replyTo,
						subject: message.subject,
						text: message.text,
						html: message.html || undefined,
						headers: safeHeaders(message.headers),
						attachments: message.attachments?.map((a) => ({
							filename: a.filename,
							content: typeof a.content === "string" ? a.content : base64(a.content instanceof Uint8Array ? a.content : new Uint8Array(a.content)),
							mimeType: a.mimeType,
						})),
					};
					if (!m.reportsContent) handedOver = true;
					await m.send(mail, () => {
						stopIfGivenUp();
						handedOver = true;
					});
				})();
				work.catch(() => {});
				const deadline = new Promise<never>((_, reject) => {
					timer = setTimeout(
						() => reject(new SmtpError("connection", `Zeitüberschreitung nach ${Math.round(deadlineMs / 1000)} s`, "Der Mailserver hat nicht rechtzeitig geantwortet. Später noch einmal versuchen; tritt das öfter auf, Server und Port prüfen.")),
						deadlineMs,
					);
				});
				await Promise.race([work, deadline]);
				clearTimeout(timer);
				const timing = { connectMs: reused ? 0 : t1 - t0, sendMs: Date.now() - t1, reused };
				// Messwerte für die SMTP-Dauer (wrangler tail); keine Adressen, kein Betreff
				log?.info("Mail per SMTP verschickt", { ...timing, recipients: to.length + cc.length, attachments: message.attachments?.length ?? 0 });
				return timing;
			} catch (error) {
				clearTimeout(timer);
				givenUp = true;
				const handover = handedOver ? handoverAfterContent(error) : "before";
				await drop();
				const e = classifySmtpError(error);
				e.handover = handover;
				log?.warn("SMTP-Versand fehlgeschlagen", { kind: e.kind, detail: e.detail, handover, ms: Date.now() - t0, reused });
				throw e;
			}
		});
		queue = run.catch(() => {});
		return run;
	};

	return {
		send,
		async close() {
			closed = true;
			await queue;
			await drop();
		},
	};
}

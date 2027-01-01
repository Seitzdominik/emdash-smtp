/**
 * SMTP-Versand für andere Plugins im Worker (Routen, Webhooks, Cron), mit Anhängen.
 *
 *   import { sendMail, withSmtpSession, smtpStatus } from "emdash-smtp/server";
 *
 *   await sendMail({ to, subject, text, html, attachments: [{ filename: "Rechnung.pdf", content: bytes, mimeType: "application/pdf" }] });
 *
 *   // mehrere Mails über eine Verbindung
 *   await withSmtpSession(async (smtp) => {
 *     await smtp.send(bestaetigung);
 *     await smtp.send(beleg);
 *   }, { log: ctx.log });
 *
 * Gleiche Zugangsdaten wie der Hook email:deliver: Eingabe im Admin, sonst die SMTP_*-Secrets. Gelesen wird über
 * getPluginSetting() aus "emdash" (Datenbank der laufenden Anfrage oder, ohne Anfrage, die des Workers); ein
 * PluginContext reicht dafür nicht, ctx.kv sieht nur das eigene Plugin.
 *
 * Fehler kommen als SmtpError mit `kind` (auth, connection, sender, recipient, message, config, unknown) und einer
 * deutschen Meldung. Ins Log kommen Dauer und Anzahlen, nie Adressen oder Inhalte.
 */
import { recordSend } from "./stats";
import { readEnv } from "emdash-secrets";
import { asStored, resolveConfig, type Env, type Problem, type Source, type StoredSmtp } from "./engine/config";
import { SmtpError } from "./engine/errors";
import { createSession, type Connect, type MailLog, type MailMessage, type SendTiming, type SmtpSession } from "./engine/transport";
import { PLUGIN_ID, SETTING_KEY } from "./meta";
import { sendAdWith, sendTemplateWith, type AdTemplateSendInput, type AdTemplateSendResult, type TemplateContext, type TemplateSendInput, type TemplateSendResult } from "./templates/api";

export type { MailAttachment, MailLog, MailMessage, SendTiming, SmtpSession } from "./engine/transport";
export type { Problem, Source } from "./engine/config";
export { classifySmtpError, SmtpError, type Handover, type SmtpErrorKind } from "./engine/errors";
export { MAX_ATTACHMENT_BYTES } from "./engine/transport";

// Vorlagen (0.2)
export { previewTemplate, renderTemplate, type AdTemplateSendInput, type AdTemplateSendResult, type RenderedTemplate, type TemplateContext, type TemplateMeta, type TemplateSendInput, type TemplateSendResult } from "./templates/api";
export { LAYOUT_VERSION, type ExtraGroup } from "./templates/render";
export {
	PRODUCT_FIELD_WIDGET,
	PRODUCT_VARIABLES,
	asProductEmails,
	productParts,
	withProductVars,
	type ProductEmails,
	type ProductMailInput,
} from "./templates/product";
export { SYSTEM_MANIFESTS } from "./templates/system";
// Produktmails und Warteschlange (ab 0.3.0)
export {
	cancelMails,
	scheduleMail,
	scheduleProductMails,
	stopAdMails,
	type ScheduleMailInput,
	type ScheduleProductMailsInput,
	type ScheduleResult,
} from "./queue/api";
// Löschung und Auskunft für eine Person (ab 0.6.2)
export { exportRecipient, forgetRecipient, type RecipientInput, type RecipientMail } from "./queue/privacy";
// IBANs in einem Text oder in ganzen Mail-Inhalten finden, z. B. für einen Hinweis vor dem Veröffentlichen (ab 0.6.2)
export { directionMarksIn, ibansIn } from "./templates/iban";
export { ibansOf, newDirectionMarks } from "./templates/iban-mail";
// Widerspruchsliste für andere Plugins (ab 0.5.12, liftOptout ab 0.5.13)
export { liftOptout, listOptouts, optoutAt, optoutHash, type LiftOptoutResult, type OptoutItem, type OptoutPage } from "./queue/optout-list";
// Abmeldelink und Hinweis für Werbung in anderen Plugins (ab 0.8.0)
export { unsubscribeLink, unsubscribeNotice, unsubscribePage, type OptOutSource } from "./queue/optout";
export { MAX_DELAY_DAYS, MAX_PRODUCT_MAILS, productMailManifest, type ProductMail } from "./templates/product";
export { validateBlocks, validateContent, validateManifest, type Issue } from "./templates/validate";
export { exampleVars, checkVars } from "./templates/vars";
import { asProductEmails, validateProductEmails as validateProductEmailsWith } from "./templates/product";
import { asTemplateSettings, getManifest, TEMPLATE_SETTING_KEY } from "./templates/registry";
import type { Anrede, MailManifest } from "./templates/types";
export type * from "./templates/types";
export { PLUGIN_ID } from "./meta";

/**
 * Produktfeld „E-Mails“ prüfen, z. B. im Hook content:beforeSave des Shops. `manifest` ist die Bestellbestätigung;
 * ohne Angabe wird sie über `template` im Feldwert aus der Registrierung geholt. Leere Werte sind gültig.
 *
 *   const issues = validateProductEmails(data.emails, commerceEmails.find((m) => m.id === "commerce.order-confirmation"));
 *   if (issues.length) throw new Error(`E-Mails: ${issues[0].at}: ${issues[0].message}`);
 */
export function validateProductEmails(value: unknown, manifest?: MailManifest | null, opts?: { undtKeys?: string[] | null }) {
	const id = asProductEmails(value)?.template;
	return validateProductEmailsWith(value, manifest ?? (id ? getManifest(id) : null), opts);
}

export interface SmtpOptions {
	/** Log für Dauer und Fehler (z. B. ctx.log). Ohne Angabe: console. */
	log?: MailLog | null;
	/** Gespeicherte Angaben direkt übergeben (Tests). Ohne Angabe aus der Plugin-Einstellung. */
	stored?: unknown;
	/** Umgebung (Tests). Ohne Angabe Worker-Secrets bzw. process.env. */
	env?: Env;
	/** Verbindung (Tests). Ohne Angabe worker-mailer. */
	connect?: Connect;
}

const consoleLog: MailLog = {
	info: (m, d) => console.info(`[smtp] ${m}`, d ?? ""),
	warn: (m, d) => console.warn(`[smtp] ${m}`, d ?? ""),
};

async function loadStored(options: SmtpOptions): Promise<StoredSmtp | null> {
	if ("stored" in options) return asStored(options.stored);
	// Erst hier laden: so bleibt das Modul ohne EmDash-Laufzeit importierbar (Tests, Typen).
	const { getPluginSetting } = await import("emdash");
	return asStored(await getPluginSetting<unknown>(PLUGIN_ID, SETTING_KEY));
}

export interface SmtpStatus {
	/** Versand möglich */
	ready: boolean;
	source: Source | null;
	problem: Problem | null;
}

/**
 * Anrede der Mails („du“ oder „sie“), wie Admins sie unter E-Mails › Einstellungen gewählt haben (ab 0.5.1). Andere
 * Plugins übernehmen sie z. B. für eigene Texte. Ohne Einstellung oder ohne EmDash-Laufzeit: "du".
 * `settings` nur für Tests: der gespeicherte Wert statt des Lesens über getPluginSetting().
 */
export async function mailAnrede(options: { settings?: unknown } = {}): Promise<Anrede> {
	if ("settings" in options) return asTemplateSettings(options.settings).anrede;
	try {
		const { getPluginSetting } = await import("emdash");
		return asTemplateSettings(await getPluginSetting<unknown>(PLUGIN_ID, TEMPLATE_SETTING_KEY)).anrede;
	} catch {
		return "du";
	}
}

/** Ist SMTP eingerichtet, und woher kommen die Zugangsdaten? Baut keine Verbindung auf. */
export async function smtpStatus(options: SmtpOptions = {}): Promise<SmtpStatus> {
	const r = await resolveConfig(await loadStored(options), options.env ?? readEnv);
	return { ready: Boolean(r.config), source: r.source, problem: r.problem };
}

/** Sitzung öffnen (Verbindung erst beim ersten send). Wirft SmtpError("config"), wenn nichts eingerichtet ist. */
export async function openSmtpSession(options: SmtpOptions = {}): Promise<SmtpSession> {
	const r = await resolveConfig(await loadStored(options), options.env ?? readEnv);
	if (!r.config) {
		throw new SmtpError(
			"config",
			r.problem,
			r.problem
				? "SMTP: Das Passwort im Admin lässt sich nicht lesen (EMDASH_ENCRYPTION_KEY fehlt oder wurde gewechselt). Bitte unter SMTP-Versand neu eintragen."
				: "SMTP ist nicht eingerichtet: Zugangsdaten unter SMTP-Versand eintragen oder die Secrets SMTP_HOST, SMTP_USER, SMTP_PASS setzen.",
		);
	}
	return createSession(r.config, { log: options.log === null ? undefined : (options.log ?? consoleLog), connect: options.connect });
}

/** Mehrere Mails über eine Verbindung; schließt danach immer. */
export async function withSmtpSession<T>(task: (smtp: SmtpSession) => Promise<T>, options: SmtpOptions = {}): Promise<T> {
	const session = await openSmtpSession(options);
	try {
		return await task(session);
	} finally {
		await session.close();
	}
}

/** Eine Mail mit eigener Verbindung. */
export async function sendMail(message: MailMessage, options: SmtpOptions = {}): Promise<SendTiming> {
	return withSmtpSession((s) => s.send(message), options);
}

export interface SendTemplateOptions extends SmtpOptions, Omit<TemplateContext, "log"> {
	/** Offene Sitzung (withSmtpSession) mitbenutzen; sonst eigene Verbindung */
	session?: SmtpSession;
}

/**
 * Mail aus einer Vorlage verschicken.
 *
 *   const r = await sendTemplate("commerce.order-confirmation", { to, vars, attachments, fallback }, { log: ctx.log });
 *   // r.templateId, r.templateVersion, r.manifestVersion, r.layoutVersion → an der Bestellung speichern
 *
 * Passen die Variablen nicht zum Manifest, geht `fallback` raus (Log-Warnung mit Variablennamen, ohne Werte);
 * ohne Fallback wirft die Funktion SmtpError("template").
 *
 * Reine Werbung (ab 0.8.0) mit `werbung: true`: Abmeldelink in Fußzeile und Kopfzeilen, genau eine Adresse, kein `cc`, kein
 * `fallback`. Hat die Person widersprochen, geht nichts raus und `status` ist „widersprochen“. Die Einwilligung prüft das
 * aufrufende Plugin.
 */
export async function sendTemplate(id: string, input: AdTemplateSendInput, options?: SendTemplateOptions): Promise<AdTemplateSendResult>;
export async function sendTemplate(id: string, input: TemplateSendInput, options?: SendTemplateOptions): Promise<TemplateSendResult>;
export async function sendTemplate(id: string, input: TemplateSendInput | AdTemplateSendInput, options: SendTemplateOptions = {}): Promise<TemplateSendResult | AdTemplateSendResult> {
	const log = options.log === null ? null : (options.log ?? consoleLog);
	const ctx: TemplateContext = { ...options, log };
	try {
		const send = (s: SmtpSession): Promise<TemplateSendResult | AdTemplateSendResult> => (input.werbung ? sendAdWith(s, id, input, ctx) : sendTemplateWith(s, id, input, ctx));
		const result = options.session ? await send(options.session) : await withSmtpSession(send, options);
		// Ein Widerspruch ist weder Versand noch Fehler
		if (!("optout" in result)) await recordSend({ log }, id, true);
		return result;
	} catch (error) {
		// Zählen nur fürs Dashboard; der Fehler geht unverändert an den Aufrufer
		await recordSend({ log }, id, false, error instanceof SmtpError ? error.kind : "unknown", error instanceof SmtpError && error.temporary);
		throw error;
	}
}

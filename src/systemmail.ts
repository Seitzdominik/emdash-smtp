/**
 * EmDash-Systemmails im Layout (0.2.2): im Hook `email:deliver` aufgerufen, bevor die Mail rausgeht.
 * Fehler führen nie zum Abbruch: Dann geht die Mail von EmDash unverändert raus. Kein Log mit Link oder Adresse.
 */
import type { PluginContext } from "emdash";
import { renderTemplate } from "./templates/api";
import { asTemplateSettings, KV_TEMPLATE_SETTINGS } from "./templates/registry";
import { detectSystemMail, EMBED_ID, embedSystemMail, SYSTEM_SOURCE } from "./templates/system";

export interface DeliverMessage {
	to: string;
	cc?: string[];
	replyTo?: string;
	subject: string;
	text: string;
	html?: string;
}

export async function systemMessage<M extends DeliverMessage>(message: M, source: string | undefined, ctx: Pick<PluginContext, "kv" | "log"> & { site?: { url?: string } }): Promise<M> {
	if (source !== SYSTEM_SOURCE) return message;
	let kind = "unbekannt";
	try {
		const settings = asTemplateSettings(await ctx.kv.get<unknown>(KV_TEMPLATE_SETTINGS));
		if (!settings.systemMails) return message;
		const origin = ctx.site?.url || null;
		const found = detectSystemMail(message.text);
		if (found) {
			kind = found.id;
			const r = await renderTemplate(found.id, { link: { url: found.url } }, { settings, origin, log: ctx.log });
			return { ...message, subject: r.subject, text: r.text, html: r.html };
		}
		const e = embedSystemMail(message.subject, message.text);
		const r = await renderTemplate(EMBED_ID, e.vars, { manifest: e.manifest, settings, origin, overrides: null, log: ctx.log });
		return { ...message, subject: r.subject, text: r.text, html: r.html };
	} catch (error) {
		ctx.log.warn("EmDash-Mail unverändert verschickt (Layout nicht anwendbar)", { kind, error: error instanceof Error ? error.name : "Error" });
		return message;
	}
}

/**
 * Mail-ID im Tageszähler für Mails über email:deliver (ab 0.4.0): EmDash-Mails über ihre erkannte Art, sonst die
 * Quelle (`<source>.direkt`). Nie aus Betreff oder Empfänger.
 */
export function deliverStatsId(text: string | undefined, source: string | undefined): string {
	if (source === SYSTEM_SOURCE) return detectSystemMail(text ?? "")?.id ?? "emdash.andere";
	const s = String(source ?? "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 40);
	return `${s || "andere"}.direkt`;
}

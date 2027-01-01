/**
 * Vorlagen rendern und verschicken (Kern für `emdash-smtp/server` und die Admin-Routen).
 *
 * Inhalt: die eigene Fassung aus dem Editor (0.2.1, Plugin-Einstellung `mail:<id>`) in der eingestellten Anrede,
 * sonst der Standardtext aus dem Manifest. Passt die eigene Fassung nicht mehr zum Manifest (z. B. nach einem
 * Update mit neuem Pflichtbaustein), geht der Standardtext raus und das Log nennt den Grund ohne Werte.
 */
import { isEmail } from "../engine/config";
import { classifySmtpError, SmtpError } from "../engine/errors";
import type { MailAttachment, MailLog, MailMessage, SendTiming, SmtpSession } from "../engine/transport";
import { loadBrand, type MailBrand } from "./brand";
import { getManifest, asTemplateSettings, TEMPLATE_SETTING_KEY } from "./registry";
import { renderMail, type ExtraGroup, type RenderedMail } from "./render";
import { productParts, withProductVars, type ProductMailInput } from "./product";
import { SAMPLE_ID, sampleLogo, sampleManifestFor } from "./sample";
import { asOverrides, customContent, MAIL_SETTING_PREFIX, standardContent } from "./custom";
import type { Anrede, Block, MailContent, MailManifest, TemplateSettings } from "./types";
import { validateBlocks, validateContent } from "./validate";
import { checkVars, exampleVars } from "./vars";
import { adParts, sha256Hex, unsubscribeToken } from "../queue/optout";
import { optoutAt, type OptoutItem } from "../queue/optout-list";

export interface TemplateContext {
	/** Eigenes Manifest des Absenders; sonst das registrierte */
	manifest?: MailManifest;
	/** Einstellungen (Tests); sonst aus der Plugin-Einstellung */
	settings?: unknown;
	/** Marke (Tests, Vorschau); sonst aus Design System und Firmendaten */
	brand?: MailBrand;
	/** https://… der Website, für Logo und Webfonts; sonst aus den EmDash-Einstellungen */
	origin?: string | null;
	/** Anrede erzwingen (Vorschau beider Formen); sonst aus den Einstellungen */
	anrede?: Anrede;
	/** Eigene Fassungen (MailOverrides, Routen und Tests); sonst aus der Plugin-Einstellung `mail:<id>` */
	overrides?: unknown;
	/** Entwurf aus dem Editor (Vorschau, Testmail); hat Vorrang vor allem anderen */
	draft?: MailContent;
	log?: MailLog | null;
}

export interface TemplateMeta {
	templateId: string;
	/** "standard" = Standardtext aus dem Manifest, sonst die Versionsnummer der eigenen Fassung ("entwurf" in der Vorschau) */
	templateVersion: string;
	manifestVersion: string;
	layoutVersion: string;
	anrede: Anrede;
}

export type RenderedTemplate = RenderedMail & TemplateMeta;

async function loadSettings(ctx: TemplateContext): Promise<TemplateSettings> {
	if ("settings" in ctx) return asTemplateSettings(ctx.settings);
	try {
		const { getPluginSetting } = await import("emdash");
		const { PLUGIN_ID } = await import("../meta");
		return asTemplateSettings(await getPluginSetting<unknown>(PLUGIN_ID, TEMPLATE_SETTING_KEY));
	} catch {
		return asTemplateSettings(null);
	}
}

async function loadOverrides(id: string, ctx: TemplateContext): Promise<unknown> {
	if ("overrides" in ctx) return ctx.overrides;
	try {
		const { getPluginSetting } = await import("emdash");
		const { PLUGIN_ID } = await import("../meta");
		return await getPluginSetting<unknown>(PLUGIN_ID, `${MAIL_SETTING_PREFIX}${id}`);
	} catch {
		return null;
	}
}

/** Manifest, Einstellungen, Marke und Inhalt (Entwurf, eigene Fassung oder Standard) für eine Mail */
async function prepare(id: string, ctx: TemplateContext) {
	const manifest = ctx.manifest ?? getManifest(id);
	if (!manifest || manifest.id !== id) throw new SmtpError("template", `Vorlage ${id} ist nicht registriert`, `Die Mail-Vorlage ${id} ist nicht registriert (smtpMailer({ templates }) in astro.config).`);
	const [settings, brand, overrides] = await Promise.all([loadSettings(ctx), ctx.brand ?? loadBrand({ origin: ctx.origin, log: ctx.log ?? null }), ctx.draft ? null : loadOverrides(id, ctx)]);
	const wanted = ctx.anrede ?? settings.anrede;
	const anrede: Anrede = wanted === "sie" && !manifest.standard.sie ? "du" : wanted;
	if (ctx.draft) return { manifest, settings, brand, anrede, content: ctx.draft, templateVersion: "entwurf" };
	const custom = customContent(asOverrides(overrides), anrede);
	if (custom?.content) {
		const issues = validateContent(custom.content, manifest, { undtKeys: brand.undtKeys });
		if (!issues.length) return { manifest, settings, brand, anrede, content: custom.content, templateVersion: String(custom.version) };
		ctx.log?.warn("Eigene Fassung passt nicht zur Vorlage, Standardtext verschickt", { templateId: id, version: custom.version, issue: `${issues[0]!.at}: ${issues[0]!.message}` });
	}
	return { manifest, settings, brand, anrede, content: standardContent(manifest, anrede), templateVersion: "standard" };
}

/**
 * Vorlage mit Variablen rendern, ohne zu verschicken. Wirft SmtpError("template"), wenn die Variablen nicht
 * zum Manifest passen (Meldung nennt Namen, nie Werte).
 */
export interface RenderOptions {
	/** Zusätzliche Bausteine (ungültige entfallen mit Warnung) */
	extras?: Array<Block[] | ExtraGroup>;
	/** Produkte der Bestellung (Feld „E-Mails“): Zusätze und ggf. eigene Bestellbestätigung */
	products?: readonly ProductMailInput[];
}

export async function renderTemplate(id: string, vars: unknown, ctx: TemplateContext & RenderOptions = {}): Promise<RenderedTemplate> {
	return (await render(id, vars, ctx)).mail;
}

/** `token` nur bei Werbung: Abmeldelink in Fußzeile und Kopfzeilen. Ohne Website-Adresse ein Fehler. */
async function render(id: string, vars: unknown, ctx: TemplateContext & RenderOptions, token?: string): Promise<{ mail: RenderedTemplate; headers?: Record<string, string> }> {
	const prepared = await prepare(id, ctx);
	const { settings, brand, anrede } = prepared;
	let { manifest, content, templateVersion } = prepared;
	const warn = (message: string, data: Record<string, unknown>) => ctx.log?.warn(message, data);
	let vs = { ...(vars as Record<string, unknown>) };
	const extras: Array<Block[] | ExtraGroup> = [];
	if (ctx.products?.length && !ctx.draft) {
		const parts = productParts(ctx.products, manifest, anrede, { undtKeys: brand.undtKeys, warn });
		if (parts.content) {
			// Eigene Bestellbestätigung des einzigen Produkts ersetzt Standard und Zusätze
			manifest = withProductVars(manifest);
			content = parts.content;
			templateVersion = "produkt";
			vs = { ...vs, produkt: { titel: ctx.products[0]!.produkt?.titel ?? "", url: ctx.products[0]!.produkt?.url ?? "" } };
		} else extras.push(...parts.extras);
	}
	const problems = checkVars(manifest, vs);
	if (problems.length) throw new SmtpError("template", problems.slice(0, 5).join("; "), `Die Variablen passen nicht zur Vorlage ${id}: ${problems.slice(0, 5).join("; ")}`);
	const issues = validateContent(content, manifest, { undtKeys: brand.undtKeys });
	if (issues.length) throw new SmtpError("template", issues.slice(0, 3).map((i) => `${i.at}: ${i.message}`).join("; "));
	for (const x of ctx.extras ?? []) {
		const g = Array.isArray(x) ? { blocks: x } : x;
		const bad = validateBlocks(g.blocks, g.vars && "produkt" in g.vars ? withProductVars(manifest) : manifest, { undtKeys: brand.undtKeys });
		if (bad.length) warn("Zusatz übersprungen (ungültig)", { templateId: id, issue: `${bad[0]!.at}: ${bad[0]!.message}` });
		else extras.push(x);
	}
	vs = { ...vs, seite: { name: brand.siteName, url: brand.origin ?? "", ...((vars as { seite?: object }).seite ?? {}) } };
	const werbung = token ? adParts(brand.origin, token, anrede) : null;
	const rendered = renderMail({ manifest, content, vars: vs, brand, settings, anrede, extras, unsubscribe: werbung?.unsubscribe });
	return { mail: { ...rendered, templateId: id, templateVersion, manifestVersion: manifest.version, layoutVersion: rendered.layoutVersion, anrede }, headers: werbung?.headers };
}

/** Vorschau mit Beispieldaten aus dem Manifest */
export async function previewTemplate(id: string, ctx: TemplateContext & RenderOptions = {}): Promise<RenderedTemplate> {
	const brand = ctx.brand ?? (await loadBrand({ origin: ctx.origin, log: ctx.log ?? null }));
	const logo = id === SAMPLE_ID ? sampleLogo(brand.logo?.url) : "";
	const manifest = ctx.manifest ?? (id === SAMPLE_ID ? sampleManifestFor(logo) : getManifest(id));
	if (!manifest) throw new SmtpError("template", `Vorlage ${id} ist nicht registriert`);
	const vars = exampleVars(manifest);
	delete vars.seite; // echte Werte der Website statt Beispiel
	if (id === SAMPLE_ID) (vars.muster as Record<string, unknown>).bild = logo;
	return renderTemplate(id, vars, { ...ctx, manifest, brand });
}

export interface TemplateSendInput {
	to: string | string[];
	cc?: string | string[];
	replyTo?: string;
	vars: unknown;
	attachments?: MailAttachment[];
	/** Zusätzliche Bausteine, werden geprüft; ungültige entfallen */
	extras?: Array<Block[] | ExtraGroup>;
	/**
	 * Produkte der Bestellung in Warenkorb-Reihenfolge mit dem Wert ihres Felds „E-Mails“. Zusätze kommen nach dem
	 * Inhalt; bei genau einem Produkt mit eingeschalteter eigener Bestellbestätigung ersetzt diese den Text
	 * (templateVersion "produkt"). Pflichtbausteine bleiben in jedem Fall.
	 */
	products?: readonly ProductMailInput[];
	/**
	 * Fertige Mail für den Notfall: geht raus, wenn die Vorlage fehlt oder nicht zu den Daten passt. Ohne
	 * Fallback wird stattdessen SmtpError("template") geworfen.
	 */
	fallback?: Pick<MailMessage, "subject" | "text" | "html">;
	/** Reine Werbemail: siehe `AdTemplateSendInput` */
	werbung?: false;
}

/**
 * Reine Werbemail (ab 0.8.0). Sie geht an genau eine Adresse, weil der Abmeldelink zu einer Person gehört, und nie ohne diesen
 * Link raus; `cc` und `fallback` gibt es deshalb nicht. Ob eine Einwilligung vorliegt, prüft das aufrufende Plugin.
 */
export interface AdTemplateSendInput extends Omit<TemplateSendInput, "to" | "cc" | "fallback" | "werbung"> {
	to: string;
	werbung: true;
}

export interface TemplateSendResult extends SendTiming, TemplateMeta {
	/** true = die Vorlage ließ sich nicht nutzen, der Fallback ging raus */
	usedFallback: boolean;
}

/** Ergebnis bei Werbung (ab 0.8.0). Alles andere ist ein SmtpError. */
export type AdTemplateSendResult =
	| (TemplateSendResult & {
			status: "versendet";
			/** SHA-256 (hex) der verschickten Mail zum Nachweis: Betreff, Textfassung und HTML, je mit einer Leerzeile getrennt */
			contentSha256: string;
	  })
	/** Nichts gesendet, denn die Person hat Werbung widersprochen. Kein Fehler, nicht wiederholen. */
	| { status: "widersprochen"; templateId: string; optout: OptoutOf };

/**
 * Reine Werbemail rendern und verschicken: Fußzeile und Kopfzeilen mit Abmeldelink. Die Widerspruchsliste zählt bis zu dem
 * Moment, in dem diese Mail an der Reihe ist. Scheitert etwas davor, wurde sicher nichts gesendet (`handover` ist „before“).
 */
export async function sendAdWith(session: SmtpSession, id: string, input: AdTemplateSendInput, ctx: TemplateContext = {}): Promise<AdTemplateSendResult> {
	let ready: PreparedAd;
	try {
		ready = await prepareAd(id, input, ctx);
	} catch (error) {
		const e = classifySmtpError(error);
		e.handover = "before";
		throw e;
	}
	const optedOut = (optout: OptoutOf): AdTemplateSendResult => {
		ctx.log?.info("Werbung nicht verschickt: Widerspruch", { templateId: id });
		return { status: "widersprochen", templateId: id, optout };
	};
	if ("optout" in ready) return optedOut(ready.optout);
	const { message, mail } = ready;
	let optout: OptoutOf | null = null;
	let timing: SendTiming;
	try {
		// Über eine gemeinsame Sitzung wartet die Mail auf andere. Deshalb noch einmal prüfen, wenn sie dran ist.
		timing = await session.send(message, async () => {
			optout = await readOptout(message.to as string);
			if (optout) throw new Error("widersprochen");
		});
	} catch (error) {
		if (optout) return optedOut(optout);
		throw error;
	}
	return {
		status: "versendet",
		...timing,
		templateId: id,
		templateVersion: mail.templateVersion,
		manifestVersion: mail.manifestVersion,
		layoutVersion: mail.layoutVersion,
		anrede: mail.anrede,
		usedFallback: false,
		contentSha256: await sha256Hex(`${mail.subject}\n\n${mail.text}\n\n${mail.html}`),
	};
}

type OptoutOf = Pick<OptoutItem, "at" | "source">;

async function readOptout(address: string): Promise<OptoutOf | null> {
	try {
		return await optoutAt(address);
	} catch {
		const e = new SmtpError("unknown", "Widerspruchsliste nicht lesbar", "Die Widerspruchsliste ist gerade nicht lesbar. Deshalb wurde keine Werbung verschickt.");
		e.handover = "before";
		throw e;
	}
}

type PreparedAd = { optout: OptoutOf } | { message: MailMessage; mail: RenderedTemplate };

async function prepareAd(id: string, input: AdTemplateSendInput, ctx: TemplateContext): Promise<PreparedAd> {
	const wrong = (message: string) => new SmtpError("template", "Werbung: Aufruf ungültig", message);
	// Nicht nur über die Typen: Auch JavaScript und umgewandelte Werte landen hier
	const { to, cc, fallback } = input as unknown as TemplateSendInput;
	const address = typeof to === "string" ? to.trim() : "";
	if (!isEmail(address)) throw wrong("Werbung geht an genau eine gültige Adresse.");
	if (cc?.length) throw wrong("Werbung geht nicht in Kopie, denn der Abmeldelink gehört zu einer Person.");
	if (fallback) throw wrong("Werbung hat keinen Fallback, denn er hätte keinen Abmeldelink.");
	let token: string;
	try {
		token = await unsubscribeToken(address);
	} catch {
		throw new SmtpError("config", "Abmeldelink nicht möglich", "Für den Abmeldelink braucht die Website einen gültigen EMDASH_ENCRYPTION_KEY.");
	}
	const { mail, headers } = await render(id, input.vars, { ...ctx, extras: input.extras, products: input.products }, token);
	const message: MailMessage = { to: address, replyTo: input.replyTo, subject: mail.subject, text: mail.text, html: mail.html, attachments: input.attachments, headers };
	const optout = await readOptout(address);
	return optout ? { optout } : { message, mail };
}

/** Vorlage rendern und über die Sitzung verschicken */
export async function sendTemplateWith(session: SmtpSession, id: string, input: TemplateSendInput, ctx: TemplateContext = {}): Promise<TemplateSendResult> {
	let rendered: RenderedTemplate | null = null;
	try {
		rendered = await renderTemplate(id, input.vars, { ...ctx, extras: input.extras, products: input.products });
	} catch (error) {
		if (!input.fallback) throw error;
		const e = error instanceof SmtpError ? error : new SmtpError("template", String(error).slice(0, 300));
		ctx.log?.warn("Vorlage nicht nutzbar, Fallback verschickt", { templateId: id, detail: e.detail });
	}
	const message: MailMessage = rendered
		? { to: input.to, cc: input.cc, replyTo: input.replyTo, subject: rendered.subject, text: rendered.text, html: rendered.html, attachments: input.attachments }
		: { to: input.to, cc: input.cc, replyTo: input.replyTo, ...input.fallback!, attachments: input.attachments };
	const timing = await session.send(message);
	const manifest = ctx.manifest ?? getManifest(id);
	return {
		...timing,
		templateId: id,
		templateVersion: rendered ? rendered.templateVersion : "fallback",
		manifestVersion: rendered?.manifestVersion ?? manifest?.version ?? "",
		layoutVersion: rendered?.layoutVersion ?? "",
		anrede: rendered?.anrede ?? "du",
		usedFallback: !rendered,
	};
}

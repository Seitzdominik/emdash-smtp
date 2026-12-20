/**
 * MCP-Werkzeuge (0.2.3): Mail-Texte lesen, ändern, prüfen und an sich selbst testen.
 *
 * Jedes Werkzeug ruft eine private Route mit Rolle ab Redakteur:in (content:edit_any) auf; dieselben Prüfungen wie
 * im Admin. Keine Werkzeuge für SMTP-Zugang, Einstellungen oder Protokoll (admin/*): Zugangsdaten und Adressen
 * bleiben aus MCP heraus. Testmails gehen nur an die Adresse des aufrufenden Kontos.
 *
 * Namen im MCP-Server: smtp-mailer__<name>, z. B. smtp-mailer__emails_list.
 */
import { z } from "zod";
import type { RouteContext } from "emdash";
import { brandFor, mailPreview, productPreview } from "./mails";
import { asProductEmails, validateProductEmails } from "./templates/product";
import { getManifest } from "./templates/registry";

const id = z.string().min(1).max(120).describe("ID der Mail, z. B. commerce.order-confirmation (aus emails_list)");
const anrede = z.enum(["du", "sie"]).optional().describe("Anrede-Form; ohne Angabe die Einstellung der Website");
const content = z
	.object({
		betreff: z.string(),
		vorschau: z.string().optional(),
		bloecke: z.array(z.record(z.string(), z.unknown())),
	})
	.passthrough()
	.describe("Mail-Inhalt wie in emails_get unter content: betreff, vorschau, bloecke (Bausteine)");
const revision = z.string().nullable().describe("revision aus emails_get (null, solange es keine eigene Fassung gibt)");
const emails = z.unknown().describe("Wert des Produktfelds „E-Mails“: { v: 1, template, zusatz?: { du?, sie? }, eigene?: { aktiv, du?, sie? } }");

export const MCP_TOOLS = {
	emails_list: {
		description: "Alle Mails mit Plugin, Titel, Empfänger und Status je Anrede (Standard, angepasst mit Version, veraltet, Fehler).",
		route: "mails/list",
		input: z.object({}),
	},
	emails_get: {
		description:
			"Eine Mail zum Bearbeiten: aktueller Inhalt (content), Standardtext, Platzhalter mit Beispielen ({kunde.vorname}, {undt.*}, {seite.*}), Pflichtbausteine, erlaubte Bausteintypen, Versionen und revision für emails_update.",
		route: "mails/get",
		input: z.object({ id, anrede }),
	},
	emails_update: {
		description:
			"Eigene Fassung speichern (neue Version). Vorher mit emails_preview prüfen. Pflichtbausteine ({type:'required', name}) müssen enthalten bleiben; nur Platzhalter aus emails_get. Adressen: Bilder ohne Platzhalter; Einmal-Links (secret in emails_get) nur als ganze Button-/Link-Adresse, nie im Text; andere Platzhalter in Links nur hinter {seite.url}/. EmDash-Mails (emdash.*) darf nur ein Admin ändern (sonst 403). Bei Konflikt (CONFLICT) emails_get erneut lesen.",
		route: "mails/save",
		input: z.object({ id, anrede, content, revision }),
		destructive: false,
	},
	emails_reset: {
		description: "Auf den Standardtext zurücksetzen (als neue Version, lässt sich mit emails_restore rückgängig machen).",
		route: "mails/reset",
		input: z.object({ id, anrede, revision }),
		destructive: true,
	},
	emails_version: {
		description: "Inhalt einer früheren Version lesen (Nummer aus emails_get.versions).",
		route: "mails/version",
		input: z.object({ id, anrede, version: z.number().int().positive() }),
	},
	emails_restore: {
		description: "Frühere Version wiederherstellen (als neue Version).",
		route: "mails/restore",
		input: z.object({ id, anrede, version: z.number().int().positive(), revision }),
		destructive: false,
	},
	emails_preview: {
		description:
			"Vorschau mit Beispieldaten: Betreff, Vorschautext und Textfassung (ohne HTML). Mit content wird ein Entwurf geprüft, ohne die gespeicherte Fassung. Fehler kommen als issues mit Pfad.",
		route: "mcp/preview",
		input: z.object({ id, anrede, content: content.optional() }),
	},
	emails_test: {
		description: "Testmail mit Beispieldaten an die eigene Adresse des angemeldeten Kontos (andere Adressen sind nicht möglich, höchstens 10 pro Stunde).",
		route: "mails/test",
		input: z.object({ id, anrede, content: content.optional() }),
		destructive: false,
	},
	product_emails_info: {
		description:
			"Was im Produktfeld „E-Mails“ möglich ist: Platzhalter (inkl. {produkt.titel}, {produkt.url}), Pflichtbausteine und Standardtext der Bestellbestätigung. Den Feldwert selbst liest und schreibt das Content-Werkzeug des Shops (Feld emails am Produkt).",
		route: "mails/product-info",
		input: z.object({ template: z.string().min(1).max(120).describe("ID der Bestellbestätigung, z. B. commerce.order-confirmation") }),
	},
	product_emails_check: {
		description: "Wert des Produktfelds „E-Mails“ prüfen, bevor er am Produkt gespeichert wird. Leer ist gültig.",
		route: "mcp/product-check",
		input: z.object({ emails }),
	},
	product_emails_preview: {
		description: "Bestellbestätigung mit diesem Produktfeld als Vorschau (ohne HTML); mitWeiteren: true zeigt eine Bestellung mit weiteren Produkten.",
		route: "mcp/product-preview",
		input: z.object({ emails, anrede, titel: z.string().max(200).optional(), mitWeiteren: z.boolean().optional() }),
	},
	product_emails_test: {
		description: "Testmail der Bestellbestätigung mit diesem Produktfeld an die eigene Adresse.",
		route: "mails/product-test",
		input: z.object({ emails, anrede, titel: z.string().max(200).optional(), mitWeiteren: z.boolean().optional() }),
		destructive: false,
	},
	// Ab 0.3.0: eigene Mails der Produkte
	scheduled_list: {
		description:
			"Geplante und versendete Produktmails (Warteschlange): Status, Produkt, Mail, Zeitpunkt, Fehler. Ohne Empfängeradressen. Filter: status (geplant, versendet, abgebrochen, fehlgeschlagen, widersprochen, pruefen), productId, mailId; cursor für weitere Einträge.",
		route: "mcp/scheduled",
		input: z.object({
			status: z.enum(["geplant", "sendet", "versendet", "abgebrochen", "fehlgeschlagen", "widersprochen", "ohne_werbeerlaubnis", "ohne_freigabe", "pruefen"]).optional(),
			productId: z.string().max(200).optional(),
			mailId: z.string().max(40).optional(),
			cursor: z.string().max(200).optional(),
			limit: z.number().int().min(1).max(100).optional(),
		}),
	},
	product_mail_preview: {
		description:
			"Vorschau einer eigenen Produktmail (Feld emails.mails[] am Produkt) mit Beispieldaten: Betreff, Text, Freigabestand. Werbung zeigt den Abmeldehinweis. Freigeben kann nur ein Admin im Admin-Bereich.",
		route: "mcp/productmail-preview",
		input: z.object({ mail: z.record(z.string(), z.unknown()), anrede, titel: z.string().max(200).optional() }),
	},
} as const;

/** HTML aus Vorschauen weglassen: für Agenten genügen Betreff, Text und Größe */
function withoutHtml<T extends { ok: boolean }>(r: T) {
	if (!r.ok || !("html" in r)) return r;
	const { html: _html, ...rest } = r as T & { html: string };
	return rest;
}

export async function mcpPreview(ctx: RouteContext, input: Record<string, unknown>) {
	return withoutHtml(await mailPreview(ctx, input));
}

export async function mcpProductPreview(ctx: RouteContext, input: Record<string, unknown>) {
	return withoutHtml(await productPreview(ctx, input));
}

export async function mcpProductCheck(ctx: RouteContext, input: Record<string, unknown>) {
	const tpl = asProductEmails(input.emails)?.template;
	const brand = await brandFor(ctx);
	const issues = validateProductEmails(input.emails, tpl ? getManifest(tpl) : null, { undtKeys: brand.undtKeys });
	return { ok: issues.length === 0, issues };
}

/** Warteschlange für Agenten: nie mit Adressen, auch nicht für Admin-Tokens */
export function mcpScheduled<T extends { ok: boolean; items?: { to?: unknown }[] }>(r: T) {
	if (!r.ok || !r.items) return r;
	return { ...r, items: r.items.map(({ to: _to, ...rest }) => rest) };
}

export function mcpWithoutHtml<T extends { ok: boolean }>(r: T) {
	return withoutHtml(r);
}

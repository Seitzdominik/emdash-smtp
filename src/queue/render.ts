/** Produktmail rendern (Versand, Vorschau, Testmail): Vorlage des Auslösers, Texte der Mail, Layout. */
import { SmtpError } from "../engine/errors";
import type { MailBrand } from "../templates/brand";
import { productMailManifest, type ProductMail } from "../templates/product";
import { renderMail, type RenderedMail } from "../templates/render";
import type { Anrede, MailTrigger, TemplateSettings } from "../templates/types";
import { validateContent } from "../templates/validate";
import { checkVars } from "../templates/vars";
import { unsubscribeNotice, unsubscribeUrl } from "./optout";

export interface ProductMailRender extends RenderedMail {
	anrede: Anrede;
	headers?: Record<string, string>;
}

export function productMailContent(mail: Pick<ProductMail, "du" | "sie">, anrede: Anrede) {
	return mail[anrede] ?? mail.du ?? mail.sie ?? null;
}

/**
 * `token` nur bei Werbung: Token für den Abmeldelink. Ohne Website-Adresse (brand.origin) ist kein Abmeldelink
 * möglich; Werbung wird dann nicht gerendert.
 */
export function renderProductMail(input: {
	trigger: MailTrigger;
	mail: Pick<ProductMail, "du" | "sie">;
	anrede: Anrede;
	vars: Record<string, unknown>;
	produkt: { titel: string; url?: string };
	brand: MailBrand;
	settings: Pick<TemplateSettings, "logo" | "background">;
	werbung?: { token: string } | null;
}): ProductMailRender {
	const manifest = productMailManifest(input.trigger);
	const content = productMailContent(input.mail, input.anrede);
	if (!content) throw new SmtpError("template", "Text fehlt", "Die Mail hat keinen Text.");
	const anrede: Anrede = input.mail[input.anrede] ? input.anrede : input.mail.du ? "du" : "sie";
	const issues = validateContent(content, manifest, { undtKeys: input.brand.undtKeys });
	if (issues.length) throw new SmtpError("template", issues.slice(0, 3).map((i) => `${i.at}: ${i.message}`).join("; "));
	const vars = { ...input.vars, produkt: { titel: input.produkt.titel, url: input.produkt.url ?? "" } };
	const problems = checkVars(manifest, vars);
	if (problems.length) throw new SmtpError("template", problems.slice(0, 5).join("; "));
	let unsubscribe: { text: string; linkText: string; url: string } | undefined;
	let headers: Record<string, string> | undefined;
	if (input.werbung) {
		if (!input.brand.origin) throw new SmtpError("config", "Website-Adresse fehlt", "Für den Abmeldelink braucht die Website eine Adresse (Einstellungen › Website-URL).");
		const url = unsubscribeUrl(input.brand.origin, input.werbung.token);
		unsubscribe = { ...unsubscribeNotice(anrede), url };
		headers = { "List-Unsubscribe": `<${url}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" };
	}
	const seite = { name: input.brand.siteName, url: input.brand.origin ?? "" };
	const rendered = renderMail({ manifest, content, vars: { ...vars, seite }, brand: input.brand, settings: input.settings, anrede, unsubscribe });
	return { ...rendered, anrede, headers };
}

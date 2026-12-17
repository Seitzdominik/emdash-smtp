/** Produktfeld „E-Mails“ (0.2.2): Prüfung, Zusätze je Produkt, eigene Bestellbestätigung bei einem Produkt. */
import { beforeEach, describe, expect, it } from "vitest";
import { createPlugin } from "../plugin";
import { validateProductEmails } from "../server";
import { renderTemplate } from "../templates/api";
import type { ProductEmails } from "../templates/product";
import { registerManifests } from "../templates/registry";
import { BRAND, ORDER, SETTINGS, VARS } from "./fixtures";
import { fakeCtx } from "./helpers";

const zusatz = (text: string): ProductEmails => ({ v: 1, template: ORDER.id, zusatz: { du: [{ type: "text", content: [{ text }] }] } });
const own: ProductEmails = {
	v: 1,
	template: ORDER.id,
	eigene: { aktiv: true, du: { ...ORDER.standard.du, betreff: "Willkommen im Kurs {produkt.titel}" } },
};
const ctx = { manifest: ORDER, brand: BRAND, settings: SETTINGS, anrede: "du" as const, overrides: null };

describe("Produktfeld prüfen", () => {
	beforeEach(() => registerManifests([ORDER]));

	it("leer ist gültig, Zusatz mit produkt.* auch", () => {
		expect(validateProductEmails(null)).toEqual([]);
		expect(validateProductEmails(zusatz("Danke für {produkt.titel}!"))).toEqual([]);
		expect(validateProductEmails(JSON.stringify(zusatz("Als JSON-Text")))).toEqual([]);
	});

	it("unbekannte Platzhalter, fehlende Pflichtbausteine und fremde Formate werden gemeldet", () => {
		expect(validateProductEmails(zusatz("{kunde.passwort}"))[0]!.at).toMatch(/^zusatz\.du\./);
		const missing: ProductEmails = { ...own, eigene: { aktiv: true, du: { ...ORDER.standard.du, bloecke: [{ type: "text", content: [{ text: "Nur Text" }] }] } } };
		expect(validateProductEmails(missing).map((i) => i.message).join(" ")).toContain("Bestellübersicht");
		expect(validateProductEmails({ foo: 1 })[0]!.message).toContain("Unbekanntes Format");
		expect(validateProductEmails({ ...zusatz("Text"), template: "gibt.es-nicht" })[0]!.at).toBe("template");
		// ohne Zusatz und eigene Bestellbestätigung ist die Vorlage egal (z. B. nur eigene Mails)
		expect(validateProductEmails({ v: 1, template: "gibt.es-nicht" })).toEqual([]);
	});
});

describe("Bestellbestätigung mit Produkten", () => {
	it("Zusätze in Warenkorb-Reihenfolge, je mit eigenem Produkttitel", async () => {
		const r = await renderTemplate(ORDER.id, VARS, {
			...ctx,
			products: [
				{ emails: zusatz("Zu {produkt.titel}: Zugang folgt."), produkt: { titel: "Kurs A" } },
				{ emails: null, produkt: { titel: "Ohne Texte" } },
				{ emails: zusatz("Zu {produkt.titel}: Buch kommt per Post."), produkt: { titel: "Buch B" } },
			],
		});
		expect(r.templateVersion).toBe("standard");
		const a = r.text.indexOf("Zu Kurs A: Zugang folgt.");
		const b = r.text.indexOf("Zu Buch B: Buch kommt per Post.");
		expect(a).toBeGreaterThan(0);
		expect(b).toBeGreaterThan(a);
	});

	it("eigene Bestellbestätigung nur bei genau einem Produkt", async () => {
		const one = await renderTemplate(ORDER.id, VARS, { ...ctx, products: [{ emails: own, produkt: { titel: "Kurs A" } }] });
		expect(one.subject).toBe("Willkommen im Kurs Kurs A");
		expect(one.templateVersion).toBe("produkt");
		const two = await renderTemplate(ORDER.id, VARS, { ...ctx, products: [{ emails: own, produkt: { titel: "Kurs A" } }, { emails: null, produkt: { titel: "B" } }] });
		expect(two.subject).toBe("Deine Bestellung 2026-00042");
		expect(two.templateVersion).toBe("standard");
	});

	it("ungültiger Zusatz entfällt mit Warnung ohne Werte, die Mail geht trotzdem", async () => {
		const warnings: unknown[] = [];
		const log = { info: () => {}, debug: () => {}, error: () => {}, warn: (m: string, d?: unknown) => warnings.push({ m, d }) };
		const r = await renderTemplate(ORDER.id, VARS, { ...ctx, log: log as never, products: [{ emails: zusatz("{geheim.wert}"), produkt: { titel: "Kurs A" } }] });
		expect(r.subject).toBe("Deine Bestellung 2026-00042");
		expect(JSON.stringify(warnings)).toContain("Zusatz eines Produkts ungültig");
		expect(JSON.stringify(warnings)).not.toContain("Kurs A");
	});
});

describe("Routen des Feld-Widgets", () => {
	const plugin = createPlugin() as unknown as { routes: Record<string, { handler: (c: never) => Promise<unknown> }> };
	beforeEach(() => registerManifests([ORDER]));

	it("Redakteur:in bekommt Platzhalter mit produkt.* und eine Vorschau; Fehler mit Pfad", async () => {
		const { ctx: c } = fakeCtx({ role: 40 });
		c.input = { template: ORDER.id } as never;
		const info = (await plugin.routes["mails/product-info"]!.handler(c as never)) as { ok: true; variablen: { name: string }[] };
		expect(info.variablen.map((v) => v.name)).toContain("produkt.titel");

		c.input = { template: ORDER.id, anrede: "du", emails: own, titel: "Mein Kurs" } as never;
		const p = (await plugin.routes["mails/product-preview"]!.handler(c as never)) as { ok: true; subject: string };
		expect(p.subject).toBe("Willkommen im Kurs Mein Kurs");

		c.input = { template: ORDER.id, anrede: "du", emails: own, titel: "Mein Kurs", mitWeiteren: true } as never;
		expect(((await plugin.routes["mails/product-preview"]!.handler(c as never)) as { subject: string }).subject).toBe("Deine Bestellung 2026-00042");

		c.input = { template: ORDER.id, anrede: "du", emails: zusatz("{x.y}") } as never;
		const bad = (await plugin.routes["mails/product-preview"]!.handler(c as never)) as { ok: false; issues: { at: string }[] };
		expect(bad.ok).toBe(false);
		expect(bad.issues[0]!.at).toMatch(/^zusatz\.du\.bloecke\[0\]/);
	});

	it("Rolle unter 40: kein Zugriff", async () => {
		const { ctx: c } = fakeCtx({ role: 30 });
		c.input = { template: ORDER.id } as never;
		expect(await plugin.routes["mails/product-info"]!.handler(c as never)).toMatchObject({ ok: false, error: "FORBIDDEN" });
	});
});

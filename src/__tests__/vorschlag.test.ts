/** „Vorschlag der KI“ (0.7.0): Fremdes und Kontodaten einer KI gelten erst nach dem Klick eines Menschen. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ohneFremdeBilder } from "../mails";
import { MCP_TOOLS } from "../mcp";
import { createPlugin } from "../plugin";
import { registerManifests } from "../templates/registry";
import type { Block, MailContent } from "../templates/types";
import { ORDER } from "./fixtures";
import { fakeCtx, KEY, withProcessEnv } from "./helpers";

const IBAN = "DE89370400440532013000";
const FREMD = "https://kalender.example.org/erst";
const KV = `vorschlag:${ORDER.id}:du`;
const MAIL = `settings:mail:${ORDER.id}`;

const plugin = createPlugin() as unknown as { routes: Record<string, { handler: (ctx: never) => Promise<unknown>; methods?: string[]; permission?: string }> };
type Fake = ReturnType<typeof fakeCtx>;
type Antwort = Record<string, any>;

const base = ORDER.standard.du;
const mit = (...bloecke: unknown[]): MailContent => ({ ...base, bloecke: [...base.bloecke, ...(bloecke as Block[])] });
const text = (t: string) => ({ type: "text", content: [{ text: t }] });
const button = (url = FREMD, label = "Termin buchen") => ({ type: "button", label, url });
const bild = (src: string) => ({ type: "image", src, alt: "Banner" });

async function call(route: string, f: Fake, input: object = {}): Promise<Antwort> {
	f.ctx.input = { id: ORDER.id, anrede: "du", ...input } as never;
	return (await plugin.routes[route]!.handler(f.ctx as never)) as Antwort;
}
const get = (f: Fake, input: object = {}) => call("mails/get", f, input);
/** Mit der aktuellen Revision speichern */
const save = async (f: Fake, content: MailContent, input: object = {}) => call("mails/save", f, { content, ...input, revision: (await get(f, input)).revision });

function pair(role = 40) {
	const mensch = fakeCtx({ role });
	const ki = { ...mensch, ctx: { ...mensch.ctx, request: fakeCtx({ token: true }).ctx.request } } as Fake;
	return { mensch, ki };
}

let restore: () => void;
beforeEach(() => {
	restore = withProcessEnv({ EMDASH_ENCRYPTION_KEY: KEY, SMTP_HOST: undefined, SMTP_USER: undefined, SMTP_PASS: undefined });
	registerManifests([ORDER]);
});
afterEach(() => restore());

describe("Speichern durch die KI", () => {
	it("Fremdes macht die ganze Fassung zum Vorschlag, die geltende Mail bleibt", async () => {
		for (const [block, grund] of [[button(), "1 fremder Link"], [bild("https://bilder.example.net/a.png"), "1 fremdes Bild"], [text(`Konto ${IBAN}`), "1 Bankverbindung"], [text("Konto 532013000, BLZ 37040044"), "1 Bankverbindung"], [text("Ruf an: 0800 1234567"), "1 Telefonnummer"], [text("hilfe@evil.example"), "1 E-Mail-Adresse"]] as const) {
			const { mensch, ki } = pair();
			const content = { ...mit(block), betreff: "Neuer Betreff" };
			const r = await save(ki, content);
			expect(r, grund).toMatchObject({ ok: true, gespeichertAls: "vorschlag", gilt: false, custom: null, content: base, wartet: [{ at: expect.any(String) }] });
			expect(r.message).toContain(`gilt noch nicht: ${grund}.`);
			expect(mensch.kv.has(MAIL)).toBe(false);
			expect(await get(mensch)).toMatchObject({ content: base, versions: [], vorschlag: { content, by: "admin@example.com", veraltet: false, neu: [{}] } });
			expect(mensch.logs.map((l) => [l.action, l.message])).toEqual([["mail_proposed", `KI: Vorschlag für Mail „Bestellbestätigung (Du)“: ${grund}`]]);
		}
	});

	it("alles andere gilt sofort", async () => {
		const { mensch, ki } = pair();
		for (const block of [text("Bis bald am 01.01.2027!"), button("{seite.url}/kurse"), button("https://example.com/kurse"), bild("https://example.com/a.png"), bild("/_emdash/api/media/file/01ABC.jpg")]) {
			const r = await save(ki, mit(block));
			expect(r, JSON.stringify(block)).toMatchObject({ ok: true, custom: { ki: true }, vorschlag: null });
			expect(r).not.toHaveProperty("gespeichertAls");
		}
		expect(mensch.kv.has(KV)).toBe(false);
	});

	it("ein Mensch speichert Fremdes sofort; danach darf die KI den Rest ändern, ein weiteres Ziel wartet", async () => {
		const { mensch, ki } = pair();
		expect(await save(mensch, mit(button(), text(IBAN)))).toMatchObject({ ok: true, custom: { version: 1, ki: false } });
		expect(await save(ki, { ...mit(button(), text(IBAN)), betreff: "Neu" })).toMatchObject({ custom: { version: 2, ki: true } });
		expect(await save(ki, mit(button(`${FREMD}/2`), text(IBAN)))).toMatchObject({ gespeichertAls: "vorschlag", custom: { version: 2 }, wartet: [{ ziel: `${FREMD}/2` }] });
	});

	it("auch über eine alte Version; zurück auf Standard gilt sofort", async () => {
		const { mensch, ki } = pair();
		await save(mensch, mit(button()));
		await save(mensch, mit(text("ohne")));
		const r = await call("mails/restore", ki, { version: 1, revision: (await get(ki)).revision });
		expect(r).toMatchObject({ gespeichertAls: "vorschlag", custom: { version: 2 }, vorschlag: { from: 1, neu: [{ ziel: FREMD }] } });
		expect(await call("mails/reset", ki, { revision: r.revision })).toMatchObject({ ok: true, custom: null, vorschlag: { veraltet: true } });
		const s = await get(mensch);
		expect(await call("mails/proposal-accept", mensch, { kennung: s.vorschlag.kennung, revision: s.revision })).toMatchObject({ ok: true, versions: [{ version: 4, ki: true, changes: ["Version 1 wiederhergestellt", expect.anything()] }, {}, {}, {}] });
	});

	it("eine kaputte eigene Fassung zählt nicht als geltend, dann geht der Standardtext raus", async () => {
		const { mensch, ki } = pair();
		await save(mensch, mit(button()));
		const alt = mensch.kv.get(MAIL) as { value?: { du: { content: MailContent } } } & { du?: { content: MailContent } };
		const fassung = (alt.value ?? alt) as { du: { content: MailContent } };
		fassung.du.content = { ...fassung.du.content, betreff: "{gibt.es.nicht}" };
		expect(await get(mensch)).toMatchObject({ status: { problem: expect.any(String) } });
		expect(await save(ki, mit(button()))).toMatchObject({ gespeichertAls: "vorschlag" });
	});

	it("höchstens ein Vorschlag je Mail und Anrede; ein neuer Inhalt bekommt eine neue Kennung", async () => {
		const { mensch, ki } = pair();
		await save(ki, mit(button()));
		const eins = (await get(mensch)).vorschlag.kennung;
		await save(ki, mit(button()));
		expect((await get(mensch)).vorschlag.kennung).toBe(eins);
		expect(mensch.logs).toHaveLength(1);
		await save(ki, mit(button(`${FREMD}/2`)));
		expect((await get(mensch)).vorschlag).toMatchObject({ kennung: expect.not.stringMatching(eins), neu: [{ ziel: `${FREMD}/2` }] });
		await save(ki, { ...ORDER.standard.sie!, vorschau: "evil.example" }, { anrede: "sie" });
		expect([...mensch.kv.keys()].filter((k) => k.startsWith("vorschlag:")).sort()).toEqual([KV, `vorschlag:${ORDER.id}:sie`]);
		expect(await get(mensch)).toMatchObject({ otherVorschlag: true });
		const { mails } = await call("mails/list", mensch);
		expect(mails.find((m: Antwort) => m.id === ORDER.id).status).toMatchObject({ du: { vorschlag: true, custom: false }, sie: { vorschlag: true } });
	});

	it("Konflikt, Zeichen für die Schreibrichtung und Fehler im Inhalt werden kein Vorschlag", async () => {
		const { ki } = pair();
		expect(await call("mails/save", ki, { content: mit(button()), revision: "alt" })).toMatchObject({ ok: false, error: "CONFLICT" });
		expect(await save(ki, mit(button(), text("a\u202eb")))).toMatchObject({ ok: false, error: "INVALID", message: expect.stringContaining("U+202E") });
		expect(await save(ki, mit(button("javascript:alert(1)")))).toMatchObject({ ok: false, error: "INVALID" });
		expect(ki.kv.size).toBe(0);
	});

	it("Vorschau nennt, was warten würde; die Testmail geht damit nicht raus", async () => {
		const { mensch, ki } = pair();
		const content = mit(button());
		expect(await call(MCP_TOOLS.emails_preview.route, ki, { content })).toMatchObject({ ok: true, wartet: [{ ziel: FREMD }], hinweis: expect.stringContaining("nur ein Vorschlag: 1 fremder Link") });
		expect(await call(MCP_TOOLS.emails_test.route, ki, { content })).toMatchObject({ ok: false, error: "WAITS", wartet: [{ ziel: FREMD }] });
		expect(await call("mails/preview", mensch, { content })).not.toHaveProperty("wartet");
		expect(await call("mails/test", mensch, { content })).toMatchObject({ error: "SEND_FAILED", kind: "config" });
	});

	it("die KI sieht ihren Vorschlag, aber kein Konto", async () => {
		const { ki } = pair();
		const r = await save(ki, mit(button()));
		for (const x of [r, await get(ki)]) {
			expect(x.vorschlag).toMatchObject({ content: mit(button()), neu: [{ ziel: FREMD }] });
			expect(JSON.stringify(x)).not.toContain("admin@example.com");
		}
	});
});

describe("Übernehmen und Verwerfen", () => {
	it("übernommen: neue Version der KI mit dem Namen der Person, Vorschlag weg", async () => {
		const { mensch, ki } = pair();
		await save(ki, mit(button()));
		mensch.ctx.user = { ...mensch.ctx.user!, email: "mensch@example.com" } as never;
		const s = await get(mensch);
		const r = await call("mails/proposal-accept", mensch, { kennung: s.vorschlag.kennung, revision: s.revision });
		expect(r).toMatchObject({ ok: true, content: mit(button()), vorschlag: null, custom: { version: 1, ki: true, updatedBy: "admin@example.com", uebernommenVon: "mensch@example.com" }, versions: [{ version: 1, ki: true, by: "admin@example.com", uebernommenVon: "mensch@example.com" }] });
		expect(mensch.kv.has(KV)).toBe(false);
		expect(mensch.logs.at(-1)).toMatchObject({ action: "mail_proposal_accepted", by: "mensch@example.com" });
		// Für die KI ohne Konten, und was jetzt gilt, ist nicht mehr neu
		expect(JSON.stringify(await get(ki))).not.toMatch(/(admin|mensch)@example\.com/);
		expect(await save(ki, { ...mit(button()), betreff: "Neu" })).toMatchObject({ custom: { version: 2 } });
	});

	it("verworfen: die Mail bleibt, wie sie ist", async () => {
		const { mensch, ki } = pair();
		await save(ki, mit(button()));
		const s = await get(mensch);
		expect(await call("mails/proposal-discard", mensch, { kennung: s.vorschlag.kennung })).toMatchObject({ ok: true, content: base, vorschlag: null, custom: null });
		expect(mensch.kv.size).toBe(0);
		expect(mensch.logs.at(-1)).toMatchObject({ action: "mail_proposal_discarded" });
	});

	it("nie mit einem Token, auch nicht mit Admin-Konto", async () => {
		const { mensch, ki } = pair(50);
		await save(ki, mit(button()));
		const s = await get(mensch);
		const vorher = JSON.stringify([...mensch.kv]);
		for (const route of ["mails/proposal-accept", "mails/proposal-discard", "mails/proposal-preview"]) {
			await expect(call(route, ki, { kennung: s.vorschlag.kennung, revision: s.revision }), route).rejects.toMatchObject({ status: 403 });
			expect(plugin.routes[route]!.methods, route).toEqual(["POST"]);
			expect(Object.values(MCP_TOOLS).map((t) => t.route)).not.toContain(route);
		}
		expect(JSON.stringify([...mensch.kv])).toBe(vorher);
	});

	it("nur mit dem Recht, Mails zu bearbeiten", async () => {
		const { mensch, ki } = pair(50);
		await save(ki, mit(button()));
		const s = await get(mensch);
		const { ctx } = fakeCtx({ role: 30 });
		const andere = { ...mensch, ctx: { ...mensch.ctx, user: ctx.user } } as Fake;
		for (const route of ["mails/proposal-accept", "mails/proposal-discard"]) expect(await call(route, andere, { kennung: s.vorschlag.kennung, revision: s.revision }), route).toMatchObject({ ok: false, error: "FORBIDDEN" });
		expect(mensch.kv.has(KV)).toBe(true);
		// Mails von EmDash selbst nur mit Admin-Konto
		const redaktion = fakeCtx({ role: 40 });
		for (const route of ["mails/proposal-accept", "mails/proposal-discard"]) await expect(call(route, redaktion, { id: "emdash.invite", kennung: "x", revision: null }), route).rejects.toMatchObject({ status: 403 });
	});

	it("nur genau der angezeigte Vorschlag auf genau der angezeigten Mail", async () => {
		const { mensch, ki } = pair();
		await save(ki, mit(button()));
		const alt = await get(mensch);
		// Die KI ersetzt den Vorschlag
		await save(ki, mit(button(`${FREMD}/2`)));
		for (const kennung of [alt.vorschlag.kennung, undefined, null, "", {}]) {
			for (const route of ["mails/proposal-accept", "mails/proposal-discard", "mails/proposal-preview"]) expect(await call(route, mensch, { kennung, revision: alt.revision }), route).toMatchObject({ ok: false, error: "CONFLICT" });
		}
		// Ein Mensch ändert die Mail
		const neu = await get(mensch);
		await save(mensch, mit(text("Von Hand")));
		expect(await call("mails/proposal-accept", mensch, { kennung: neu.vorschlag.kennung, revision: neu.revision })).toMatchObject({ ok: false, error: "CONFLICT", message: expect.stringContaining("inzwischen geändert") });
		const jetzt = await get(mensch);
		expect(jetzt).toMatchObject({ content: mit(text("Von Hand")), vorschlag: { veraltet: true } });
		expect(await call("mails/proposal-accept", mensch, { kennung: jetzt.vorschlag.kennung, revision: jetzt.revision })).toMatchObject({ ok: true, content: mit(button(`${FREMD}/2`)), custom: { version: 2 } });
	});

	it("die KI speichert danach Harmloses: gilt sofort, der Vorschlag bleibt offen", async () => {
		const { mensch, ki } = pair();
		await save(ki, mit(button()));
		expect(await save(ki, mit(text("Bis bald")))).toMatchObject({ custom: { version: 1 }, vorschlag: { veraltet: true, neu: [{ ziel: FREMD }] } });
		expect(mensch.kv.has(KV)).toBe(true);
	});

	it("steht alles Fremde inzwischen in der Mail, wartet der Vorschlag mit leerer Liste weiter", async () => {
		const { mensch, ki } = pair();
		await save(ki, { ...mit(button()), betreff: "Von der KI" });
		await save(mensch, mit(button()));
		expect((await get(mensch)).vorschlag).toMatchObject({ neu: [], veraltet: true });
	});

	it("gleicht der Vorschlag der geltenden Fassung, ist er erledigt und wird aufgeräumt (Abbruch beim Übernehmen)", async () => {
		const { mensch, ki } = pair();
		await save(ki, mit(button()));
		const rest = mensch.kv.get(KV);
		await save(mensch, mit(button()));
		mensch.kv.set(KV, rest as never);
		const { mails } = await call("mails/list", mensch);
		expect(mails.find((m: Antwort) => m.id === ORDER.id).status.du.vorschlag).toBe(false);
		expect((await get(mensch)).vorschlag).toBeNull();
		expect(mensch.kv.has(KV)).toBe(false);
	});

	it("passt der Vorschlag nicht mehr zur Vorlage, bleibt er liegen und gilt nicht", async () => {
		const { mensch, ki } = pair();
		await save(ki, mit(button()));
		const roh = mensch.kv.get(KV) as { value?: { content: MailContent } } & { content?: MailContent };
		const v = (roh.value ?? roh) as { content: MailContent };
		v.content = { ...v.content, betreff: "{gibt.es.nicht}" };
		const s = await get(mensch);
		expect(await call("mails/proposal-accept", mensch, { kennung: s.vorschlag.kennung, revision: s.revision })).toMatchObject({ ok: false, error: "INVALID", message: expect.stringContaining("passt nicht mehr") });
		expect(await get(mensch)).toMatchObject({ custom: null, vorschlag: { kennung: s.vorschlag.kennung } });
	});

	it("im Protokoll stehen keine Adressen, Nummern oder Kontodaten", async () => {
		const { mensch, ki } = pair();
		await save(ki, mit(button(), text(`${IBAN} 0800 1234567 hilfe@evil.example`)));
		const s = await get(mensch);
		await call("mails/proposal-accept", mensch, { kennung: s.vorschlag.kennung, revision: s.revision });
		expect(mensch.logs).toHaveLength(2);
		expect(mensch.logs.map((l) => l.message).join()).not.toMatch(/kalender|evil|DE89|0800/);
	});
});

describe("Vorschau des Vorschlags", () => {
	it("lädt fremde Bilder nicht, zeigt aber ihre Adresse", async () => {
		const { mensch, ki } = pair();
		await save(ki, mit(bild("https://bilder.example.net/a.png?x=1&y=2"), bild("https://example.com/eigen.png")));
		const s = await get(mensch);
		const r = await call("mails/proposal-preview", mensch, { kennung: s.vorschlag.kennung });
		expect(r).toMatchObject({ ok: true, subject: expect.any(String), text: expect.any(String) });
		expect(r.html).not.toMatch(/<img[^>]+bilder\.example\.net/);
		expect(r.html).toContain("nicht geladen:<br>https://bilder.example.net/a.png?x=1&amp;y=2");
		// Lesbar auch im Dunkelmodus: Nur Klassen aus der Vorlage bekommen dort eine helle Schrift
		expect(r.html).toMatch(/<span class="em-text"[^>]*>Fremdes Bild/);
		expect(r.html).toMatch(/prefers-color-scheme: dark\)\{[^@]*\.em-text,/);
		expect(r.html).toContain('src="https://example.com/eigen.png"');
		expect(r.html).toMatch(/^[\s\S]{0,400}<head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: https:\/\/example\.com/);
	});

	it("ohne Website-Adresse bleibt nur, was in der Mail selbst steckt", () => {
		const html = ohneFremdeBilder('<head></head><img alt="a" src="https://x.example/a.png"><img src="data:image/png;base64,AA">', { origin: null, logo: null, logoDark: null });
		expect(html).toContain("img-src data:;");
		expect(html.match(/<img /g)).toHaveLength(1);
	});
});

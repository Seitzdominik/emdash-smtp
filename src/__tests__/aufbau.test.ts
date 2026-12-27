/** Aufbau der Bausteine für KI-Programme und Bilder aus der Medienbibliothek (0.6.0). */
import { beforeEach, describe, expect, it } from "vitest";
import { MCP_TOOLS } from "../mcp";
import { createPlugin } from "../plugin";
import { BAUSTEINE, bausteinAufbau, MEDIA_PATH_RE, SCHRITT, TEXTSTUECK } from "../templates/aufbau";
import { clearBrandCache } from "../templates/brand";
import { registerManifests } from "../templates/registry";
import { renderMail } from "../templates/render";
import { EDITOR_BLOCK_TYPES, type Block, type MailContent } from "../templates/types";
import { completeMedia, validateBlocks, validateContent } from "../templates/validate";
import { BRAND, ORDER, SETTINGS, VARS } from "./fixtures";
import { fakeCtx } from "./helpers";

type Route = { handler: (ctx: never) => Promise<unknown> };
const plugin = createPlugin() as unknown as { routes: Record<string, Route> };
type Ctx = ReturnType<typeof fakeCtx>["ctx"];

/** Wie eine KI: Eingabe durch das Schema des Werkzeugs, Aufruf mit Token */
async function tool<T>(name: keyof typeof MCP_TOOLS, ctx: Ctx, input: unknown): Promise<T> {
	const t = MCP_TOOLS[name];
	ctx.input = t.input.parse(input) as never;
	return (await plugin.routes[t.route]!.handler(ctx as never)) as T;
}

interface Beschrieben {
	felder: Record<string, { pflicht: boolean; werte: string; beschreibung: string }>;
	genauEinesVon?: string[];
	beispiel: Block & Record<string, unknown>;
}
interface Mail {
	content: MailContent;
	revision: string | null;
	bausteine: { name: string }[];
	aufbau: { hinweis: string; bausteine: Record<string, Beschrieben> };
}

const PATH = "/_emdash/api/media/file/01JGXYZ.jpg";
const image = (src: string): Block => ({ type: "image", src, alt: "Bild" });

describe("Aufbau der Bausteine", () => {
	beforeEach(() => {
		clearBrandCache();
		registerManifests([ORDER]);
	});

	it("emails_get und product_emails_info beschreiben jeden freien Baustein und nennen, was die Vorlage vorgibt", async () => {
		const { ctx } = fakeCtx({ role: 40, token: true });
		const mail = await tool<Mail>("emails_get", ctx, { id: ORDER.id });
		expect(Object.keys(mail.aufbau.bausteine)).toEqual([...EDITOR_BLOCK_TYPES]);
		expect(mail.aufbau.hinweis).toContain("Aussehen, Schrift, Farben und Fußzeile kommen aus der Vorlage und lassen sich über die KI nicht ändern.");
		const info = await tool<Mail>("product_emails_info", ctx, { template: ORDER.id });
		expect(info.aufbau).toEqual(mail.aufbau);
	});

	it("Beispiele bestehen die Prüfung und haben nur beschriebene Felder", () => {
		for (const [type, b] of Object.entries(bausteinAufbau().bausteine) as unknown as [string, Beschrieben][]) {
			expect(b.beispiel.type).toBe(type);
			expect(validateBlocks([b.beispiel], { variablen: [] }), type).toEqual([]);
			for (const feld of Object.keys(b.beispiel)) if (feld !== "type") expect(b.felder, `${type}.${feld}`).toHaveProperty(feld);
		}
	});

	it("Pflichtangaben stimmen mit der Prüfung überein, falsche Werte fallen in jedem Feld auf", () => {
		for (const [type, b] of Object.entries(bausteinAufbau().bausteine) as unknown as [string, Beschrieben][]) {
			for (const [feld, f] of Object.entries(b.felder)) {
				const { [feld]: _, ...ohne } = b.beispiel;
				const wert = validateBlocks([{ ...b.beispiel, [feld]: 5 }], { variablen: [] });
				if (b.genauEinesVon) {
					expect(validateBlocks([{ type }], { variablen: [] }), `${type} ohne beides`).toHaveLength(1);
					continue;
				}
				expect(validateBlocks([ohne], { variablen: [] }).length > 0, `${type} ohne ${feld}`).toBe(f.pflicht);
				expect(wert.length, `${type}.${feld} mit falschem Wert`).toBeGreaterThan(0);
			}
		}
		for (const [felder, wrap, gut] of [
			[TEXTSTUECK, (s: unknown) => ({ type: "text", content: [s] }), { text: "a", bold: true, italic: true, link: "https://example.com" }],
			[SCHRITT, (s: unknown) => ({ type: "steps", items: [s] }), { title: "a", content: [{ text: "b" }] }],
		] as const) {
			expect(validateBlocks([wrap(gut)], { variablen: [] })).toEqual([]);
			for (const [feld, f] of Object.entries(felder)) {
				const { [feld]: _, ...ohne } = gut as Record<string, unknown>;
				expect(validateBlocks([wrap(ohne)], { variablen: [] }).length > 0, `ohne ${feld}`).toBe(f.pflicht);
				expect(validateBlocks([wrap({ ...gut, [feld]: 5 })], { variablen: [] }).length, feld).toBeGreaterThan(0);
			}
		}
	});

	it("eine KI kann nur mit emails_get eine Mail mit allen Bausteinen speichern", async () => {
		const { ctx } = fakeCtx({ role: 40, token: true });
		const mail = await tool<Mail>("emails_get", ctx, { id: ORDER.id, anrede: "du" });
		const content = {
			betreff: "Neu",
			vorschau: "",
			bloecke: [...Object.values(mail.aufbau.bausteine).map((b) => b.beispiel), ...mail.bausteine.map((b) => ({ type: "required", id: b.name }))],
		};
		expect(await tool("emails_preview", ctx, { id: ORDER.id, anrede: "du", content })).toMatchObject({ ok: true, subject: "Neu" });
		const saved = await tool<Mail & { ok: boolean }>("emails_update", ctx, { id: ORDER.id, anrede: "du", content, revision: mail.revision });
		expect(saved.ok).toBe(true);
		expect(saved.content.bloecke).toHaveLength(content.bloecke.length);
	});
});

describe("Bilder aus der Medienbibliothek", () => {
	beforeEach(() => {
		clearBrandCache();
		registerManifests([ORDER]);
	});

	it("nur genau dieser Pfad gilt, alles andere ohne https:// nicht", () => {
		for (const src of [PATH, "/_emdash/api/media/file/01JGXYZ.01JGABC.png", "https://cdn.example.com/a.png"]) expect(validateBlocks([image(src)], ORDER), src).toEqual([]);
		for (const src of [
			"/bild.jpg",
			"bild.jpg",
			"//evil.example/_emdash/api/media/file/a.jpg",
			"_emdash/api/media/file/a.jpg",
			"/_emdash/api/media/file/",
			"/_emdash/api/media/file/../../admin",
			"/_emdash/api/media/file/a/../b.jpg",
			"/_emdash/api/media/file/ordner/a.jpg",
			"/_emdash/api/media/file/..",
			"/_emdash/api/media/file/%2e%2e",
			"/_emdash/api/media/file/a.jpg?x=1",
			"/_emdash/api/media/file/a.jpg#x",
			"/_emdash/api/media/file/a.jpg\n",
			"/_emdash/api/media/file/{kunde.email}",
			"/_emdash/api/media",
			"http://example.com/_emdash/api/media/file/a.jpg",
			"data:image/png;base64,AAAA",
		]) {
			expect(validateBlocks([image(src)], ORDER), src).toHaveLength(1);
			expect(MEDIA_PATH_RE.test(src), src).toBe(false);
		}
		// Als Link bleibt der Pfad verboten
		expect(validateBlocks([{ type: "button", label: "x", url: PATH }], ORDER)).toHaveLength(1);
	});

	it("Speichern ergänzt die Adresse der Website, auch beim Vorschaubild eines Videos; die Eingabe bleibt unverändert", async () => {
		const { ctx } = fakeCtx({ role: 40, token: true });
		const mail = await tool<Mail>("emails_get", ctx, { id: ORDER.id, anrede: "du" });
		const video: Block = { type: "video", url: "https://example.org/v", thumbnail: PATH, title: "Video" };
		const content = { ...mail.content, bloecke: [image(PATH), video, image("https://cdn.example.com/a.png"), ...mail.content.bloecke] };
		const before = JSON.stringify(content);
		const saved = await tool<Mail>("emails_update", ctx, { id: ORDER.id, anrede: "du", content, revision: mail.revision });
		expect(saved.content.bloecke.slice(0, 3)).toEqual([image(`https://example.com${PATH}`), { ...video, thumbnail: `https://example.com${PATH}` }, image("https://cdn.example.com/a.png")]);
		expect(saved.content.bloecke.slice(3)).toEqual(mail.content.bloecke);
		expect(JSON.stringify(content)).toBe(before);
	});

	it("ohne https-Adresse der Website klare Meldung in Vorschau und beim Speichern, nichts wird gespeichert", async () => {
		for (const url of ["http://localhost:4321", ""]) {
			clearBrandCache();
			const { ctx, kv } = fakeCtx({ role: 40, token: true });
			ctx.site.url = url;
			const content = { ...ORDER.standard.du, bloecke: [image(PATH), ...ORDER.standard.du.bloecke] };
			for (const r of [await tool("emails_preview", ctx, { id: ORDER.id, anrede: "du", content }), await tool("emails_update", ctx, { id: ORDER.id, anrede: "du", content, revision: null })]) {
				expect(r).toMatchObject({ ok: false, error: "INVALID", issues: [{ at: "bloecke[0].src", message: expect.stringContaining("https://") }] });
			}
			expect(kv.size).toBe(0);
		}
	});

	it("im Produktfeld ergänzt erst der Versand die Adresse, weil dort der Shop speichert", () => {
		const content: MailContent = { ...ORDER.standard.du, bloecke: [image(PATH), { type: "video", url: "https://example.org/v", thumbnail: PATH, title: "V" }, ...ORDER.standard.du.bloecke] };
		expect(validateContent(content, ORDER)).toEqual([]);
		const html = (origin: string | null) => renderMail({ manifest: ORDER, content, vars: { ...VARS, seite: { name: "x", url: origin ?? "" } }, brand: { ...BRAND, origin }, settings: SETTINGS as never, anrede: "du" }).html;
		expect(html("https://shop.example").split(`src="https://shop.example${PATH}"`)).toHaveLength(3);
		expect(html(null)).not.toContain(PATH);
	});

	it("jedes Bildfeld aus der Tabelle wird ergänzt", () => {
		for (const [type, b] of Object.entries(BAUSTEINE)) {
			const bilder = Object.entries(b.felder as Record<string, { art: string }>).filter(([, f]) => f.art === "bild");
			if (!bilder.length) continue;
			const { content, issues } = completeMedia({ betreff: "", vorschau: "", bloecke: [b.beispiel as Block] }, "https://a.example");
			expect(issues).toEqual([]);
			for (const [feld] of bilder) expect((content.bloecke[0] as unknown as Record<string, string>)[feld], `${type}.${feld}`).toMatch(/^https:\/\/a\.example\/_emdash/);
		}
	});
});

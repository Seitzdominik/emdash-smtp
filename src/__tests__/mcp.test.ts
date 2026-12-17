/** MCP-Werkzeuge (0.2.3): Liste, Vorschau ohne HTML, Produktfeld prüfen, Rollen. */
import { beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { MCP_TOOLS } from "../mcp";
import { createPlugin } from "../plugin";
import { registerManifests } from "../templates/registry";
import { ORDER } from "./fixtures";
import { fakeCtx } from "./helpers";

type Route = { handler: (ctx: never) => Promise<unknown>; permission?: string; methods?: string[] };
const plugin = createPlugin() as unknown as { routes: Record<string, Route>; mcp: { tools: Record<string, { route: string; input: z.ZodType }> } };

async function tool(name: keyof typeof MCP_TOOLS, input: unknown, role = 40) {
	const { ctx } = fakeCtx({ role });
	const t = plugin.mcp.tools[name]!;
	ctx.input = t.input.parse(input) as never;
	return plugin.routes[t.route]!.handler(ctx as never);
}

describe("MCP-Werkzeuge", () => {
	beforeEach(() => registerManifests([ORDER]));

	it("jedes Werkzeug zeigt auf eine POST-fähige Route ab Rolle 40", () => {
		for (const [name, t] of Object.entries(plugin.mcp.tools)) {
			const r = plugin.routes[t.route];
			expect(r, name).toBeDefined();
			expect(r!.permission, name).toBe("content:edit_any");
			expect(!r!.methods || r!.methods.includes("POST"), name).toBe(true);
		}
	});

	it("Liste und Vorschau ohne HTML", async () => {
		const list = (await tool("emails_list", {})) as { mails: { id: string }[] };
		expect(list.mails.map((m) => m.id)).toContain(ORDER.id);
		const p = (await tool("emails_preview", { id: ORDER.id, anrede: "du" })) as Record<string, unknown>;
		expect(p.ok).toBe(true);
		expect(p.subject).toBe("Deine Bestellung 2026-00042");
		expect(p).not.toHaveProperty("html");
		expect(String(p.text)).toContain("Hallo Kim");
	});

	it("Entwurf mit Fehler meldet issues mit Pfad", async () => {
		const p = (await tool("emails_preview", { id: ORDER.id, content: { betreff: "{gibt.es.nicht}", bloecke: [] } })) as { ok: boolean; issues: { at: string }[] };
		expect(p.ok).toBe(false);
		expect(p.issues.map((i) => i.at)).toContain("betreff");
	});

	it("Produktfeld prüfen und Vorschau", async () => {
		const good = { v: 1, template: ORDER.id, zusatz: { du: [{ type: "text", content: [{ text: "Zu {produkt.titel}" }] }] } };
		expect(await tool("product_emails_check", { emails: good })).toEqual({ ok: true, issues: [] });
		const bad = (await tool("product_emails_check", { emails: { ...good, zusatz: { du: [{ type: "text", content: [{ text: "{x.y}" }] }] } } })) as { ok: boolean };
		expect(bad.ok).toBe(false);
		const p = (await tool("product_emails_preview", { emails: good, titel: "Kurs A" })) as Record<string, unknown>;
		expect(p).not.toHaveProperty("html");
		expect(String(p.text)).toContain("Zu Kurs A");
	});

	it("Rolle 30 bekommt nichts", async () => {
		expect(await tool("emails_list", {}, 30)).toMatchObject({ ok: false, error: "FORBIDDEN" });
	});

	it("Testmail hat kein Adressfeld (geht nur an das eigene Konto)", () => {
		const shape = (MCP_TOOLS.emails_test.input as z.ZodObject).shape;
		expect(Object.keys(shape)).not.toContain("to");
		expect(Object.keys((MCP_TOOLS.product_emails_test.input as z.ZodObject).shape)).not.toContain("to");
	});
});

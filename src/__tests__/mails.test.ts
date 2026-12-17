/**
 * Seite „E-Mails“ (0.2.1): Rechte, Speichern mit Revision, Versionen (höchstens 50), Zurücksetzen,
 * Wiederherstellen, Versand mit eigener Fassung und Rückfall auf den Standard.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createPlugin } from "../plugin";
import { renderTemplate } from "../templates/api";
import { kvMailKey, MAX_VERSIONS, type MailOverrides } from "../templates/custom";
import { registerManifests } from "../templates/registry";
import type { MailContent, MailManifest } from "../templates/types";
import { BRAND, ORDER, SETTINGS, VARS } from "./fixtures";
import { fakeCtx, KEY, withProcessEnv } from "./helpers";

type Route = { handler: (ctx: never) => Promise<unknown> };
const plugin = createPlugin() as unknown as { routes: Record<string, Route> };
type Ctx = ReturnType<typeof fakeCtx>["ctx"];

async function call<T = Record<string, unknown>>(route: string, ctx: Ctx, input?: unknown): Promise<T> {
	ctx.input = input ?? null;
	return (await plugin.routes[route]!.handler(ctx as never)) as T;
}

interface EditorState {
	ok: true;
	content: MailContent;
	standard: MailContent;
	revision: string | null;
	custom: { version: number } | null;
	versions: Array<{ version: number; action: string; changes: string[]; standard: boolean }>;
	status: { custom: boolean; problem: string | null; outdated: boolean };
}

const ID = ORDER.id;
const edited = (c: MailContent, betreff: string): MailContent => ({ ...c, betreff });

describe("Seite E-Mails", () => {
	let restore: () => void;
	beforeEach(() => {
		restore = withProcessEnv({ EMDASH_ENCRYPTION_KEY: KEY, SMTP_HOST: undefined, SMTP_USER: undefined, SMTP_PASS: undefined });
		registerManifests([ORDER]);
	});
	afterEach(() => restore());

	it("Redakteur:in (40) sieht die Liste ohne die Mustermail und ohne Admin-Details", async () => {
		const { ctx } = fakeCtx({ role: 40 });
		const r = await call<{ ok: true; isAdmin: boolean; mails: Array<{ id: string; formen: string[]; status: { du: { custom: boolean } } }>; rejected: unknown[] }>("mails/list", ctx);
		expect(r.ok).toBe(true);
		expect(r.isAdmin).toBe(false);
		expect(r.mails.map((m) => m.id)).toEqual(["emdash.login-link", "emdash.invite", "emdash.signup", ID]);
		const order = r.mails.find((m) => m.id === ID)!;
		expect(order.formen).toEqual(["du", "sie"]);
		expect(order.status.du.custom).toBe(false);
		expect(r.rejected).toEqual([]);
	});

	it("Speichern legt Version 1 an, schreibt Protokoll und prüft die Revision", async () => {
		const { ctx, kv, logs } = fakeCtx({ role: 40 });
		const s0 = await call<EditorState>("mails/get", ctx, { id: ID, anrede: "du" });
		expect(s0.custom).toBeNull();
		expect(s0.content).toEqual(ORDER.standard.du);

		const s1 = await call<EditorState>("mails/save", ctx, { id: ID, anrede: "du", content: edited(s0.content, "Bestellung {bestellung.nummer} ist da"), revision: s0.revision });
		expect(s1.ok).toBe(true);
		expect(s1.custom?.version).toBe(1);
		expect(s1.versions).toMatchObject([{ version: 1, action: "saved", changes: ["Betreff"] }]);
		const stored = kv.get(kvMailKey(ID))!.value as MailOverrides;
		expect(stored.du?.content?.betreff).toBe("Bestellung {bestellung.nummer} ist da");
		expect(stored.sie).toBeUndefined();
		expect(logs.at(-1)).toMatchObject({ action: "mail_saved", by: "admin@example.com" });
		expect(logs.at(-1)!.message).toContain("Betreff");

		// alte Revision → Konflikt, nichts überschrieben
		expect(await call("mails/save", ctx, { id: ID, anrede: "du", content: edited(s0.content, "Andere"), revision: s0.revision })).toMatchObject({ ok: false, error: "CONFLICT" });
		// ohne Änderung → nichts zu speichern
		expect(await call("mails/save", ctx, { id: ID, anrede: "du", content: s1.content, revision: s1.revision })).toMatchObject({ ok: false, error: "UNCHANGED" });
	});

	it("Pflichtbausteine, unbekannte Platzhalter und unsichere Links werden abgelehnt", async () => {
		const { ctx } = fakeCtx({ role: 40 });
		const s0 = await call<EditorState>("mails/get", ctx, { id: ID, anrede: "du" });
		const without = { ...s0.content, bloecke: s0.content.bloecke.filter((b) => !(b.type === "required" && b.id === "anmeldung")) };
		const r1 = await call<{ ok: false; error: string; issues: Array<{ message: string }> }>("mails/save", ctx, { id: ID, anrede: "du", content: without, revision: s0.revision });
		expect(r1.error).toBe("INVALID");
		expect(r1.issues.map((i) => i.message).join(" ")).toContain("Anmeldelink");

		const unknown = { ...s0.content, bloecke: [...s0.content.bloecke, { type: "text", content: [{ text: "{kunde.passwort}" }] }] };
		expect(await call("mails/save", ctx, { id: ID, anrede: "du", content: unknown, revision: s0.revision })).toMatchObject({ ok: false, error: "INVALID" });

		const js = { ...s0.content, bloecke: [...s0.content.bloecke, { type: "button", label: "x", url: "javascript:alert(1)" }] };
		expect(await call("mails/save", ctx, { id: ID, anrede: "du", content: js, revision: s0.revision })).toMatchObject({ ok: false, error: "INVALID" });

		// Pflichtbaustein verschieben ist erlaubt
		const moved = { ...s0.content, bloecke: [...s0.content.bloecke].reverse() };
		expect(await call("mails/save", ctx, { id: ID, anrede: "du", content: moved, revision: s0.revision })).toMatchObject({ ok: true });
	});

	it("höchstens 50 Versionen, die ältesten fallen weg", async () => {
		const { ctx, versions } = fakeCtx({ role: 40 });
		let s = await call<EditorState>("mails/get", ctx, { id: ID, anrede: "du" });
		for (let i = 1; i <= MAX_VERSIONS + 3; i++) s = await call<EditorState>("mails/save", ctx, { id: ID, anrede: "du", content: edited(s.content, `Betreff ${i}`), revision: s.revision });
		expect(s.custom?.version).toBe(MAX_VERSIONS + 3);
		expect(versions.rows.size).toBe(MAX_VERSIONS);
		expect(s.versions.length).toBe(MAX_VERSIONS);
		expect(s.versions.at(-1)!.version).toBe(4);
		expect(await call("mails/version", ctx, { id: ID, anrede: "du", version: 1 })).toMatchObject({ ok: false, error: "NOT_FOUND" });
	});

	it("Zurücksetzen und Wiederherstellen erzeugen neue Versionen; Du und Sie getrennt", async () => {
		const { ctx, logs } = fakeCtx({ role: 40 });
		const s0 = await call<EditorState>("mails/get", ctx, { id: ID, anrede: "sie" });
		const s1 = await call<EditorState>("mails/save", ctx, { id: ID, anrede: "sie", content: edited(s0.content, "Ihre Bestellung Nr. {bestellung.nummer}"), revision: s0.revision });
		const s2 = await call<EditorState>("mails/reset", ctx, { id: ID, anrede: "sie", revision: s1.revision });
		expect(s2.custom).toBeNull();
		expect(s2.status.custom).toBe(false);
		expect(s2.content).toEqual(ORDER.standard.sie);
		expect(s2.versions[0]).toMatchObject({ version: 2, action: "reset", standard: true });

		const v1 = await call<{ ok: true; content: MailContent }>("mails/version", ctx, { id: ID, anrede: "sie", version: 1 });
		expect(v1.content.betreff).toBe("Ihre Bestellung Nr. {bestellung.nummer}");

		const s3 = await call<EditorState>("mails/restore", ctx, { id: ID, anrede: "sie", version: 1, revision: s2.revision });
		expect(s3.custom?.version).toBe(3);
		expect(s3.content.betreff).toBe("Ihre Bestellung Nr. {bestellung.nummer}");
		expect(s3.versions[0]).toMatchObject({ version: 3, action: "restored" });
		expect(logs.map((l) => l.action)).toEqual(["mail_saved", "mail_reset", "mail_restored"]);

		// Du-Form unberührt
		const du = await call<EditorState>("mails/get", ctx, { id: ID, anrede: "du" });
		expect(du.custom).toBeNull();
		expect(du.versions).toEqual([]);
	});

	it("Vorschau zeigt den Entwurf; Testmail geht nur an die eigene Adresse", async () => {
		const { ctx, logs } = fakeCtx({ role: 40 });
		const s0 = await call<EditorState>("mails/get", ctx, { id: ID, anrede: "du" });
		const p = await call<{ ok: true; subject: string; templateVersion: string }>("mails/preview", ctx, { id: ID, anrede: "du", content: edited(s0.content, "Entwurf {bestellung.nummer}") });
		expect(p.subject).toBe("Entwurf 2026-00042");
		expect(p.templateVersion).toBe("entwurf");

		// Ohne SMTP-Zugang schlägt der Versand fehl; die Adresse kommt aus dem Konto, nicht aus der Eingabe
		const t = await call<{ ok: boolean; error?: string }>("mails/test", ctx, { id: ID, anrede: "du", content: s0.content, to: "fremd@example.org" });
		expect(t.ok).toBe(false);
		expect(JSON.stringify({ t, logs })).not.toContain("fremd@example.org");
	});
});

describe("Versand mit eigener Fassung", () => {
	const custom: MailOverrides = {
		v: 1,
		du: { version: 7, content: { ...ORDER.standard.du, betreff: "Eigene Fassung {bestellung.nummer}" }, manifestVersion: ORDER.version, updatedAt: "2026-12-17T10:00:00Z", updatedBy: "redaktion@example.com" },
	};

	it("nutzt die eigene Fassung und meldet ihre Version", async () => {
		const r = await renderTemplate(ID, VARS, { manifest: ORDER, brand: BRAND, settings: SETTINGS, anrede: "du", overrides: custom });
		expect(r.subject).toBe("Eigene Fassung 2026-00042");
		expect(r.templateVersion).toBe("7");
		// Sie-Form hat keine eigene Fassung
		const sie = await renderTemplate(ID, VARS, { manifest: ORDER, brand: BRAND, settings: SETTINGS, anrede: "sie", overrides: custom });
		expect(sie.subject).toBe("Ihre Bestellung 2026-00042");
		expect(sie.templateVersion).toBe("standard");
	});

	it("passt die Fassung nicht mehr (neuer Pflichtbaustein), geht der Standard raus und es gibt eine Warnung", async () => {
		const newer: MailManifest = {
			...ORDER,
			version: "commerce-0.9.0",
			variablen: [...ORDER.variablen, { name: "offen.betrag", beschreibung: "Offen", beispiel: "10,00 €" }],
			bausteine: [...ORDER.bausteine, { name: "offen", titel: "Offener Betrag", beschreibung: "Betrag", inhalt: { du: [{ type: "text", content: [{ text: "Offen: {offen.betrag}" }] }] } }],
			standard: {
				du: { ...ORDER.standard.du, bloecke: [...ORDER.standard.du.bloecke, { type: "required", id: "offen" }] },
				sie: { ...ORDER.standard.sie!, bloecke: [...ORDER.standard.sie!.bloecke, { type: "required", id: "offen" }] },
			},
		};
		const warnings: unknown[] = [];
		const log = { info: () => {}, debug: () => {}, error: () => {}, warn: (m: string, d?: unknown) => warnings.push({ m, d }) };
		const r = await renderTemplate(ID, { ...VARS, offen: { betrag: "10,00 €" } }, { manifest: newer, brand: BRAND, settings: SETTINGS, anrede: "du", overrides: custom, log: log as never });
		expect(r.templateVersion).toBe("standard");
		expect(r.subject).toBe("Deine Bestellung 2026-00042");
		expect(r.text).toContain("Offen: 10,00 €");
		expect(JSON.stringify(warnings)).toContain("Eigene Fassung passt nicht zur Vorlage");
		expect(JSON.stringify(warnings)).not.toContain("Kim");
	});
});

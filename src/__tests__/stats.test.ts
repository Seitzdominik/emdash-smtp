/**
 * 0.4.0: Tageszähler, Art der Mails, Kursiv, Dashboard-Route.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Mailer } from "../engine/transport";
import { createSession } from "../engine/transport";
import { createPlugin } from "../plugin";
import { runQueue } from "../queue/run";
import { storesOf } from "../queue/store";
import { sendTemplate } from "../server";
import { countSend, purgeStats, recordSend, setForeignStats, summarize, summary, type StatEntry } from "../stats";
import { deliverStatsId } from "../systemmail";
import { ART_BY_ID, herkunftOf, mailArtOf } from "../templates/arten";
import { SUBGROUP_BY_ID, SUBGROUPS, subgroupOf } from "../templates/mail-groups";
import { renderMail } from "../templates/render";
import { MAIL_ARTEN, type MailContent } from "../templates/types";
import { validateContent } from "../templates/validate";
import { BRAND, ORDER, SETTINGS, VARS } from "./fixtures";
import { fakeCtx, KEY, memoryCollection, withProcessEnv } from "./helpers";

const NOW = new Date("2026-12-20T10:00:00Z");

describe("Tageszähler", () => {
	it("zählt pro Tag und Mail-ID, legt an und erhöht; Fehler mit Art, ohne Empfänger", async () => {
		const store = memoryCollection<Record<string, unknown>>();
		await countSend(store as never, "commerce.order-confirmation", true, null, NOW);
		await countSend(store as never, "commerce.order-confirmation", true, null, NOW);
		await countSend(store as never, "commerce.order-confirmation", false, "auth", NOW);
		const row = (await store.get("2026-12-20|commerce.order-confirmation")) as unknown as StatEntry;
		expect(row).toMatchObject({ day: "2026-12-20", mailId: "commerce.order-confirmation", sent: 2, failed: 1, lastErrorKind: "auth", lastErrorAt: NOW.toISOString(), purgeAt: "2028-01-24" });
		expect(Object.keys(row).sort()).toEqual(["day", "failed", "lastErrorAt", "lastErrorKind", "lastErrorTemporary", "mailId", "purgeAt", "sent"]);
	});

	it("ungültige Mail-ID wird „andere“; Fehler beim Zählen verhindern nie etwas", async () => {
		const store = memoryCollection<Record<string, unknown>>();
		await countSend(store as never, "Kim <kim@example.org>", true, null, NOW);
		expect(await store.get("2026-12-20|andere")).toMatchObject({ sent: 1 });
		const warns: unknown[] = [];
		const broken = { updateIf: async () => { throw new Error("db weg"); } };
		await expect(recordSend({ store: broken, log: { info: () => {}, warn: (...a: unknown[]) => void warns.push(a) } }, "x.y", true)).resolves.toBeUndefined();
		expect(JSON.stringify(warns)).toContain("Versand nicht gezählt");
	});

	it("Auswertung: 14 Tage mit Nullen, Summen, häufigste Mails, letzter Fehler", () => {
		const rows: StatEntry[] = [
			{ day: "2026-12-20", mailId: "a.b", sent: 3, failed: 1, lastErrorAt: "2026-12-20T09:00:00Z", lastErrorKind: "auth", purgeAt: "x" },
			{ day: "2026-12-19", mailId: "c.d", sent: 5, failed: 0, lastErrorAt: null, lastErrorKind: null, purgeAt: "x" },
			{ day: "2026-12-01", mailId: "a.b", sent: 9, failed: 9, lastErrorAt: "2026-12-01T09:00:00Z", lastErrorKind: "x", purgeAt: "x" },
		];
		const s = summarize(rows, "2026-12-07", 14);
		expect(s.days).toHaveLength(14);
		expect(s.days[0]!.day).toBe("2026-12-07");
		expect(s.days.at(-1)).toEqual({ day: "2026-12-20", sent: 3, failed: 1 });
		expect(s.sent).toBe(8);
		expect(s.failed).toBe(1);
		expect(s.topMails[0]!.mailId).toBe("c.d");
		expect(s.lastError).toEqual({ at: "2026-12-20T09:00:00Z", kind: "auth", mailId: "a.b" });
	});

	it("Wartung löscht nach 400 Tagen", async () => {
		const store = memoryCollection<Record<string, unknown>>();
		await countSend(store as never, "a.b", true, null, new Date("2025-11-01T10:00:00Z"));
		await countSend(store as never, "a.b", true, null, NOW);
		expect(await purgeStats(store as never, NOW)).toBe(1);
		expect((await summary(store as never, 14, NOW)).sent).toBe(1);
	});

	it("sendTemplate zählt Erfolg und Fehler, ohne das Ergebnis zu ändern", async () => {
		const store = memoryCollection<Record<string, unknown>>();
		setForeignStats(store as never);
		try {
			const connect = async () => ({ send: async () => {}, close: async () => {} }) as unknown as Mailer;
			const s = createSession({ host: "smtp.example", port: 465, user: "u", pass: "p", from: "a@shop.example", fromName: "", replyTo: "" }, { connect });
			const r = await sendTemplate(ORDER.id, { to: "kim@example.org", vars: VARS }, { session: s, manifest: ORDER, brand: BRAND, settings: SETTINGS, log: null });
			expect(r.usedFallback).toBe(false);
			await expect(sendTemplate("commerce.gibts-nicht", { to: "kim@example.org", vars: {} }, { session: s, brand: BRAND, settings: SETTINGS, log: null })).rejects.toMatchObject({ kind: "template" });
			const rows = (await store.query({})).items.map((i) => i.data);
			expect(rows.find((x) => x.mailId === ORDER.id)).toMatchObject({ sent: 1, failed: 0 });
			expect(rows.find((x) => x.mailId === "commerce.gibts-nicht")).toMatchObject({ sent: 0, failed: 1, lastErrorKind: "template" });
			expect(JSON.stringify(rows)).not.toContain("kim@");
		} finally {
			setForeignStats(null);
		}
	});

	it("Mail-ID für email:deliver: EmDash-Mails nach Art, sonst Quelle", () => {
		expect(deliverStatsId("irgendwas", "system")).toBe("emdash.andere");
		expect(deliverStatsId("x", "Forms Plugin")).toBe("formsplugin.direkt");
		expect(deliverStatsId("x", undefined)).toBe("andere.direkt");
	});
});

describe("Art der Mails", () => {
	// Kopie von COMMERCE_MAIL_IDS (emdash-commerce/src/emails/ids.ts, Stand 0.23.1) plus EmDash und Mustermail.
	// Neue Shop-Mails hier, in arten.ts (Symbol) und in mail-groups.ts (Gruppe) ergänzen. Bewusst kein Import aus
	// emdash-commerce: Fehlt eine neue Mail, steht sie im Admin unter „Weitere“, dieser Test merkt das nicht von selbst.
	const ALLE_IDS = [
		"commerce.order-confirmation", "commerce.login-link", "commerce.invoice", "commerce.refund", "commerce.receipt",
		"commerce.live-key-changed", "commerce.withdrawal-confirmation", "commerce.withdrawal-notice", "commerce.renewal",
		"commerce.payment-failed", "commerce.amount-change", "commerce.access-ended", "commerce.cancellation-confirmation",
		"commerce.shop-notice", "commerce.payment-received", "commerce.payment-reminder", "commerce.dunning-1",
		"commerce.dunning-2", "commerce.chargeback", "commerce.contract-invite", "commerce.contract-active",
		"commerce.contract-invoice", "commerce.contract-prenotice", "commerce.contract-change", "commerce.shipped",
		"commerce.order-canceled", "commerce.shipping-delay", "commerce.return-refund", "commerce.invoice-canceled",
		"commerce.access-granted", "commerce.lead-confirm", "commerce.lead-reminder", "commerce.part-refund",
		"commerce.contract-private-invite", "commerce.contract-private-active", "commerce.contract-withdrawn",
		"emdash.login-link", "emdash.invite", "emdash.signup", "smtp.muster",
	];

	it("alle 40 bekannten Mails haben eine Art aus der Tabelle; die Tabelle enthält nur Mails, keine Auslöser", () => {
		expect(new Set(ALLE_IDS).size).toBe(40);
		expect(Object.keys(ART_BY_ID).sort()).toEqual([...ALLE_IDS].sort());
		for (const [id, art] of Object.entries(ART_BY_ID)) {
			expect(Object.keys(MAIL_ARTEN), id).toContain(art);
			expect(mailArtOf(id)).toBe(art);
		}
		// Gleiches Symbol wie die verwandte Mail
		for (const [neu, wie] of [["contract-private-invite", "contract-invite"], ["contract-private-active", "contract-active"], ["contract-withdrawn", "withdrawal-confirmation"], ["part-refund", "refund"]]) {
			expect(mailArtOf(`commerce.${neu}`), neu).toBe(mailArtOf(`commerce.${wie}`));
		}
		expect(mailArtOf("toString")).toBeNull();
	});

	it("Unterkategorien: alle 36 Commerce-Mails haben eine, sonst keine Mail", () => {
		const commerce = ALLE_IDS.filter((id) => id.startsWith("commerce."));
		expect(commerce).toHaveLength(36);
		expect(Object.keys(SUBGROUP_BY_ID).sort()).toEqual([...commerce].sort());
		for (const id of commerce) expect(SUBGROUPS).toContain(subgroupOf(id));
		for (const g of SUBGROUPS) expect(Object.values(SUBGROUP_BY_ID), g).toContain(g);
		// Verträge gehen auch an Privatpersonen, die Gruppe steht weiter an dritter Stelle
		expect(commerce.filter((id) => subgroupOf(id) === "Verträge")).toEqual(commerce.filter((id) => id.startsWith("commerce.contract-")));
		expect(SUBGROUPS.indexOf("Verträge")).toBe(2);
		expect(subgroupOf("emdash.invite")).toBeNull();
		expect(subgroupOf("toString")).toBeNull();
	});

	it("Feld gruppe gewinnt (getrimmt), ungültiger Wert zählt nicht", () => {
		expect(subgroupOf("commerce.invoice", "  Abos   & Raten ")).toBe("Abos & Raten");
		expect(subgroupOf("forms.anfrage", "Formulare")).toBe("Formulare");
		expect(subgroupOf("commerce.invoice", "")).toBe("Allgemein");
		expect(subgroupOf("commerce.invoice", 42)).toBe("Allgemein");
		expect(subgroupOf("commerce.invoice", "x".repeat(41))).toBe("Allgemein");
	});

	it("Feld art gewinnt, ungültiger Wert zählt nicht, Muster und neutral als Rückfall", () => {
		expect(mailArtOf("commerce.order-confirmation", "rechnung")).toBe("rechnung");
		expect(mailArtOf("commerce.order-confirmation", "icon-glocke")).toBe("bestaetigung");
		expect(mailArtOf("forms.reminder-x")).toBe("erinnerung");
		expect(mailArtOf("forms.neue-anfrage")).toBeNull();
	});

	it("Herkunft: Shop, Kurse, Konto & System, sonst Plugin-Name", () => {
		expect(herkunftOf("commerce").label).toBe("Shop");
		expect(herkunftOf("kurse").label).toBe("Kurse");
		expect(herkunftOf("emdash").label).toBe("Konto & System");
		expect(herkunftOf("forms").label).toBe("Forms");
		expect(herkunftOf("emdash-commerce")).toEqual(herkunftOf("commerce"));
		expect(herkunftOf("emdash-").label).toBe("Emdash-");
	});
});

describe("Kursiv im Text", () => {
	const content = (spans: MailContent["bloecke"][number]): MailContent => ({ betreff: "Hallo", vorschau: "", bloecke: [spans] });
	const html = (c: MailContent) => renderMail({ content: c, manifest: ORDER, brand: BRAND, settings: SETTINGS, vars: VARS, anrede: "du" } as never).html;

	it("Texte ohne Kursiv rendern genau wie vorher (kein <em>, gleich wie italic:false)", () => {
		const old = content({ type: "text", content: [{ text: "Fett", bold: true }, { text: " und " }, { text: "Link", link: "https://shop.example" }] });
		const withFalse = content({ type: "text", content: [{ text: "Fett", bold: true, italic: false }, { text: " und " }, { text: "Link", link: "https://shop.example", italic: false }] });
		expect(html(old)).not.toContain("<em>");
		expect(html(old)).toBe(html(withFalse));
	});

	it("Kursiv wird <em>, auch zusammen mit fett und Link; Prüfung verlangt ja/nein", () => {
		const c = content({ type: "text", content: [{ text: "schräg", italic: true }, { text: "beides", bold: true, italic: true, link: "https://shop.example" }] });
		expect(html(c)).toContain("<em>schräg</em>");
		expect(html(c)).toMatch(/<a [^>]*><em><strong>beides<\/strong><\/em><\/a>/);
		expect(validateContent(content({ type: "text", content: [{ text: "x", italic: "ja" as never }] }), ORDER).map((i) => i.message)).toContain("kursiv muss ja/nein sein.");
	});
});

describe("Dashboard-Route und Rechte", () => {
	let restore: () => void;
	beforeEach(() => (restore = withProcessEnv({ EMDASH_ENCRYPTION_KEY: KEY, SMTP_HOST: "smtp.example", SMTP_USER: "u", SMTP_PASS: "p", SMTP_FROM: "a@shop.example" })));
	afterEach(() => restore());
	const plugin = createPlugin() as unknown as { routes: Record<string, { permission?: string; handler: (c: never) => Promise<Record<string, unknown>> }> };

	it("Redakteur:innen sehen nur, ob der Versand läuft; Admins Quelle und Protokoll", async () => {
		const ed = fakeCtx({ role: 40 });
		await countSend(ed.stats as never, "commerce.order-confirmation", true);
		const e = (await plugin.routes["mails/dashboard"]!.handler(ed.ctx as never)) as { setup: Record<string, unknown>; lastTest: unknown; werbung: unknown; stats: { sent: number; topMails: { titel: string }[] } };
		expect(e.setup).toEqual({ ready: true, source: null, problem: null, encryptionReady: null, key: null, passwordOldKey: null });
		expect(e.lastTest).toBeNull();
		expect(e.werbung).toBeNull();
		expect(e.stats.sent).toBe(1);
		const ad = fakeCtx({ role: 50 });
		const a = (await plugin.routes["mails/dashboard"]!.handler(ad.ctx as never)) as { setup: Record<string, unknown> };
		expect(a.setup).toMatchObject({ ready: true, source: "secrets", encryptionReady: true, key: { state: "ok", count: 1 }, passwordOldKey: false });
		expect(await plugin.routes["mails/dashboard"]!.handler(fakeCtx({ role: 30 }).ctx as never)).toMatchObject({ ok: false, error: "FORBIDDEN" });
	});

	it("Versand, Einstellungen und Protokoll sind auf dem Server Admins vorbehalten", () => {
		for (const r of ["admin/state", "admin/save", "admin/test", "admin/template-settings", "admin/log"]) expect(plugin.routes[r]!.permission, r).toBe("settings:manage");
	});

	it("Warteschlange zählt versendete Produktmails unter der Auslöser-ID", async () => {
		const f = fakeCtx({ role: 50 });
		const stores = storesOf(f.ctx.storage as unknown as Record<string, unknown>);
		await stores.queue.put("q1", { key: "q1", status: "geplant", sendAt: "2026-01-01T00:00:00Z", trigger: "commerce.purchase", mailId: "m1", to: "kim@example.org", vars: {}, attempts: 0, collection: null, snapshot: null } as never);
		await runQueue({ stores, kv: f.ctx.kv, log: f.ctx.log, stats: f.stats, brand: async () => BRAND, settings: async () => SETTINGS as never, sender: async () => async () => {}, now: () => NOW });
		const rows = (await f.stats.query({})).items.map((i) => i.data);
		expect(rows.every((r) => typeof r.mailId === "string" && String(r.mailId).startsWith("produktmail.commerce-purchase"))).toBe(true);
	});
});

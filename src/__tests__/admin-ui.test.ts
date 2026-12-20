/**
 * Admin-Oberfläche ab 0.4.0: Bereiche und Adressen, Rechte in der Navigation, Statusregeln des Dashboards,
 * Badges der Mail-Liste, kursiv im Editor, Barrierefreiheit der Bausteine (serverseitig gerendert).
 */
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ADMIN_PAGES } from "../meta";
import { pages } from "../admin/index";
import { allowedRoute, allowedSections, buildHash, NAV, navSectionOf, parseHash, sectionForPath, visibleSections } from "../admin/route";
import { dashboardStatus } from "../admin/sections/status";
import { artIcon, mailBadges } from "../admin/sections/mails";
import { LogList, RECENT_COUNT, RecentActivity } from "../admin/sections/protokoll";
import { spansToHtml } from "../admin/editor/richtext";
import { AdminShell, BarChart, CopyButton, ListRow, Segmented, StatusList, Toolbar } from "../admin/ui";

const h = React.createElement;
const html = (el: React.ReactElement) => renderToStaticMarkup(el);

describe("Bereiche und Adressen", () => {
	it("Reihenfolge: Dashboard zuerst, nach der Linie Versand, Einstellungen ganz unten; Protokoll ohne Navigationspunkt", () => {
		expect(NAV.map((n) => n.id)).toEqual(["dashboard", "mails", "geplant", "versand", "einstellungen"]);
		expect(NAV.filter((n) => n.bottom).map((n) => n.id)).toEqual(["versand", "einstellungen"]);
		expect(navSectionOf("protokoll")).toBe("dashboard");
		expect(navSectionOf("versand")).toBe("versand");
		expect(NAV.at(-1)!.label).toBe("Einstellungen");
	});

	it("Redakteur:innen sehen Versand, Protokoll und Einstellungen nicht", () => {
		expect(visibleSections(false)).toEqual(["dashboard", "mails", "geplant"]);
		expect(visibleSections(true)).toHaveLength(5);
		expect(allowedSections(true)).toContain("protokoll");
		expect(allowedSections(false)).toEqual(["dashboard", "mails", "geplant"]);
		expect(allowedRoute({ section: "versand" }, false)).toEqual({ section: "dashboard" });
		expect(allowedRoute({ section: "protokoll" }, false)).toEqual({ section: "dashboard" });
		expect(allowedRoute({ section: "protokoll" }, true)).toEqual({ section: "protokoll" });
		expect(allowedRoute({ section: "einstellungen" }, true)).toEqual({ section: "einstellungen" });
	});

	it("Hash: Bereich und Editor (altes Format bleibt gültig)", () => {
		expect(parseHash("#bereich=geplant", "dashboard")).toEqual({ section: "geplant" });
		expect(parseHash("#mail=commerce.order-confirmation&anrede=sie", "dashboard")).toEqual({ section: "mails", mail: { id: "commerce.order-confirmation", anrede: "sie" } });
		expect(parseHash("#mail=commerce.order-confirmation", "dashboard").mail?.anrede).toBe("du");
		expect(parseHash("#bereich=unsinn", "geplant")).toEqual({ section: "geplant" });
		expect(parseHash("#mail=<script>", "dashboard")).toEqual({ section: "dashboard" });
		expect(parseHash("", "mails")).toEqual({ section: "mails" });
		for (const r of [{ section: "protokoll" as const }, { section: "mails" as const, mail: { id: "kurse.zugang", anrede: "du" as const } }]) expect(parseHash(`#${buildHash(r)}`, "dashboard")).toEqual(r);
		expect(buildHash({ section: "dashboard" })).toBe("");
		// Pfad im Editor „E-Mails › Shop“: Liste mit Gruppe; nur gültige Schlüssel, nur in der Liste
		expect(parseHash("#bereich=mails&gruppe=commerce", "dashboard")).toEqual({ section: "mails", gruppe: "commerce" });
		expect(buildHash({ section: "mails", gruppe: "commerce" })).toBe("bereich=mails&gruppe=commerce");
		expect(parseHash("#bereich=mails&gruppe=<x>", "dashboard")).toEqual({ section: "mails" });
		expect(parseHash("#bereich=geplant&gruppe=commerce", "dashboard")).toEqual({ section: "geplant" });
	});

	it("Seitenleiste: ein Eintrag „E-Mails“; /mails und /geplant öffnen den passenden Bereich", () => {
		expect(ADMIN_PAGES).toEqual([{ path: "/", label: "E-Mails", icon: "envelope-simple" }]);
		expect(Object.keys(pages)).toEqual(["/", "/mails", "/geplant"]);
		expect([sectionForPath("/"), sectionForPath("/mails"), sectionForPath("/geplant")]).toEqual(["dashboard", "mails", "geplant"]);
	});
});

describe("Status im Dashboard", () => {
	const base = {
		isAdmin: true,
		setup: { ready: true, source: "secrets" as const, problem: null, encryptionReady: true },
		queue: { geplant: 2, fehlgeschlagen: 0, pruefen: 0, widersprochen: 0 },
		stats: null,
		werbung: { freigegeben: 0, ohneUrl: false },
		lastTest: null,
	};
	const now = new Date("2026-12-20T12:00:00Z");
	const run = (patch: object, opts: { provider?: string | null } = { provider: "smtp-mailer" }) => dashboardStatus({ ...base, ...patch } as never, { ...opts, pluginId: "smtp-mailer", now });

	it("alles in Ordnung: ein grüner Punkt", () => {
		const s = run({});
		expect(s.map((x) => x.tone)).toEqual(["ok"]);
		expect(s[0]!.text).toContain("Secrets");
	});

	it("nicht eingerichtet: rot; Redakteur:innen bekommen keinen Link und keine Details", () => {
		const s = run({ isAdmin: false, setup: { ready: false, source: null, problem: null, encryptionReady: null } });
		expect(s).toEqual([{ tone: "error", title: "Versand nicht eingerichtet", text: "Ein Admin muss den Versand einrichten.", target: undefined }]);
		expect(run({ setup: { ready: false, source: null, problem: "password_unreadable", encryptionReady: true } })[0]).toMatchObject({ tone: "error", target: "versand" });
	});

	it("anderer Anbieter in EmDash, Werbung ohne Website-Adresse, fehlgeschlagene Mails", () => {
		const s = run({ werbung: { freigegeben: 2, ohneUrl: true }, queue: { ...base.queue, fehlgeschlagen: 3, pruefen: 1 } }, { provider: "anderer" });
		expect(s.map((x) => [x.tone, x.target ?? null])).toEqual([
			["warn", "settings-email"],
			["error", null],
			["warn", "geplant"],
			["warn", "geplant"],
		]);
		expect(s[1]!.text).toContain("2 Produktmails sind");
	});

	it("letzter Fehler zählt nur 7 Tage", () => {
		const err = (at: string) => ({ days: [], sent: 1, failed: 1, topMails: [], lastError: { at, kind: "auth", mailId: "x", titel: "Bestellung", message: "Anmeldung fehlgeschlagen" } });
		expect(run({ stats: err("2026-12-19T10:00:00Z") }).some((s) => s.title === "Letzter Fehler: Bestellung")).toBe(true);
		expect(run({ stats: err("2026-12-01T10:00:00Z") }).some((s) => s.title.startsWith("Letzter Fehler"))).toBe(false);
	});
});

describe("Mail-Liste", () => {
	const st = (p: Partial<{ custom: boolean; outdated: boolean; problem: string | null }> = {}) => ({ custom: false, outdated: false, problem: null, version: null, updatedAt: null, updatedBy: null, ...p });

	it("Badges nur für Abweichungen", () => {
		expect(mailBadges({ formen: ["du", "sie"], status: { du: st(), sie: st() } })).toEqual([]);
		expect(mailBadges({ formen: ["du", "sie"], status: { du: st({ custom: true }), sie: st() } }).map((b) => b.text)).toEqual(["angepasst (Du)"]);
		expect(mailBadges({ formen: ["du", "sie"], status: { du: st({ custom: true }), sie: st({ custom: true }) } }).map((b) => b.text)).toEqual(["angepasst"]);
		expect(mailBadges({ formen: ["du"], status: { du: st({ custom: true, outdated: true }), sie: null } }).map((b) => b.text)).toEqual(["angepasst", "Vorlage neu"]);
		const err = mailBadges({ formen: ["du", "sie"], status: { du: st(), sie: st({ custom: true, outdated: true, problem: "betreff: fehlt" }) } });
		expect(err.map((b) => b.text)).toEqual(["Fehler", "angepasst (Sie)"]);
		expect(err[0]!.title).toContain("Sie-Fassung");
	});

	it("Icon je Art, ohne Art ein neutrales", () => {
		expect(artIcon("rechnung")).toEqual({ icon: "rechnung", label: "Rechnung & Beleg" });
		expect(artIcon(null)).toEqual({ icon: "mail", label: "Mail" });
	});
});

describe("Protokoll im Dashboard", () => {
	it("„Letzte Aktivitäten“ mit 8 Einträgen und „Alle anzeigen“", () => {
		expect(RECENT_COUNT).toBe(8);
		const card = html(h(RecentActivity, { onAll: () => {} }));
		expect(card).toContain("<h3>Letzte Aktivitäten</h3>");
		expect(card).toContain("Alle anzeigen");
		const list = html(h(LogList, { entries: [{ at: "2026-12-20T10:00:00Z", message: "Testmail gesendet", by: "admin@example.com" }] as never }));
		expect(list).toContain('<time dateTime="2026-12-20T10:00:00Z">');
		expect(list).toContain("Testmail gesendet");
	});
});

describe("Editor: kursiv", () => {
	it("alte Texte ohne kursiv zeigen dasselbe wie bisher", () => {
		expect(spansToHtml([{ text: "Hallo " }, { text: "Welt", bold: true }, { text: "Link", link: "https://x.example" }])).toBe('Hallo <strong>Welt</strong><a href="https://x.example">Link</a>');
	});
	it("kursiv als <em>, verschachtelt wie im Versand", () => {
		expect(spansToHtml([{ text: "a", italic: true }])).toBe("<em>a</em>");
		expect(spansToHtml([{ text: "b", bold: true, italic: true, link: "https://x.example" }])).toBe('<a href="https://x.example"><em><strong>b</strong></em></a>');
	});
});

describe("Bausteine: Tastatur und Screenreader", () => {
	it("Umschalter ist eine radiogroup; nur die Auswahl ist per Tab erreichbar", () => {
		const out = html(h(Segmented<"du" | "sie">, { label: "Anrede", value: "sie", options: [{ value: "du", label: "Du" }, { value: "sie", label: "Sie" }], onChange: () => {} }));
		expect(out).toContain('role="radiogroup" aria-label="Anrede"');
		expect(out).toMatch(/role="radio" aria-checked="false" tabindex="-1"[^>]*>Du/);
		expect(out).toMatch(/role="radio" aria-checked="true" tabindex="0"[^>]*>Sie/);
	});

	it("Listenzeile ist ein Knopf mit Text zur Art und Stift", () => {
		const out = html(h("ul", null, h(ListRow, { icon: "rechnung", iconLabel: "Rechnung & Beleg", title: "Rechnung", sub: "an Kund:innen", onClick: () => {}, actionLabel: "bearbeiten" })));
		expect(out).toMatch(/^<ul><li><button type="button" class="eda-row" aria-label="Rechnung: bearbeiten">/);
		expect(out).toContain('<span class="eda-sr">Rechnung &amp; Beleg</span>');
		expect(out).toContain("eda-row__edit");
	});

	it("Format-Leiste und Kopierknopf haben Namen; Icons sind versteckt", () => {
		const bar = html(h(Toolbar, { label: "Text: Format", buttons: [{ icon: "bold", label: "Fett", shortcut: "Strg/Cmd+B", onClick: () => {} }, { icon: "italic", label: "Kursiv", onClick: () => {} }] }));
		expect(bar).toContain('role="toolbar" aria-label="Text: Format"');
		expect(bar).toContain('aria-label="Fett" title="Fett (Strg/Cmd+B)"');
		expect(bar).toContain('aria-label="Kursiv"');
		expect(bar).toContain('aria-hidden="true"');
		const copy = html(h(CopyButton, { text: "{kunde.vorname}", label: "Platzhalter kunde.vorname kopieren" }));
		expect(copy).toContain('aria-label="Platzhalter kunde.vorname kopieren"');
		expect(copy).toContain('aria-live="polite"');
	});

	it("Navigation: aktueller Bereich markiert, Trennlinie vor den Admin-Bereichen, Zähler mit Text", () => {
		const out = html(
			h(AdminShell<string>, {
				items: [
					{ id: "a", label: "Dashboard", icon: "dashboard" },
					{ id: "b", label: "Geplant", icon: "clock", badge: 2 },
					{ id: "c", label: "Einstellungen", icon: "settings", bottom: true },
				],
				active: "b",
				navLabel: "Bereiche",
				onNavigate: () => {},
				children: null,
			}),
		);
		expect(out).toContain('<nav class="eda-nav" aria-label="Bereiche">');
		expect(out).toMatch(/aria-current="page"><svg[^]*?<span>Geplant<\/span><span class="eda-badge" aria-label="2 offen">2<\/span>/);
		expect(out.indexOf('role="separator"')).toBeLessThan(out.indexOf("Einstellungen"));
		expect(out.indexOf('role="separator"')).toBeGreaterThan(out.indexOf("Geplant"));
	});

	it("Status mit Text statt nur Farbe; Diagramm mit Tabelle", () => {
		const st = html(h(StatusList, { items: [{ tone: "error", title: "Versand nicht eingerichtet" }] }));
		expect(st).toContain('<span class="eda-sr">Blockiert den Betrieb:</span>');
		const chart = html(h(BarChart, { title: "Mails pro Tag", series: ["versendet", "fehlgeschlagen"], data: [{ label: "Montag", short: "1.12.", values: [3, 1] }] }));
		expect(chart).toContain('role="img" aria-label="Mails pro Tag"');
		expect(chart).toContain("<caption>Mails pro Tag</caption>");
		expect(chart).toContain("<td>Montag</td><td>3</td><td>1</td>");
	});
});

/**
 * Admin-Oberfläche ab 0.4.0: Bereiche und Adressen, Rechte in der Navigation, Statusregeln des Dashboards,
 * Badges der Mail-Liste, kursiv im Editor, Barrierefreiheit der Bausteine (serverseitig gerendert).
 */
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ADMIN_PAGES } from "../meta";
import { pages } from "../admin/index";
import { allowedRoute, buildHash, canonicalUrl, NAV, parseHash, sectionForPath, visibleSections } from "../admin/route";
import { dashboardStatus } from "../admin/sections/status";
import { artIcon, bySubgroup, groupOpen, mailBadges, readClosed } from "../admin/sections/mails";
import { spansToHtml } from "../admin/editor/richtext";
import { AdminShell, BarChart, ConfirmDialog, confirmRunner, confirmWordMatches, CopyButton, isIconName, ListGroup, ListRow, ListSubgroup, Segmented, StatusList, Toolbar } from "../admin/ui";
import { UI_CSS } from "../admin/ui/styles";
import { EDITOR_CSS } from "../admin/editor/styles";
import { recipientLabel } from "../templates/types";

const h = React.createElement;
const html = (el: React.ReactElement) => renderToStaticMarkup(el);

describe("Bereiche und Adressen", () => {
	it("Reihenfolge: Dashboard zuerst; unter der Linie höchstens zwei Punkte (Protokoll, Einstellungen ganz unten)", () => {
		expect(NAV.map((n) => n.id)).toEqual(["dashboard", "mails", "geplant", "versand", "protokoll", "einstellungen"]);
		expect(NAV.filter((n) => n.bottom).map((n) => n.id)).toEqual(["protokoll", "einstellungen"]);
		expect(NAV.filter((n) => n.bottom).length).toBeLessThanOrEqual(2);
		expect(NAV.at(-1)!.label).toBe("Einstellungen");
	});

	it("Redakteur:innen sehen Versand, Protokoll und Einstellungen nicht", () => {
		expect(visibleSections(false)).toEqual(["dashboard", "mails", "geplant"]);
		expect(visibleSections(true)).toHaveLength(6);
		expect(allowedRoute({ section: "versand" }, false)).toEqual({ section: "dashboard" });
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
		// Pfad im Editor „E-Mails › Vorlagen › Shop“: Liste mit Gruppe; nur gültige Schlüssel, nur in der Liste
		expect(parseHash("#bereich=mails&gruppe=commerce", "dashboard")).toEqual({ section: "mails", gruppe: "commerce" });
		expect(buildHash({ section: "mails", gruppe: "commerce" })).toBe("bereich=mails&gruppe=commerce");
		expect(parseHash("#bereich=mails&gruppe=<x>", "dashboard")).toEqual({ section: "mails" });
		expect(parseHash("#bereich=geplant&gruppe=commerce", "dashboard")).toEqual({ section: "geplant" });
	});

	it("Seitenleiste: ein Eintrag „E-Mails“; /mails und /geplant öffnen den passenden Bereich", () => {
		expect(ADMIN_PAGES).toEqual([{ path: "/", label: "E-Mails", icon: "envelope-simple" }]);
		expect(Object.keys(pages)).toEqual(["/", "/mails", "/geplant"]);
		expect([sectionForPath("/"), sectionForPath("/mails"), sectionForPath("/geplant")]).toEqual(["dashboard", "mails", "geplant"]);
		// Umleitung auf die Startseite (Tab-Titel „E-Mails“), Editor-Links bleiben
		const base = "/_emdash/admin/plugins/smtp-mailer";
		expect(canonicalUrl(`${base}/mails`, "", "")).toBe(`${base}/#bereich=mails`);
		expect(canonicalUrl(`${base}/geplant/`, "?x=1", "")).toBe(`${base}/?x=1#bereich=geplant`);
		expect(canonicalUrl(`${base}/mails`, "", "#mail=commerce.invoice&anrede=sie")).toBe(`${base}/#mail=commerce.invoice&anrede=sie`);
		expect(canonicalUrl(`${base}/mails`, "", "#bereich=unsinn")).toBe(`${base}/#bereich=mails`);
		expect(canonicalUrl(`${base}/`, "", "#bereich=versand")).toBeNull();
		expect(canonicalUrl(`${base}/mailsx`, "", "")).toBeNull();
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
	const st = (p: Partial<{ custom: boolean; ki: boolean; vorschlag: boolean; outdated: boolean; problem: string | null }> = {}) => ({ custom: false, ki: false, vorschlag: false, outdated: false, problem: null, version: null, updatedAt: null, updatedBy: null, ...p });

	it("Badges nur für Abweichungen", () => {
		expect(mailBadges({ formen: ["du", "sie"], status: { du: st(), sie: st() } })).toEqual([]);
		expect(mailBadges({ formen: ["du", "sie"], status: { du: st({ custom: true }), sie: st() } }).map((b) => b.text)).toEqual(["angepasst (Du)"]);
		expect(mailBadges({ formen: ["du", "sie"], status: { du: st({ custom: true }), sie: st({ custom: true }) } }).map((b) => b.text)).toEqual(["angepasst"]);
		expect(mailBadges({ formen: ["du"], status: { du: st({ custom: true, outdated: true }), sie: null } }).map((b) => b.text)).toEqual(["angepasst", "Vorlage neu"]);
		expect(mailBadges({ formen: ["du", "sie"], status: { du: st({ custom: true }), sie: st({ custom: true, ki: true }) } }).map((b) => b.text)).toEqual(["angepasst", "von KI (Sie)"]);
		expect(mailBadges({ formen: ["du"], status: { du: st({ custom: true, ki: true }), sie: null } }).map((b) => b.text)).toEqual(["angepasst", "von KI"]);
		expect(mailBadges({ formen: ["du", "sie"], status: { du: st(), sie: st({ vorschlag: true }) } }).map((b) => b.text)).toEqual(["KI-Vorschlag (Sie)"]);
		expect(mailBadges({ formen: ["du"], status: { du: st({ custom: true, vorschlag: true }), sie: null } }).map((b) => b.text)).toEqual(["KI-Vorschlag", "angepasst"]);
		const err = mailBadges({ formen: ["du", "sie"], status: { du: st(), sie: st({ custom: true, outdated: true, problem: "betreff: fehlt" }) } });
		expect(err.map((b) => b.text)).toEqual(["Fehler", "angepasst (Sie)"]);
		expect(err[0]!.title).toContain("Sie-Fassung");
	});

	it("Icon je Art, ohne Art ein neutrales", () => {
		expect(artIcon("rechnung")).toEqual({ icon: "rechnung", label: "Rechnung & Beleg" });
		expect(artIcon(null)).toEqual({ icon: "mail", label: "Mail" });
	});

	it("Gruppen zuklappbar: Zustand fehlerfest aus dem localStorage, bei Suche eigener Zustand", () => {
		expect([...readClosed('["commerce","kurse"]')]).toEqual(["commerce", "kurse"]);
		expect(readClosed("kaputt").size).toBe(0);
		expect(readClosed('{"a":1}').size).toBe(0);
		expect(readClosed(null).size).toBe(0);
		const zu = new Set(["commerce"]);
		expect(groupOpen("commerce", zu, false, new Set())).toBe(false);
		expect(groupOpen("commerce", zu, true, new Set())).toBe(true);
		expect(groupOpen("commerce", zu, true, new Set(["commerce"]))).toBe(false);
	});

	it("Unterkategorien in fester Reihenfolge, Mails ohne Unterkategorie zuletzt („Weitere“)", () => {
		const m = (id: string, untergruppe: string | null) => ({ id, untergruppe });
		const out = bySubgroup([m("a", "Zahlungen & Mahnungen"), m("b", "Allgemein"), m("c", null), m("d", "Allgemein")]);
		expect(out.map((p) => [p.title, p.list.map((x) => x.id)])).toEqual([
			["Allgemein", ["b", "d"]],
			["Zahlungen & Mahnungen", ["a"]],
			[null, ["c"]],
		]);
	});

	it("Gruppe: Überschrift als Knopf mit aria-expanded und aria-controls; zu = Inhalt hidden", () => {
		const auf = html(h(ListGroup, { title: "Shop", count: 28, open: true, onToggle: () => {}, plain: true, children: h(ListSubgroup, { title: "Allgemein", count: 1, children: h("li", null, "x") }) }));
		expect(auf).toMatch(/<button type="button" class="eda-group__toggle" aria-expanded="true" aria-controls="([^"]+)">/);
		const ctrl = /aria-controls="([^"]+)"/.exec(auf)![1];
		expect(auf).toContain(`<div id="${ctrl}" class="eda-group__body">`);
		expect(auf).toMatch(/<h4 id="[^"]+" class="eda-subgroup__title">Allgemein/);
		const zu = html(h(ListGroup, { title: "Shop", open: false, onToggle: () => {}, children: h("li", null, "x") }));
		expect(zu).toContain('aria-expanded="false"');
		expect(zu).toContain('class="eda-group__body" hidden=""');
		expect(html(h(ListGroup, { title: "Fest", children: null }))).not.toContain("<button");
	});

	it("Umschalter so breit wie der Inhalt, auch in Flex-Spalten", () => {
		expect(UI_CSS).toMatch(/\.eda-seg\{display:inline-flex;align-self:flex-start;width:auto;/);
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
		expect(out).toMatch(/^<ul><li><button type="button" class="eda-row">/);
		expect(out).toContain('<span class="eda-sr">: bearbeiten</span>');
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
		expect(st).toContain('<span class="eda-sr">Blockiert den Betrieb: </span>');
		const chart = html(h(BarChart, { title: "Mails pro Tag", series: ["versendet", "fehlgeschlagen"], data: [{ label: "Montag", short: "1.12.", values: [3, 1] }] }));
		expect(chart).toContain('role="img" aria-label="Mails pro Tag"');
		expect(chart).toContain("<caption>Mails pro Tag</caption>");
		expect(chart).toContain("<td>Montag</td><td>3</td><td>1</td>");
	});
});

describe("Bestätigungsdialog (0.4.1)", () => {
	it("Bestätigungswort: genau gleich, Rand egal, Groß- und Kleinschreibung zählt", () => {
		expect(confirmWordMatches("2026-00013", "2026-00013")).toBe(true);
		expect(confirmWordMatches("  2026-00013 ", "2026-00013")).toBe(true);
		expect(confirmWordMatches("2026-0001", "2026-00013")).toBe(false);
		expect(confirmWordMatches("löschen", "LÖSCHEN")).toBe(false);
		expect(confirmWordMatches("", "LÖSCHEN")).toBe(false);
		expect(confirmWordMatches("", undefined)).toBe(true);
	});

	it("Doppelter Klick löst nur einmal aus; gesperrt, solange es läuft", async () => {
		let calls = 0;
		let release!: () => void;
		const busy: boolean[] = [];
		const run = confirmRunner(() => ((calls += 1), new Promise<void>((r) => (release = r))), { setBusy: (b) => busy.push(b), setError: () => {} });
		const first = run();
		const second = run();
		expect(await second).toBe(false);
		expect(calls).toBe(1);
		expect(busy).toEqual([true]);
		release();
		expect(await first).toBe(true);
		expect(busy).toEqual([true, false]);
	});

	it("Fehler: Text kommt in den Dialog, Ergebnis false, danach wieder auslösbar", async () => {
		const errors: (string | null)[] = [];
		let fail = true;
		const run = confirmRunner(
			async () => {
				if (fail) throw new Error("Gutschrift fehlgeschlagen");
			},
			{ setBusy: () => {}, setError: (e) => errors.push(e) },
		);
		expect(await run()).toBe(false);
		expect(errors).toEqual([null, "Gutschrift fehlgeschlagen"]);
		fail = false;
		expect(await run()).toBe(true);
		expect(errors.at(-1)).toBeNull();
		const anon = confirmRunner(() => Promise.reject(new Error("")), { setBusy: () => {}, setError: (e) => errors.push(e) });
		await anon();
		expect(errors.at(-1)).toMatch(/nicht geklappt/);
	});

	it("Markup: role, aria-modal, aria-labelledby; mit Wort sichtbar beschriftet und Knopf gesperrt", () => {
		const out = html(h(ConfirmDialog, { open: true, title: "Rechnung stornieren?", text: "Erstellt eine Gutschrift.", confirmLabel: "Stornieren", tone: "danger", confirmWord: "2026-00013", onConfirm: () => {}, onCancel: () => {} }));
		expect(out).toMatch(/<dialog class="eda-confirm eda-confirm--danger" role="dialog" aria-modal="true" aria-labelledby="([^"]+)-titel"/);
		const id = /aria-labelledby="([^"]+)"/.exec(out)![1];
		expect(out).toContain(`<h2 id="${id}" class="eda-confirm__title">Rechnung stornieren?</h2>`);
		expect(out).toContain("Zur Bestätigung <strong>2026-00013</strong> eingeben");
		expect(out).toMatch(/<label class="eda-confirm__word">.*<input/);
		expect(out).toMatch(/<button type="submit" class="eda-btn eda-btn--danger" disabled="">Stornieren<\/button>/);
		expect(out).toContain(">Abbrechen</button>");
	});

	it("Markup: ohne Wort aktiv; Fehler von außen als role=alert; busy sperrt beide Knöpfe", () => {
		const frei = html(h(ConfirmDialog, { open: true, title: "Verwerfen?", confirmLabel: "Verwerfen", onConfirm: () => {}, onCancel: () => {} }));
		expect(frei).toMatch(/<button type="submit" class="eda-btn eda-btn--primary">Verwerfen<\/button>/);
		expect(frei).not.toContain("<input");
		const fehler = html(h(ConfirmDialog, { open: true, title: "X", confirmLabel: "OK", error: "Server nicht erreichbar", busy: true, onConfirm: () => {}, onCancel: () => {} }));
		expect(fehler).toContain('<p class="eda-confirm__error" role="alert">Server nicht erreichbar</p>');
		expect(fehler).toMatch(/<button type="button" class="eda-btn eda-btn--secondary" disabled="">Abbrechen/);
		expect(fehler).toMatch(/disabled="" aria-busy="true">OK …/);
	});

	it("Position gegen Grundstyles abgesichert (Tailwind-Preflight setzt *{margin:0}, sonst klebt der Dialog oben links)", () => {
		const rule = /dialog\.eda-confirm\{([^}]*)\}/.exec(UI_CSS)?.[1] ?? "";
		for (const d of ["position:fixed", "inset:0", "margin:auto", "height:fit-content"]) expect(rule, d).toContain(d);
		expect(UI_CSS).toMatch(/dialog\.eda-confirm::backdrop\{background:rgb\(0 0 0\/\.45\)\}/);
	});

	it("Kein window.confirm mehr im Plugin", async () => {
		const { readFileSync, readdirSync, statSync } = await import("node:fs");
		const { join } = await import("node:path");
		const files: string[] = [];
		const walk = (d: string) => {
			for (const f of readdirSync(d)) {
				const p = join(d, f);
				if (statSync(p).isDirectory()) (f !== "__tests__" ? walk(p) : null);
				else if (/\.tsx?$/.test(f)) files.push(p);
			}
		};
		walk(join(__dirname, ".."));
		const hits = files.filter((f) => /(^|[^\w.])(window\.)?confirm\(/.test(readFileSync(f, "utf8")));
		expect(hits).toEqual([]);
	});
});

describe("Icons (0.4.1)", () => {
	it("Warenkorb, Paket, Wiederholen, Personen, Tabelle, LKW", () => {
		for (const n of ["cart", "package", "repeat", "users", "table", "truck"]) expect(isIconName(n), n).toBe(true);
	});
});

describe("Nachträge 0.5.2", () => {
	it("Empfänger an einer Stelle: bekannte Schlüssel, Betreiber:in, lesbarer Rückfall statt Rohwert", () => {
		expect(recipientLabel("kunde")).toBe("an Kund:innen");
		expect(recipientLabel("betreiber")).toBe("an die Betreiber:in");
		expect(recipientLabel("projekt_team")).toBe("an Projekt Team");
		expect(recipientLabel("vereinsVorstand")).toBe("an Vereins Vorstand");
		expect(recipientLabel("")).toBe("");
		expect(recipientLabel(undefined)).toBe("");
		expect(recipientLabel("constructor")).toBe("an Constructor");
	});

	it("Mail-Liste und Editor nutzen dieselbe Beschriftung", async () => {
		const { readFileSync } = await import("node:fs");
		for (const f of ["../admin/sections/mails.tsx", "../admin/editor/page.tsx"]) {
			const src = readFileSync(new URL(f, import.meta.url), "utf8");
			expect(src, f).toContain("recipientLabel(");
			expect(src, f).not.toContain("EMPF_LABEL");
		}
	});

	it("Diagramm-Beschriftung bleibt in der Card (viele Balken, schmale Spalten)", () => {
		expect(UI_CSS).toContain(".eda-chart__labels span{flex:1;min-width:0;display:flex;justify-content:center;white-space:nowrap}");
	});

	it("Icon für Formulare", () => {
		expect(isIconName("form")).toBe(true);
	});
});

describe("Nachträge 0.5.3", () => {
	it("Textbaustein: Fokus nur über die Randfarbe, ohne outline oder Ring", () => {
		const rule = (sel: string) => EDITOR_CSS.match(new RegExp(`${sel.replace(/[.:]/g, "\\$&")}\\{([^}]*)\\}`))?.[1] ?? "";
		expect(rule(".sm-rt:focus-within")).toBe("border-color:var(--sm-brand)");
		expect(EDITOR_CSS).toContain(".eda .sm-rt-area:focus,.eda .sm-rt-area:focus-visible{outline:none}");
		expect(EDITOR_CSS).not.toMatch(/\.sm-rt[^{]*\{[^}]*(outline:2px|box-shadow)/);
		// Knöpfe und andere Bedienelemente behalten den Tastatur-Fokus
		expect(UI_CSS).toContain(".eda :focus-visible{outline:2px solid var(--eda-brand);outline-offset:2px}");
	});

	it("Gruppen-Überschrift ohne Linie darunter", () => {
		const title = UI_CSS.match(/\.eda-group__title\{([^}]*)\}/)?.[1] ?? "";
		expect(title).not.toContain("border");
		expect(title).toContain("margin:6px 0 0");
	});
});

describe("Bereich „Vorlagen“ (0.5.5)", () => {
	it("heißt Vorlagen, Hash und Links bleiben bereich=mails bzw. mail=<id>", () => {
		const mails = NAV.find((n) => n.id === "mails")!;
		expect(mails.label).toBe("Vorlagen");
		expect(buildHash({ section: "mails" })).toBe("bereich=mails");
		expect(parseHash("#bereich=mails&gruppe=commerce", "dashboard")).toMatchObject({ section: "mails", gruppe: "commerce" });
		expect(parseHash("#mail=commerce.order-confirmation&anrede=sie", "dashboard")).toMatchObject({ section: "mails", mail: { id: "commerce.order-confirmation", anrede: "sie" } });
		// Seitenleiste und Wurzel des Pfads bleiben „E-Mails“
		expect(ADMIN_PAGES[0]!.label).toBe("E-Mails");
	});

	it("Liste, Pfad, Werkzeugleiste, leere Zustände und Abkürzung sagen Vorlagen", async () => {
		const { readFileSync } = await import("node:fs");
		const read = (f: string) => readFileSync(new URL(f, import.meta.url), "utf8");
		const list = read("../admin/sections/mails.tsx");
		expect(list).toContain('crumbs={[rootCrumb(go), { label: "Vorlagen" }]} title="Vorlagen"');
		expect(list).toContain('title="Vorlagen"\n');
		expect(list).toContain('label: "Vorlage suchen"');
		expect(list).toContain("von ${data.mails.length} Vorlagen");
		expect(list).toContain("Noch keine Vorlagen registriert.");
		expect(list).toContain("Keine Vorlage passt zu den Filtern.");
		expect(list).not.toMatch(/title="E-Mails"|label: "E-Mails"|"Mail suchen"/);
		expect(read("../admin/editor/page.tsx")).toContain('{ label: "Vorlagen", onClick: () => go({ section: "mails" }) }');
		expect(read("../admin/sections/dashboard.tsx")).toContain('title: "Vorlagen", text: mails ? `${mails.mails.length} Vorlagen');
		expect(read("../admin/sections/einstellungen.tsx")).toContain("unter Vorlagen bearbeiten");
	});
});

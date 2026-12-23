// @vitest-environment happy-dom
/**
 * Bausteine ab 0.5.0 (UI-Leitfaden § 11): Knopf-Stufen, Kopfzeile mit Aktions-Slots, klickbares Badge,
 * Info-Knopf (Tastatur), Werkzeugleiste mit Hash-Helfer, Listenzeile mit Raster, Klickzeile (Tastatur),
 * Seitenspalte. Mit happy-dom gerendert, damit Fokus, Klicks und Tasten echt laufen.
 */
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	ActionList,
	ActionRow,
	AdminShell,
	Button,
	BUTTON_VARIANTS,
	buttonClass,
	Card,
	Chip,
	InfoButton,
	ListEmpty,
	LabeledField,
	ListGroup,
	ListGroupStack,
	ListRow,
	ListToolbar,
	MainAside,
	PageHeader,
	Progress,
	readListState,
	sortByTone,
	splitHeaderActions,
	StatGrid,
	statGridClass,
	StatusList,
	useListHash,
	writeListState,
	type ListSpec,
} from "../admin/ui";
import { UI_CSS } from "../admin/ui/styles";
import { filterMails, mailFilters } from "../admin/sections/mails";
import { setupProgress } from "../admin/sections/dashboard";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Kinder als weitere Argumente (wie JSX); die Typen der Bausteine verlangen children in den Props
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const h = React.createElement as (type: any, props?: any, ...children: React.ReactNode[]) => React.ReactElement;
const html = (el: React.ReactElement) => renderToStaticMarkup(el);

let root: Root | null = null;
let host: HTMLElement | null = null;
async function mount(el: React.ReactElement): Promise<HTMLElement> {
	host = document.createElement("div");
	document.body.appendChild(host);
	root = createRoot(host);
	await act(async () => root!.render(el));
	return host;
}
afterEach(async () => {
	if (root) await act(async () => root!.unmount());
	host?.remove();
	root = null;
	host = null;
	window.history.replaceState(null, "", "/");
});
const key = async (target: EventTarget, k: string) => act(async () => void target.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true })));
const click = async (el: Element) => act(async () => (el as HTMLElement).click());
const frame = () => act(async () => new Promise<void>((r) => requestAnimationFrame(() => r())));

describe("Knopf-Stufen", () => {
	it("genau fünf Varianten, jede mit eigener Klasse; Standard ist Outline", () => {
		expect([...BUTTON_VARIANTS]).toEqual(["primary", "danger", "secondary", "link", "icon"]);
		expect(buttonClass()).toBe("eda-btn eda-btn--secondary");
		expect(buttonClass("danger", "sm", "x")).toBe("eda-btn eda-btn--danger eda-btn--sm x");
		for (const v of BUTTON_VARIANTS) expect(UI_CSS).toContain(`.eda-btn--${v}{`);
	});

	it("Gefahr und Primär sind gefüllt, Sekundär und Icon ohne Füllung, Link ohne Rahmen nur für Verweise", () => {
		expect(UI_CSS).toMatch(/\.eda-btn--primary\{background:var\(--eda-brand\)/);
		expect(UI_CSS).toMatch(/\.eda-btn--danger\{background:var\(--eda-danger\)/);
		expect(UI_CSS).toMatch(/\.eda-btn--secondary\{background:transparent\}/);
		expect(UI_CSS).toMatch(/\.eda-btn--icon\{[^}]*background:transparent/);
		expect(UI_CSS).not.toContain("eda-btn--ghost");
	});

	it("Icon-Knopf hat aria-label und Tooltip; href wird ein Link; busy sperrt", () => {
		expect(html(h(Button, { variant: "icon", icon: "trash", label: "Löschen" }))).toMatch(/^<button type="button" class="eda-btn eda-btn--icon" aria-label="Löschen" title="Löschen"><svg/);
		expect(html(h(Button, { variant: "link", href: "/x" }, "Alle anzeigen"))).toBe('<a class="eda-btn eda-btn--link" href="/x">Alle anzeigen</a>');
		const busy = html(h(Button, { variant: "primary", busy: true, busyText: "Speichert …" }, "Speichern"));
		expect(busy).toContain('disabled=""');
		expect(busy).toContain('aria-busy="true"');
		expect(busy).toContain(">Speichert …</button>");
		expect(html(h(Button, { type: "submit", form: "f" }, "Senden"))).toContain('type="submit"');
	});

	it("im Plugin keine alten Textknöpfe mehr (sm-btn, ghost, danger-solid)", async () => {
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
		walk(join(__dirname, "..", "admin"));
		const hits = files.filter((f) => /sm-btn|eda-btn--ghost|danger-solid|sm-link-btn/.test(readFileSync(f, "utf8")));
		expect(hits).toEqual([]);
	});
});

describe("Kopfzeile mit Aktions-Slots", () => {
	it("höchstens zwei sekundäre sichtbar, weitere vorne im Menü", () => {
		const a = (label: string) => ({ label, onClick: () => {} });
		const r = splitHeaderActions([a("A"), a("B"), a("C")], [{ label: "M", onSelect: () => {} }]);
		expect(r.visible.map((x) => x.label)).toEqual(["A", "B"]);
		expect(r.menu.map((x) => x.label)).toEqual(["C", "M"]);
	});

	it("Reihenfolge rechts: Speicherstatus, sekundär (Outline), primär, Menü; Gefahr rot gefüllt", async () => {
		const el = await mount(
			h(
				AdminShell,
				{ items: [{ id: "a", label: "A", icon: "dashboard" }], active: "a", onNavigate: () => {}, navLabel: "Bereiche" },
				h(PageHeader, {
					crumbs: [{ label: "Shop" }, { label: "Bestellung 2026-00004" }],
					title: "2026-00004",
					dirty: false,
					primary: { label: "Erstatten …", tone: "danger", onClick: () => {} },
					secondary: [{ label: "Rechnung", icon: "rechnung", onClick: () => {} }, { label: "Versand erfassen", onClick: () => {} }, { label: "Retoure", onClick: () => {} }],
					menu: [{ label: "XML-Rechnung", onSelect: () => {} }],
				}),
			),
		);
		const right = el.querySelector(".eda-head__right")!;
		const kids = [...right.children].map((c) => c.className.split(" ").slice(0, 2).join(" ") + ":" + (c.textContent ?? ""));
		expect(kids).toEqual(["eda-status:Alles gespeichert", "eda-btn eda-btn--secondary:Rechnung", "eda-btn eda-btn--secondary:Versand erfassen", "eda-btn eda-btn--danger:Erstatten …", "eda-pop-wrap:"]);
		expect(el.querySelector(".eda-crumbs")!.textContent).toBe("ShopBestellung 2026-00004");
		// Menü enthält die dritte sekundäre Aktion
		await click(right.querySelector("[aria-haspopup=menu]")!);
		expect([...right.querySelectorAll("[role=menuitem]")].map((b) => b.textContent)).toEqual(["Retoure", "XML-Rechnung"]);
	});
});

describe("Klickbares Badge", () => {
	it("ohne Ziel eine Anzeige, mit onClick ein Knopf mit Ziel für Screenreader, mit href ein Link", async () => {
		expect(html(h(Chip, { tone: "ok" }, "Versand aktiv"))).toBe('<span class="eda-chip eda-chip--ok">Versand aktiv</span>');
		const onClick = vi.fn();
		const el = await mount(h(Chip, { tone: "ok", onClick, label: "Zum Versand" }, "Versand aktiv"));
		const b = el.querySelector("button.eda-chip--link")!;
		expect(b.getAttribute("title")).toBe("Zum Versand");
		expect(b.textContent).toBe("Versand aktiv – Zum Versand");
		await click(b);
		expect(onClick).toHaveBeenCalledOnce();
		expect(html(h(Chip, { tone: "warn", href: "#bereich=einstellungen", label: "Zu den Einstellungen" }, "Testmodus"))).toMatch(/^<a class="eda-chip eda-chip--warn eda-chip--link" href="#bereich=einstellungen"/);
		expect(UI_CSS).toContain(".eda :focus-visible{outline:2px solid var(--eda-brand)");
	});
});

describe("Info-Knopf (Tastatur)", () => {
	it("aria-expanded, aria-controls, Fokus ins Popover, Escape schließt und gibt den Fokus zurück", async () => {
		const el = await mount(h(InfoButton, { label: "Mehr zum Versand", title: "Versand" }, h("p", null, "Längere Erklärung.")));
		const btn = el.querySelector<HTMLButtonElement>(".eda-info__btn")!;
		expect(btn.tagName).toBe("BUTTON");
		expect(btn.getAttribute("aria-label")).toBe("Mehr zum Versand");
		expect(btn.getAttribute("aria-expanded")).toBe("false");
		expect(btn.hasAttribute("aria-controls")).toBe(false);
		btn.focus();
		await click(btn);
		expect(btn.getAttribute("aria-expanded")).toBe("true");
		const pop = el.querySelector<HTMLElement>(".eda-info__pop")!;
		expect(pop.getAttribute("role")).toBe("dialog");
		expect(pop.getAttribute("aria-label")).toBe("Versand");
		expect(btn.getAttribute("aria-controls")).toBe(pop.id);
		expect(document.activeElement).toBe(pop);
		expect(pop.textContent).toContain("Längere Erklärung.");
		await key(pop, "Escape");
		await frame();
		expect(el.querySelector(".eda-info__pop")).toBeNull();
		expect(btn.getAttribute("aria-expanded")).toBe("false");
		expect(document.activeElement).toBe(btn);
	});

	it("Schließen-Knopf und Klick daneben schließen", async () => {
		const el = await mount(h("div", null, h(InfoButton, { label: "Info" }, "Text"), h("span", { id: "draussen" }, "x")));
		await click(el.querySelector(".eda-info__btn")!);
		await click(el.querySelector(".eda-info__close")!);
		expect(el.querySelector(".eda-info__pop")).toBeNull();
		await click(el.querySelector(".eda-info__btn")!);
		await act(async () => void el.querySelector("#draussen")!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })));
		expect(el.querySelector(".eda-info__pop")).toBeNull();
	});

	it("Popover hat eigene Maße und überschreibt die Grundstyles (Preflight)", () => {
		expect(UI_CSS).toMatch(/\.eda-pop\.eda-info__pop\{width:min\(340px/);
		expect(UI_CSS).toMatch(/\.eda-info__btn\{[^}]*margin:0;padding:0;border:0/);
		expect(UI_CSS).toMatch(/\.eda-pop\{position:absolute;top:calc\(100% \+ 6px\);z-index:30/);
	});
});

describe("Werkzeugleiste und Hash", () => {
	const spec: ListSpec = {
		filters: [
			{ key: "herkunft", label: "Herkunft", options: [{ value: "commerce", label: "Shop" }, { value: "kurse", label: "Kurse" }] },
			{ key: "angepasst", label: "angepasst" },
		],
		sorts: ["datum", "betrag"],
		defaultSort: "datum",
	};

	it("liest nur bekannte Filter, Werte und Sortierungen", () => {
		expect(readListState("#bereich=mails&q=rech&f-herkunft=commerce&f-angepasst=1&sort=betrag", spec)).toEqual({ q: "rech", filters: { herkunft: "commerce", angepasst: "1" }, sort: "betrag" });
		expect(readListState("#f-herkunft=unsinn&f-angepasst=ja&f-fremd=x&sort=<script>", spec)).toEqual({ q: "", filters: {}, sort: "" });
		expect(readListState("#sort=datum", spec).sort).toBe("");
		expect(readListState("", spec)).toEqual({ q: "", filters: {}, sort: "" });
	});

	it("schreibt eigene Parameter, lässt die übrigen stehen, lässt Standard und Leeres weg", () => {
		expect(writeListState("#bereich=mails&gruppe=commerce&q=alt", { q: "neu", filters: { herkunft: "kurse" }, sort: "betrag" }, spec)).toBe("bereich=mails&gruppe=commerce&q=neu&f-herkunft=kurse&sort=betrag");
		expect(writeListState("bereich=mails&f-herkunft=kurse", { q: " ", filters: {}, sort: "datum" }, spec)).toBe("bereich=mails");
		expect(writeListState("", { q: "", filters: { herkunft: "unsinn", angepasst: "1" }, sort: "" }, spec)).toBe("f-angepasst=1");
	});

	it("Präfix trennt zwei Listen auf einer Seite; hin und zurück ergibt denselben Zustand", () => {
		const p = { ...spec, prefix: "abos" };
		const state = { q: "Müller & Söhne", filters: { herkunft: "commerce" }, sort: "betrag" };
		const hash = writeListState("#bereich=x&q=andere", state, p);
		expect(hash).toContain("abos-q=");
		expect(hash).toContain("q=andere");
		expect(readListState(hash, p)).toEqual(state);
	});

	it("Chips: Umschalt-Chip an, Menü-Chip wählen, × entfernt; Suche und Sortierung melden Änderungen", async () => {
		const onFilters = vi.fn();
		const onSearch = vi.fn();
		const onSort = vi.fn();
		const props = { search: { value: "", onChange: onSearch, label: "Mail suchen" }, filters: spec.filters, onFilters, sort: { value: "datum", options: [{ value: "datum", label: "Datum" }, { value: "betrag", label: "Betrag" }], onChange: onSort }, count: "28 Mails" };
		const el = await mount(h(ListToolbar, { ...props, active: {} }));
		const chips = [...el.querySelectorAll<HTMLButtonElement>(".eda-fchip")];
		expect(chips.map((c) => c.textContent)).toEqual(["Herkunft", "angepasst"]);
		await click(chips[1]!);
		expect(onFilters).toHaveBeenLastCalledWith({ angepasst: "1" });
		await click(chips[0]!);
		expect(chips[0]!.getAttribute("aria-expanded")).toBe("true");
		const items = [...el.querySelectorAll<HTMLButtonElement>("[role=menuitem]")];
		expect(document.activeElement).toBe(items[0]);
		await key(items[0]!, "ArrowDown");
		expect(document.activeElement).toBe(items[1]);
		await click(items[1]!);
		expect(onFilters).toHaveBeenLastCalledWith({ herkunft: "kurse" });
		expect(el.querySelector("label.eda-ltb__search input")!.getAttribute("type")).toBe("search");
		expect(el.querySelector(".eda-ltb__count")!.textContent).toBe("28 Mails");
		await act(async () => root!.render(h(ListToolbar, { ...props, active: { herkunft: "commerce", angepasst: "1" } })));
		const on = [...el.querySelectorAll(".eda-fchip.is-on")];
		expect(on.map((c) => c.textContent)).toEqual(["Herkunft: Shop", "angepasst"]);
		const x = el.querySelector<HTMLButtonElement>('[aria-label="Filter „Herkunft: Shop“ entfernen"]')!;
		await click(x);
		expect(onFilters).toHaveBeenLastCalledWith({ angepasst: "1" });
	});

	it("useListHash spiegelt den Zustand in den Hash (ohne neuen Verlaufseintrag) und übernimmt Änderungen von außen", async () => {
		window.history.replaceState(null, "", "/admin#bereich=mails&f-angepasst=1");
		const seen: string[] = [];
		let setter: ((s: { q: string; filters: Record<string, string>; sort: string }) => void) | null = null;
		function Probe() {
			const [state, set] = useListHash(spec);
			setter = set;
			seen.push(JSON.stringify(state.filters));
			return null;
		}
		await mount(h(Probe));
		expect(seen.at(-1)).toBe('{"angepasst":"1"}');
		const len = window.history.length;
		await act(async () => setter!({ q: "beleg", filters: { herkunft: "commerce" }, sort: "betrag" }));
		expect(window.location.hash).toBe("#bereich=mails&q=beleg&f-herkunft=commerce&sort=betrag");
		expect(window.history.length).toBe(len);
		await act(async () => {
			window.location.hash = "#bereich=mails&f-herkunft=kurse";
			window.dispatchEvent(new HashChangeEvent("hashchange"));
		});
		expect(seen.at(-1)).toBe('{"herkunft":"kurse"}');
	});
});

describe("Listenzeile mit Raster und leerer Zustand", () => {
	it("Spalten-Template an der Gruppe gilt für alle Zeilen; feste Maße 12/16 px, Mindesthöhe", () => {
		const out = html(h(ListGroup, { title: "Bestellungen", columns: "minmax(0,2fr) 110px 90px auto auto" }, h(ListRow, { title: "2026-00004", sub: "Jörg Müßig", cells: ["15.12.26", "135,66 €"], onClick: () => {}, end: "open" })));
		expect(out).toContain('style="--eda-row-cols:minmax(0,2fr) 110px 90px auto auto"');
		expect(out).toContain('<span class="eda-row__cell">15.12.26</span><span class="eda-row__cell">135,66 €</span><span class="eda-row__badges"></span>');
		expect(out).toContain('class="eda-row eda-row--noicon"');
		expect(UI_CSS).toMatch(/\.eda-row\{display:grid;grid-template-columns:var\(--eda-row-cols,[^)]*\)[^}]*min-height:56px;margin:0;padding:12px 16px/);
		// seitlich bündig zur ersten Spalte; ab 0.5.3 ohne Linie darunter
		expect(UI_CSS).toMatch(/\.eda-group__title\{[^}]*padding:0 16px 2px/);
	});

	it("Pfeil statt Stift mit end=open; ohne Ziel nicht klickbar und ohne Zeichen", () => {
		expect(html(h(ListRow, { title: "A", href: "#x", end: "open" }))).toMatch(/^<li><a class="eda-row eda-row--noicon" href="#x">/);
		const still = html(h(ListRow, { title: "A" }));
		expect(still).toContain("eda-row--static");
		expect(still).not.toContain("<svg");
		expect(still).not.toContain("<button");
	});

	it("leerer Zustand: Satz und optional ein Knopf", async () => {
		expect(html(h(ListEmpty, { text: "Noch keine Verträge." }))).toBe('<div class="eda-empty" role="status"><p>Noch keine Verträge.</p></div>');
		const onClick = vi.fn();
		const el = await mount(h(ListEmpty, { text: "Keine Mail passt.", action: { label: "Filter zurücksetzen", onClick } }));
		const b = el.querySelector("button")!;
		expect(b.className).toBe("eda-btn eda-btn--secondary");
		await click(b);
		expect(onClick).toHaveBeenCalledOnce();
	});
});

describe("Klickzeile „Braucht Aktion“ (Tastatur)", () => {
	it("die ganze Zeile ist genau ein Knopf ohne weitere Knöpfe; erreichbar per Tab und auslösbar", async () => {
		const onClick = vi.fn();
		const el = await mount(h(ActionList, { items: [{ tone: "warn", title: "W-2026-00002 · Bestellung 2026-00004", meta: "15.12.26 · bereits erstattet", onClick, actionLabel: "Bestellung öffnen" }] }));
		const li = el.querySelector("li")!;
		const focusable = li.querySelectorAll("button,a,input,select,[tabindex]");
		expect(focusable).toHaveLength(1);
		const row = focusable[0] as HTMLButtonElement;
		expect(row.tagName).toBe("BUTTON");
		expect(row.getAttribute("type")).toBe("button");
		expect(row.tabIndex).toBe(0);
		row.focus();
		expect(document.activeElement).toBe(row);
		await click(row);
		expect(onClick).toHaveBeenCalledOnce();
		expect(row.textContent).toBe("Sollte erledigt werden: W-2026-00002 · Bestellung 2026-0000415.12.26 · bereits erstattet – Bestellung öffnen");
		expect(row.querySelector(".eda-arow__go")).not.toBeNull();
	});

	it("mit href ein Link; ohne Ziel weder fokussierbar noch Pfeil", () => {
		expect(html(h(ActionRow, { tone: "error", title: "Versand nicht eingerichtet", href: "#bereich=versand" }))).toMatch(/^<li class="eda-arows__item"><a class="eda-arow eda-arow--error" href="#bereich=versand">/);
		const still = html(h(ActionRow, { tone: "ok", title: "Versand läuft" }));
		expect(still).toMatch(/<div class="eda-arow eda-arow--ok">/);
		expect(still).not.toContain("eda-arow__go");
	});

	it("rot vor gelb; StatusList baut darauf auf, die Zeile führt zur Lösung", async () => {
		expect(sortByTone([{ tone: "ok" as const, n: 1 }, { tone: "warn" as const, n: 2 }, { tone: "error" as const, n: 3 }, { tone: "warn" as const, n: 4 }]).map((x) => x.n)).toEqual([3, 2, 4, 1]);
		const go = vi.fn();
		const el = await mount(h(StatusList, { items: [{ tone: "ok", title: "Versand läuft" }, { tone: "error", title: "Versand nicht eingerichtet", text: "Zugangsdaten eintragen.", action: { label: "Versand öffnen", onClick: go } }] }));
		const rows = [...el.querySelectorAll(".eda-arow")];
		expect(rows.map((r) => r.tagName)).toEqual(["BUTTON", "DIV"]);
		expect(el.querySelectorAll(".eda-btn")).toHaveLength(0);
		await click(rows[0]!);
		expect(go).toHaveBeenCalledOnce();
	});

	it("Fortschritt mit Zahl und progressbar", () => {
		const out = html(h(Progress, { done: 9, total: 16, label: "Bereit für den Livebetrieb" }));
		expect(out).toContain("<span>9/16</span>");
		expect(out).toContain('role="progressbar" aria-label="Bereit für den Livebetrieb" aria-valuemin="0" aria-valuemax="16" aria-valuenow="9" aria-valuetext="9 von 16"');
		expect(out).toContain('style="width:56%"');
	});
});

describe("Kennzahlen", () => {
	it("nie eine Kachel allein: 4 nebeneinander, bei wenig Platz 2×2; 3 und 2 sonst untereinander", () => {
		expect(statGridClass(4)).toBe("eda-stats eda-stats--4");
		expect(statGridClass(5)).toBe("eda-stats");
		expect(statGridClass(0)).toBe("eda-stats");
		expect(UI_CSS).toContain(".eda-stats--4{grid-template-columns:repeat(4,minmax(0,1fr))}");
		expect(UI_CSS).toContain("@container edastats (max-width:599px){.eda-stats--4{grid-template-columns:repeat(2,minmax(0,1fr))}.eda-stats--3{grid-template-columns:minmax(0,1fr)}}");
		const out = html(h(StatGrid, { stats: ["Versendet", "Fehlgeschlagen", "Geplant", "Widerspruch"].map((label) => ({ label, value: 1 })) }));
		expect(out).toMatch(/^<div class="eda-statwrap"><dl class="eda-stats eda-stats--4">/);
	});
});

describe("Hauptteil + Seitenspalte und Card", () => {
	it("3:1, Seitenspalte als benannte aside, sticky; unter 1100 px untereinander", () => {
		const out = html(h(MainAside, { aside: h("p", null, "Zu erledigen"), asideLabel: "Zu erledigen" }, h("p", null, "Zahlen")));
		expect(out).toBe('<div class="eda-split"><div class="eda-split__main"><p>Zahlen</p></div><aside class="eda-split__aside" aria-label="Zu erledigen"><p>Zu erledigen</p></aside></div>');
		expect(UI_CSS).toContain(".eda-split{display:grid;grid-template-columns:minmax(0,3fr) var(--eda-aside,minmax(260px,1fr))");
		expect(UI_CSS).toContain(".eda-split__aside{position:sticky;top:calc(var(--eda-head-h,93px) - 9px)}");
		// bündig zum Bereichsmenü links
		expect(UI_CSS).toContain(".eda-nav{position:sticky;top:calc(var(--eda-head-h,93px) - 9px);");
		expect(UI_CSS).toContain("@container eda (max-width:1100px){.eda-split{grid-template-columns:minmax(0,1fr)}");
		expect(html(h(MainAside, { aside: null, asideLabel: "Vorschau", asideWidth: "minmax(340px,480px)", scroll: true }, null))).toContain('style="--eda-aside:minmax(340px,480px)"');
	});

	it("Card: Titel mit Info-Knopf, ein Satz darunter, Aktionen in der Titelleiste", () => {
		const out = html(h(Card, { title: "Testmail", intro: "Schickt eine kurze Mail.", info: "Höchstens 10 pro Stunde.", actions: h(Button, { variant: "primary" }, "Senden") }, h("p", null, "Inhalt")));
		expect(out).toMatch(/^<section class="eda-card" aria-labelledby="(_R_[^"]+)"><div class="eda-card__head"><div class="eda-card__titles"><div class="eda-card__title"><h3 id="\1">Testmail<\/h3>/);
		expect(out).toContain('aria-label="Mehr zu Testmail"');
		expect(out).toContain('<p class="eda-card__intro">Schickt eine kurze Mail.</p>');
		expect(out).toContain('<div class="eda-card__actions"><button type="button" class="eda-btn eda-btn--primary">Senden</button></div>');
		expect(html(h(Card, { as: "form", id: "f", title: "Zugangsdaten" }))).toMatch(/^<form class="eda-card" aria-labelledby="[^"]+" id="f">/);
	});
});

describe("Mail-Plugin nach den Mustern", () => {
	const mail = (id: string, herkunft: string, custom = false) => ({
		id,
		titel: id,
		beschreibung: "",
		herkunft: { key: herkunft, label: herkunft === "commerce" ? "Shop" : "Konto & System", order: herkunft === "commerce" ? 10 : 90 },
		status: { du: { custom, outdated: false, problem: null }, sie: null },
	});

	it("Filter der Mail-Liste: Herkunft in Reihenfolge, „angepasst“ als Umschalter", () => {
		const list = [mail("a", "system"), mail("b", "commerce", true), mail("c", "commerce")];
		expect(mailFilters(list)).toEqual([
			{ key: "herkunft", label: "Herkunft", options: [{ value: "commerce", label: "Shop" }, { value: "system", label: "Konto & System" }] },
			{ key: "angepasst", label: "angepasst" },
		]);
		expect(filterMails(list as never, "", { herkunft: "commerce" }).map((m) => m.id)).toEqual(["b", "c"]);
		expect(filterMails(list as never, "", { angepasst: "1" }).map((m) => m.id)).toEqual(["b"]);
		expect(filterMails(list as never, "A", {}).map((m) => m.id)).toEqual(["a"]);
	});

	it("Fortschritt der Einrichtung zählt den Anbieter nur, wenn er lesbar ist", () => {
		const dash = { setup: { ready: true }, lastTest: { ok: false } } as never;
		expect(setupProgress(dash, "smtp-mailer")).toEqual({ done: 2, total: 3, label: "Bereit für den Versand" });
		expect(setupProgress(dash, undefined)).toEqual({ done: 1, total: 2, label: "Bereit für den Versand" });
	});
});

describe("Gruppe als Card mit Zusammenfassung (0.5.4)", () => {
	const accName = (el: Element) => (el.textContent ?? "").replace(/\s+/g, " ").trim();

	function CardGroup({ start = true }: { start?: boolean }) {
		const [open, setOpen] = React.useState(start);
		return h(
			ListGroupStack,
			null,
			h(ListGroup, { variant: "card", title: "Positionen", summary: "1 Position · 29,00 €", open, onToggle: () => setOpen((o: boolean) => !o) }, h(ListRow, { title: "Kurs", cells: ["29,00 €"] })),
			h(ListGroup, { variant: "card", title: "Adresse", plain: true, open: false, onToggle: () => {} }, h("p", null, "Musterweg 1")),
		);
	}

	it("offen: Card mit Kopfzeile als Knopf, Zeilen ohne zweite Card, keine Linie", () => {
		const out = html(h(CardGroup, {}));
		expect(out).toMatch(/^<div class="eda-groupstack">/);
		expect(out).toContain('<section class="eda-group eda-group--card"');
		expect(out).toMatch(/<h3 id="[^"]+" class="eda-group__head"><button type="button" class="eda-group__headbtn" aria-expanded="true" aria-controls="[^"]+-inhalt">/);
		expect(out).toContain('<span class="eda-group__name">Positionen</span><span class="eda-group__summary"><span class="eda-sr">, </span>1 Position · 29,00 €</span>');
		expect(out).toMatch(/<div id="[^"]+-inhalt" class="eda-group__cardbody"><ul class="eda-rows">/);
		expect(out).not.toContain("eda-card--flush eda-rows");
		// zweite Gruppe: zu, nur die Kopfzeile sichtbar; plain mit Innenabstand
		expect(out).toMatch(/aria-expanded="false"[^>]*>.*?Adresse.*?<div id="[^"]+-inhalt" class="eda-group__cardbody" hidden=""><div class="eda-group__content"><p>Musterweg 1<\/p>/);
	});

	it("ohne Zusammenfassung kein Trenner im Namen; ohne onToggle kein Knopf", () => {
		const out = html(h(ListGroup, { variant: "card", title: "Notizen", plain: true }, "x"));
		expect(out).not.toContain("eda-group__summary");
		expect(out).not.toContain("<button");
		expect(out).toContain('<span class="eda-group__headbtn"><span class="eda-group__name">Notizen</span></span>');
	});

	it("auf- und zuklappen per Klick und Tastatur; Name enthält die Zusammenfassung", async () => {
		const host = await mount(h(CardGroup, {}));
		const btn = host.querySelector("button.eda-group__headbtn") as HTMLButtonElement;
		const body = document.getElementById(btn.getAttribute("aria-controls")!)!;
		expect(accName(btn)).toBe("Positionen, 1 Position · 29,00 €");
		expect(host.querySelector("section")!.getAttribute("aria-labelledby")).toBe(btn.parentElement!.id);
		expect(body.hidden).toBe(false);
		await act(async () => btn.click());
		expect(btn.getAttribute("aria-expanded")).toBe("false");
		expect(body.hidden).toBe(true);
		expect(btn.querySelector("svg")).not.toBeNull();
		btn.focus();
		expect(document.activeElement).toBe(btn);
		await act(async () => btn.click());
		expect(btn.getAttribute("aria-expanded")).toBe("true");
		expect(body.hidden).toBe(false);
	});

	it("CSS: Card, Kopfzeile 14 px halbfett ohne Großbuchstaben, Zusammenfassung gedämpft mit Auslassung, Fokus an der Kopfzeile, 8 px Abstand", () => {
		const rule = (sel: string) => UI_CSS.match(new RegExp(`(?:^|\\n)${sel.replace(/[.\[\]=:]/g, "\\$&")}\\{([^}]*)\\}`))?.[1] ?? "";
		expect(rule(".eda-group--card")).toBe("gap:0;border:1px solid var(--eda-line);border-radius:12px;background:var(--eda-bg);overflow:hidden");
		expect(rule(".eda-group__head")).toContain("font-size:14px;font-weight:600");
		expect(rule(".eda-group__head")).toContain("text-transform:none");
		expect(rule(".eda-group__summary")).toMatch(/margin-left:auto.*overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;font-weight:400;color:var\(--eda-sub\)/);
		expect(rule(".eda .eda-group__headbtn:focus-visible")).toBe("outline:2px solid var(--eda-brand);outline-offset:-2px");
		expect(rule(".eda-groupstack")).toBe("display:flex;flex-direction:column;gap:8px");
		expect(rule(".eda-group__cardbody[hidden]")).toBe("display:none");
		// keine Linie zwischen Kopf und Inhalt
		expect(rule(".eda-group__head") + rule(".eda-group__headbtn")).not.toContain("border-bottom");
	});

	it("bisherige Gruppe bleibt Standard und unverändert", () => {
		const out = html(h(ListGroup, { title: "Shop", count: 4 }, h(ListRow, { title: "A" })));
		expect(out).toMatch(/^<section class="eda-group" aria-labelledby="[^"]+"><h3 id="[^"]+" class="eda-group__title">Shop<span class="eda-group__count">/);
		expect(out).toContain('<ul class="eda-card eda-card--flush eda-rows">');
	});
});

describe("Feld mit Info-Knopf und Zeile mit Eyebrow (0.5.4)", () => {
	it("LabeledField: (i) hinter der Beschriftung, eigener Knopf, nicht Teil des Feldnamens", async () => {
		const host = await mount(h(LabeledField, { label: "Leistungsart", info: "Steht auf der Rechnung.", hint: "Pflicht für Rechnungen", children: (id: string, d?: string) => h("input", { id, "aria-describedby": d }) }));
		const row = host.querySelector(".eda-label-row")!;
		const label = row.querySelector("label.eda-label") as HTMLLabelElement;
		const btn = row.querySelector("button.eda-info__btn") as HTMLButtonElement;
		expect(label.textContent).toBe("Leistungsart");
		expect(label.nextElementSibling?.contains(btn)).toBe(true);
		expect(btn.getAttribute("aria-label")).toBe("Mehr zu Leistungsart");
		expect(label.contains(btn)).toBe(false);
		const input = host.querySelector("input")!;
		expect(label.htmlFor).toBe(input.id);
		// Beschreibung des Felds bleibt der Hinweis, nicht der Info-Text
		expect(document.getElementById(input.getAttribute("aria-describedby")!)!.textContent).toBe("Pflicht für Rechnungen");
		await act(async () => btn.click());
		expect(btn.getAttribute("aria-expanded")).toBe("true");
		expect(host.textContent).toContain("Steht auf der Rechnung.");
		await act(async () => {
			document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
		});
		expect(btn.getAttribute("aria-expanded")).toBe("false");
		expect(document.activeElement).toBe(btn);
	});

	it("LabeledField ohne info: Markup wie bisher", () => {
		const out = html(h(LabeledField, { label: "Name", children: (id: string) => h("input", { id }) }));
		expect(out).toMatch(/^<div class="eda-field"><label class="eda-label" for="[^"]+">Name<\/label><div class="eda-field__row">/);
		expect(UI_CSS).toContain(".eda-label-row{display:flex;align-items:center;gap:6px;min-width:0}");
	});

	it("ListRow: Art, Titel, Hinweise in dieser Reihenfolge, alles im Namen des Links", async () => {
		const host = await mount(
			h("ul", null,
				h(ListRow, {
					title: "Grundkurs",
					sub: "29,00 €",
					href: "#produkt=1",
					end: "open",
					actionLabel: "öffnen",
					eyebrow: "Ware · 7 %",
					hints: [{ tone: "error", text: "Preis fehlt" }, { tone: "warn", text: "Leistungsart fehlt" }, { tone: "neutral", text: "Verkauf aus" }, { tone: "ok", text: "Bezahlt" }],
				}),
			),
		);
		const link = host.querySelector("li > a.eda-row")!;
		expect([...link.querySelector(".eda-row__text")!.children].map((c) => c.className || c.tagName)).toEqual(["eda-row__eyebrow", "STRONG", "eda-row__sub", "eda-row__hints", "eda-sr"]);
		expect(link.textContent).toBe("Ware · 7 %, Grundkurs29,00 €, Fehler: Preis fehlt, Hinweis: Leistungsart fehlt, Verkauf aus, Bezahlt: öffnen");
		expect([...link.querySelectorAll(".eda-row__hint")].map((c) => c.className)).toEqual(["eda-row__hint eda-row__hint--error", "eda-row__hint eda-row__hint--warn", "eda-row__hint eda-row__hint--neutral", "eda-row__hint eda-row__hint--ok"]);
		// jeder Ton hat seine Punktfarbe; warn ist die Grundregel
		for (const [tone, color] of [["error", "danger"], ["ok", "ok"], ["neutral", "sub"]]) expect(UI_CSS).toContain(`.eda-row__hint--${tone}::before{background:var(--eda-${color})}`);
		// einfache Schrift im Fluss, nicht mehr absolut gesetzt
		expect(UI_CSS).toMatch(/\.eda-row__eyebrow\{font-size:12px;line-height:1\.3;color:var\(--eda-sub\);/);
		expect(UI_CSS).not.toContain("eda-row--eyebrow");
		expect(UI_CSS).not.toContain("eda-rowwrap");
	});

	it("ListRow: Bild in 48 px mit festen Maßen; lädt es nicht, kommt das Symbol", async () => {
		const host = await mount(h("ul", null, h(ListRow, { icon: "package", iconLabel: "Ware", image: "/bild.webp", iconSize: "lg", title: "Fotobuch", onClick: () => {} })));
		const row = host.querySelector("button.eda-row")!;
		expect(row.className).toBe("eda-row eda-row--lg");
		const img = row.querySelector<HTMLImageElement>(".eda-row__icon--lg > img")!;
		expect(Object.fromEntries(["src", "alt", "width", "height", "loading"].map((k) => [k, img.getAttribute(k)]))).toEqual({ src: "/bild.webp", alt: "", width: "48", height: "48", loading: "lazy" });
		expect(row.querySelector(".eda-row__icon svg")).toBeNull();
		await act(async () => void img.dispatchEvent(new Event("error")));
		expect(row.querySelector("img")).toBeNull();
		expect(row.querySelector(".eda-row__icon--lg > svg")!.getAttribute("width")).toBe("22");
		expect(row.querySelector(".eda-row__icon .eda-sr")!.textContent).toBe("Ware");
		expect(UI_CSS).toContain(".eda-row__icon--lg{width:48px;height:48px}");
	});

	it("ListRow ohne Art, Hinweis, Bild: Markup wie bisher", () => {
		const alt = '<li><button type="button" class="eda-row"><span class="eda-row__icon" title="Ware"><svg ICON</svg><span class="eda-sr">Ware</span></span><span class="eda-row__text"><strong>A</strong><span class="eda-row__sub">B</span></span><span class="eda-row__badges"></span><span class="eda-row__edit" aria-hidden="true"><svg ICON</svg></span></button></li>';
		const out = html(h(ListRow, { icon: "package", iconLabel: "Ware", title: "A", sub: "B", onClick: () => {}, eyebrow: "", hints: [] }));
		expect(out.replace(/<svg .*?<\/svg>/g, "<svg ICON</svg>")).toBe(alt);
		expect(html(h(ListRow, { title: "A", href: "#x" }))).toMatch(/^<li><a class="eda-row eda-row--noicon" href="#x"><span class="eda-row__text"><strong>A<\/strong><\/span>/);
	});
});

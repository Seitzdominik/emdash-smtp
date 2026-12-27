// @vitest-environment happy-dom
/**
 * Admin-Vorlage 0.5.9: Bezugsrahmen der Plugin-Seite (EmDash-Rahmen verrutscht nicht), Fenster bleiben im Bild,
 * Text je Ton einstellbar, Schalter und Tab-Leiste.
 */
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ActionList, BarChart, InfoButton, isIconName, ListGroup, StatusList, Switch, TabBar, tabId, tabPanelId } from "../admin/ui";
import { popShift } from "../admin/ui/controls";
import { tabEdges, tabKeyTarget, tabScrollLeft } from "../admin/ui/tabs";
import { UI_CSS } from "../admin/ui/styles";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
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
	root = host = null;
});
/** Regeln eines Selektors, der genau so am Zeilenanfang steht */
const rule = (selector: string) => UI_CSS.split("\n").filter((l) => l.startsWith(`${selector}{`)).join("\n");

describe("EmDash-Rahmen verrutscht nicht", () => {
	it("die Plugin-Seite ist Bezugsrahmen für absolut gesetzte Texte für Screenreader", () => {
		expect(rule(".eda-sr")).toContain("position:absolute");
		// .eda ist über mehrere Zeilen geschrieben: der ganze erste Block zählt
		const eda = UI_CSS.match(/(?:^|\n)\.eda\{([^}]*)\}/)?.[1];
		expect(eda).toBeDefined();
		expect(eda).toMatch(/(^|;|\s)position:relative(;|$)/);
	});
	it("die Tabelle zum Diagramm steckt in einer versteckten Hülle, weil sie sich selbst nicht stauchen lässt", () => {
		const out = html(h(BarChart, { title: "Mails", series: ["versendet"], data: [{ label: "Montag", short: "Mo", values: [3] }] }));
		expect(out).toContain('<div class="eda-sr"><table><caption>Mails</caption>');
		expect(out).not.toContain('<table class="eda-sr"');
	});
});

describe("Info-Fenster und Menüs bleiben im Bild", () => {
	it("rückt nur, wenn das Fenster übersteht; zu breite stehen links bündig", () => {
		expect(popShift(100, 300, 0, 400)).toBe(0);
		expect(popShift(200, 450, 0, 400)).toBe(-50);
		expect(popShift(-30, 200, 0, 400)).toBe(30);
		expect(popShift(50, 500, 0, 400)).toBe(-50);
	});
	it("misst rechtsbündig, damit das Fenster nie über den Rand steht, auch nicht kurz (Handy verbreitert sonst die Seite)", async () => {
		// Bereich 24 bis 351 px (Handy mit 375 px), Fenster 327 px breit, Knopf 24 px breit
		for (const [wrapLeft, align, left] of [[24, "start", 0], [176, "start", -152], [327, "start", -303], [327, "end", -303], [24, "end", 0]] as const) {
			const measured: string[] = [];
			const width = vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (this: HTMLElement) {
				if (this.classList.contains("eda-pop")) measured.push(`${this.style.left}|${this.style.right}`);
				return 327;
			});
			const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
				const [l, w] = this.classList.contains("eda-pop-wrap") ? [wrapLeft, 24] : [24, 327];
				return { left: l, right: l + w, width: w } as DOMRect;
			});
			try {
				const el = await mount(h("div", { className: "eda" }, h(InfoButton, { label: "Mehr", align }, "Text")));
				await act(async () => el.querySelector("button")!.click());
				expect(new Set(measured), `${align} bei ${wrapLeft}`).toEqual(new Set(["auto|0px"]));
				const pop = el.querySelector<HTMLElement>(".eda-pop")!;
				expect([parseFloat(pop.style.left), pop.style.right], `${align} bei ${wrapLeft}`).toEqual([left, "auto"]);
			} finally {
				width.mockRestore();
				rect.mockRestore();
				await act(async () => root!.unmount());
				host!.remove();
				root = null;
			}
		}
	});
	it("Cards schneiden ein offenes Fenster nicht ab", () => {
		expect(UI_CSS).toContain(".eda-card--flush:has(.eda-pop),.eda-group--card:has(.eda-pop){overflow:visible}");
	});
});

describe("Text je Ton", () => {
	const row = { tone: "error", title: "E-Mail-Adresse ist ungültig", onClick() {} };
	it("bleibt ohne Angabe wie bisher", () => {
		expect(html(h(ActionList, { items: [row] }))).toContain("Blockiert den Betrieb: ");
	});
	it("ist einstellbar, auch über die Statusliste", () => {
		const list = html(h(ActionList, { items: [{ ...row, toneLabel: "Fehler" }] }));
		expect(list).toContain("Fehler: ");
		expect(list).not.toContain("Blockiert den Betrieb");
		const status = html(h(StatusList, { items: [{ tone: "error", toneLabel: "Fehler", title: "Adresse" }] }));
		expect(status).toContain("Fehler: ");
		expect(status).not.toContain("Blockiert den Betrieb");
	});
});

describe("Schmale Ansicht und Anzahl", () => {
	it("Zusammenfassung und Untertitel brechen um", () => {
		const narrow = UI_CSS.split("\n").filter((l) => l.startsWith("@container edamain"));
		expect(narrow.some((l) => /\.eda-group__summary\{[^}]*white-space:normal/.test(l))).toBe(true);
		expect(narrow.some((l) => /\.eda-row__sub\{[^}]*white-space:normal/.test(l))).toBe(true);
	});
	it("die Anzahl steht mit Abstand neben dem Titel", () => {
		expect(html(h(ListGroup, { variant: "card", title: "Positionen", count: 3 }, null))).toMatch(/eda-group__name">Positionen<span class="eda-group__count"/);
		expect(rule(".eda-group__name .eda-group__count")).toContain("margin-left:8px");
	});
	it("Symbole building und euro gibt es", () => {
		expect(isIconName("building")).toBe(true);
		expect(isIconName("euro")).toBe(true);
	});
});

describe("Schalter", () => {
	it("ist ein echtes Kontrollfeld mit Rolle, Namen und Zustand", async () => {
		const onChange = vi.fn();
		const el = await mount(h(Switch, { label: "Aktiv", checked: false, onChange }));
		const input = el.querySelector("input")!;
		expect([input.type, input.getAttribute("role"), input.getAttribute("aria-label"), input.checked]).toEqual(["checkbox", "switch", "Aktiv", false]);
		await act(async () => input.click());
		expect(onChange).toHaveBeenCalledWith(true);
	});
});

describe("Tab-Leiste", () => {
	const tabs = [{ id: "a", label: "Stammdaten" }, { id: "b", label: "Kontakt", badge: 2, badgeLabel: "2 Angaben fehlen" }, { id: "c", label: "Preise", badge: 0 }];
	function Demo() {
		const [active, setActive] = React.useState("a");
		return h("div", null, h(TabBar, { prefix: "t", label: "Abschnitte", tabs, active, onChange: setActive }), h("div", { role: "tabpanel", id: tabPanelId("t"), "aria-labelledby": tabId("t", active) }, active));
	}
	it("verbindet Tabs und Inhalt, nur der gewählte ist per Tab-Taste erreichbar", async () => {
		const el = await mount(h(Demo));
		const all = [...el.querySelectorAll<HTMLElement>("[role=tab]")];
		expect(all.map((t) => [t.getAttribute("aria-selected"), t.tabIndex])).toEqual([["true", 0], ["false", -1], ["false", -1]]);
		expect(el.querySelector(`#${all[0]!.getAttribute("aria-controls")}`)?.getAttribute("aria-labelledby")).toBe(all[0]!.id);
		expect(all[1]!.querySelector(".eda-sr")?.textContent).toBe(", 2 Angaben fehlen");
		expect(all[2]!.querySelector(".eda-badge")).toBeNull();
	});
	it("Pfeiltasten, Pos1 und Ende wechseln Tab und Fokus", async () => {
		const el = await mount(h(Demo));
		const press = (key: string) => act(async () => void document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })));
		el.querySelector<HTMLElement>("[role=tab]")!.focus();
		for (const [key, id] of [["ArrowRight", "b"], ["End", "c"], ["ArrowRight", "a"], ["ArrowLeft", "c"], ["Home", "a"]] as const) {
			await press(key);
			expect(document.activeElement?.id).toBe(tabId("t", id));
			expect(el.querySelector("[role=tabpanel]")?.textContent).toBe(id);
		}
	});
	it("rechnet Ränder, Scrollposition und Tasten", () => {
		expect(tabEdges(0, 300, 300)).toEqual({ start: false, end: false });
		expect(tabEdges(0, 300, 500)).toEqual({ start: false, end: true });
		expect(tabEdges(200, 300, 500)).toEqual({ start: true, end: false });
		expect(tabScrollLeft(0, 300, 280, 80)).toBe(76);
		expect(tabScrollLeft(200, 300, 100, 80)).toBe(84);
		expect(tabScrollLeft(0, 300, 100, 80)).toBe(0);
		expect(tabKeyTarget("a", 0, 4)).toBeNull();
	});
});

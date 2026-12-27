// @vitest-environment happy-dom
/** Kopfzeile: Pfeil mit Menü am Hauptbutton (`primary.menu`), gebraucht von Shop und Kursen für „Planen …“ */
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdminShell, PageHeader, type HeaderAction } from "../admin/ui";
import { UI_CSS } from "../admin/ui/styles";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const h = React.createElement as (type: any, props?: any, ...children: React.ReactNode[]) => React.ReactElement;

let root: Root;
let host: HTMLElement;
const publish = vi.fn();
const now = vi.fn();
const plan = vi.fn();
const MENU = [
	{ label: "Jetzt veröffentlichen", onSelect: now },
	{ label: "Planen …", onSelect: plan },
];

beforeEach(() => {
	vi.clearAllMocks();
	host = document.body.appendChild(document.createElement("div"));
	root = createRoot(host);
});
afterEach(async () => {
	await act(async () => root.unmount());
	host.remove();
});

const show = (primary: Partial<HeaderAction>) =>
	act(async () =>
		root.render(
			h(
				AdminShell,
				{ items: [{ id: "a", label: "A", icon: "dashboard" }], active: "a", onNavigate: () => {}, navLabel: "Bereiche" },
				h(PageHeader, { crumbs: [{ label: "Shop" }], title: "Produkt", primary: { label: "Veröffentlichen", onClick: publish, ...primary } }),
			),
		),
	);
const click = (el: Element) => act(async () => (el as HTMLElement).click());
const key = (el: EventTarget, k: string) => act(async () => void el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true })));
const frame = () => act(async () => new Promise<void>((r) => requestAnimationFrame(() => r())));
const right = () => host.querySelector(".eda-head__right")!;
const main = () => right().querySelector<HTMLButtonElement>(".eda-btnpair > .eda-btn")!;
const arrow = () => right().querySelector<HTMLButtonElement>(".eda-btnpair__more")!;
const items = () => [...right().querySelectorAll<HTMLButtonElement>("[role=menuitem]")];

describe("Hauptbutton mit Pfeil", () => {
	it("ohne menu oder mit leerem Menü bleibt der Button wie bisher", async () => {
		await show({});
		const before = right().innerHTML;
		expect(before).toBe('<button type="button" class="eda-btn eda-btn--primary">Veröffentlichen</button>');
		await show({ menu: [] });
		expect(right().innerHTML).toBe(before);
	});

	it("der Button führt sofort seine Aktion aus, der Pfeil öffnet nur das Menü", async () => {
		await show({ menu: MENU });
		await click(main());
		expect(publish).toHaveBeenCalledOnce();
		expect(items()).toHaveLength(0);
		await click(arrow());
		expect(publish).toHaveBeenCalledOnce();
		expect(items().map((b) => b.textContent)).toEqual(["Jetzt veröffentlichen", "Planen …"]);
		await click(items()[1]!);
		expect(plan).toHaveBeenCalledOnce();
		expect(now).not.toHaveBeenCalled();
		expect(items()).toHaveLength(0);
	});

	it("eigener Name für Screenreader, auf Wunsch ein anderer; „…“ am Ende fällt weg", async () => {
		await show({ menu: MENU });
		expect(arrow().getAttribute("aria-label")).toBe("Veröffentlichen: weitere Möglichkeiten");
		expect(arrow().getAttribute("aria-haspopup")).toBe("menu");
		expect(arrow().getAttribute("aria-expanded")).toBe("false");
		await click(arrow());
		expect(arrow().getAttribute("aria-expanded")).toBe("true");
		expect(right().querySelector("[role=menu]")!.id).toBe(arrow().getAttribute("aria-controls"));
		await show({ label: "Erstatten …", menu: MENU });
		expect(arrow().getAttribute("aria-label")).toBe("Erstatten: weitere Möglichkeiten");
		await show({ menu: MENU, menuLabel: "Veröffentlichen planen" });
		expect(arrow().getAttribute("aria-label")).toBe("Veröffentlichen planen");
	});

	it("Tastatur: Fokus auf dem ersten Eintrag, Pfeiltasten wandern, Escape und Auswahl geben den Fokus zurück", async () => {
		await show({ menu: MENU });
		arrow().focus();
		await click(arrow());
		expect(document.activeElement).toBe(items()[0]);
		await key(document.activeElement!, "ArrowDown");
		expect(document.activeElement).toBe(items()[1]);
		await key(document.activeElement!, "ArrowDown");
		expect(document.activeElement).toBe(items()[0]);
		await key(document.activeElement!, "Escape");
		await frame();
		expect(items()).toHaveLength(0);
		expect(document.activeElement).toBe(arrow());
	});

	it("beim Auslösen liegt der Fokus schon wieder auf dem Pfeil, ein Fenster merkt ihn sich als Auslöser", async () => {
		let beim: Element | null = null;
		await show({ menu: [{ label: "Planen …", onSelect: () => (beim = document.activeElement) }] });
		await click(arrow());
		await click(items()[0]!);
		expect(beim).toBe(arrow());
	});

	it.each<[string, Partial<HeaderAction>]>([
		["gesperrt", { disabled: true, title: "Erst die Pflichtfelder ausfüllen" }],
		["beschäftigt", { busy: true, busyText: "Veröffentlicht …" }],
	])("%s: Button und Pfeil sind gesperrt", async (_name, state) => {
		await show({ menu: MENU, ...state });
		expect(main().disabled).toBe(true);
		expect(arrow().disabled).toBe(true);
		expect(arrow().getAttribute("aria-label")).toBe("Veröffentlichen: weitere Möglichkeiten");
		expect(arrow().title).toBe(state.title ?? "Veröffentlichen: weitere Möglichkeiten");
	});

	it("wird der Button bei offenem Menü gesperrt, schließt es sich und geht danach nicht von selbst wieder auf", async () => {
		await show({ menu: MENU });
		await click(arrow());
		await show({ menu: MENU, busy: true });
		expect(items()).toHaveLength(0);
		expect(arrow().getAttribute("aria-expanded")).toBe("false");
		await show({ menu: MENU });
		expect(items()).toHaveLength(0);
	});

	it("Gefahr färbt beide; das Paar bricht nicht um", async () => {
		await show({ tone: "danger", menu: MENU });
		expect(main().classList.contains("eda-btn--danger")).toBe(true);
		expect(arrow().classList.contains("eda-btn--danger")).toBe(true);
		expect(UI_CSS).toMatch(/\.eda-btnpair\{display:inline-flex;(?![^}]*wrap)/);
	});
});

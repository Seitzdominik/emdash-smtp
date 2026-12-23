// @vitest-environment happy-dom
/**
 * Admin-Vorlage 0.5.10: Chrome scrollt mehrzeilige Felder beim Fokus nicht unter der festen Kopfzeile hervor, der
 * Rahmen holt das nach. Nicht beim Mausklick und nicht bei der Rückkehr ins Fenster.
 */
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdminShell } from "../admin/ui";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const h = React.createElement as (type: any, props?: any, ...children: React.ReactNode[]) => React.ReactElement;
let root: Root;
let host: HTMLElement;
let scrolled: string[];
const el = (id: string) => host.querySelector<HTMLElement>(`#${id}`)!;

beforeEach(async () => {
	vi.useFakeTimers();
	scrolled = [];
	host = document.createElement("div");
	document.body.appendChild(host);
	root = createRoot(host);
	await act(async () => root.render(h(AdminShell, { items: [{ id: "a", label: "A", icon: "dashboard" }], active: "a", onNavigate() {}, navLabel: "Bereiche" }, h("textarea", { id: "lang" }), h("input", { id: "kurz" }))));
	for (const id of ["lang", "kurz"]) el(id).scrollIntoView = (o) => void scrolled.push(`${id}:${(o as ScrollIntoViewOptions).block}`);
});
afterEach(async () => {
	await act(async () => root.unmount());
	host.remove();
	vi.useRealTimers();
});

describe("Mehrzeilige Felder unter der Kopfzeile", () => {
	it("kommen beim Fokus ins Bild, einzeilige Felder überlässt der Rahmen dem Browser", () => {
		el("kurz").focus();
		el("lang").focus();
		expect(scrolled).toEqual(["lang:nearest"]);
	});
	it("bleiben beim Mausklick stehen, danach gilt wieder die Tastatur", () => {
		el("lang").dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
		el("lang").focus();
		expect(scrolled).toEqual([]);
		vi.runAllTimers();
		el("kurz").focus();
		el("lang").focus();
		expect(scrolled).toEqual(["lang:nearest"]);
	});
	it("bleiben bei der Rückkehr ins Fenster stehen", () => {
		el("lang").focus();
		scrolled = [];
		window.dispatchEvent(new Event("blur"));
		el("lang").dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
		expect(scrolled).toEqual([]);
		el("lang").dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
		expect(scrolled).toEqual(["lang:nearest"]);
	});
});

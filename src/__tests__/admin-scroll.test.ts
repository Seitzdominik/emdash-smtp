// @vitest-environment happy-dom
/**
 * Scrollposition und Fokus: Im EmDash-Admin scrollt ein Element um die Plugin-Seite, nicht das Fenster. Ein neuer
 * Bereich beginnt oben; ein fokussiertes Feld hält unter der festen Kopfzeile; Speichern mit Fehlern führt zum Feld.
 */
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const calls: string[] = [];
const ANSWERS: Record<string, unknown> = {
	"mails/dashboard": { ok: true, isAdmin: true, setup: { ready: true, source: "secrets", problem: null, encryptionReady: true, key: null, passwordOldKey: false }, queue: { geplant: 0, fehlgeschlagen: 0, pruefen: 0, widersprochen: 0 }, vorschlaege: [], stats: null, werbung: null, lastTest: null },
	"mails/list": { ok: true, isAdmin: true, anrede: "du", rejected: [], mails: [] },
	"admin/state": {
		ok: true, revision: 1, encryptionReady: true, presets: [], microsoftNote: "", testLimitPerHour: 10, log: [], werbung: null,
		admin: { host: "smtp.example.com", port: 465, user: "info@example.com", from: "", fromName: "", replyTo: "", password: "set", passwordSetAt: null, updatedAt: "2026-12-01T10:00:00Z", updatedBy: null },
		secrets: { present: {}, complete: false }, active: { source: "admin", problem: null, ready: true },
	},
	"admin/save": { ok: false, error: "INVALID", issues: [{ field: "from", message: "Absender passt nicht." }] },
};
vi.mock("../admin/api", async (orig) => {
	const answer = async (route: string) => (calls.push(route), ANSWERS[route] ?? { ok: false, error: "TEST", message: "nicht nachgebaut" });
	return { ...(await orig<object>()), post: answer, get: answer };
});
// Die Oberfläche verschlüsselt nichts; das Paket braucht sonst die Workers-Laufzeit
vi.mock("emdash-secrets", () => ({}));
vi.mock("emdash/plugin-utils", () => ({ apiFetch: async () => ({}), parseApiResponse: async () => ({ selectedProviderId: "smtp-mailer" }) }));

import { MailApp } from "../admin/app";
import { UI_CSS } from "../admin/ui";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let scroller: HTMLElement;

/** Aufbau wie in EmDash: <main> scrollt, die Plugin-Seite liegt darin */
async function open(hash: string) {
	calls.length = 0;
	window.history.replaceState(null, "", `/_emdash/admin/plugins/smtp-mailer/#${hash}`);
	scroller = document.body.appendChild(document.createElement("main"));
	root = createRoot(scroller.appendChild(document.createElement("div")));
	await act(async () => root.render(React.createElement(MailApp, { start: "dashboard" })));
}
afterEach(async () => {
	await act(async () => root?.unmount());
	vi.unstubAllGlobals();
	document.body.innerHTML = "";
	window.history.replaceState(null, "", "/");
});

const input = (label: string) => {
	const l = [...document.querySelectorAll("label")].find((x) => x.textContent === label);
	return document.getElementById(l!.htmlFor) as HTMLInputElement;
};
const type = (el: HTMLInputElement, value: string) =>
	act(async () => {
		Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, value);
		el.dispatchEvent(new Event("input", { bubbles: true }));
	});
const submit = () => act(async () => void document.getElementById("sm-versand-form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));

describe("Bereichswechsel", () => {
	it("setzt den Scrollbereich von EmDash nach oben", async () => {
		await open("bereich=versand");
		scroller.scrollTop = 300;
		await act(async () => [...document.querySelectorAll<HTMLElement>(".eda-nav button")].find((b) => b.textContent === "Vorlagen")!.click());
		expect(window.location.hash).toBe("#bereich=mails");
		expect(scroller.scrollTop).toBe(0);
	});
});

describe("Fokus unter der festen Kopfzeile", () => {
	it("Abstand folgt der gemessenen Höhe der Kopfzeile, auch wenn sie umbricht", async () => {
		let measure = () => {};
		const off = vi.fn();
		vi.stubGlobal("ResizeObserver", class {
			constructor(cb: () => void) { measure = cb; }
			observe() {}
			disconnect = off;
		});
		await open("bereich=mails");
		const head = document.querySelector<HTMLElement>(".eda-head")!;
		Object.defineProperty(head, "offsetHeight", { value: 185 });
		measure();
		expect(document.querySelector<HTMLElement>(".eda-shell")!.style.getPropertyValue("--eda-head-h")).toBe("185px");
		expect(UI_CSS).toMatch(/\.eda-group,\.eda-main :is\([^)]*input[^)]*\)\{scroll-margin-top:calc\(var\(--eda-head-h,84px\) \+ 12px\)\}/);
		// Eingabefelder nach der allgemeinen Regel (gleiches Gewicht): Platz für den Feldnamen darüber
		const fields = UI_CSS.indexOf(".eda-main :is(input,select,textarea,[contenteditable]){scroll-margin-top:calc(var(--eda-head-h,84px) + 48px)}");
		// Umgebrochene Bereichsnavigation scrollt mit und braucht denselben Abstand; die klebende (breit) nicht
		expect(UI_CSS).toMatch(/@container eda \(max-width:820px\)\{.*\.eda-nav button\{width:auto!important;scroll-margin-top:calc\(var\(--eda-head-h,84px\) \+ 12px\)\}/);
		expect(fields).toBeGreaterThan(UI_CSS.indexOf(".eda-group,.eda-main :is("));
	});
});

describe("Versand: Speichern mit Fehlern", () => {
	it("eigene Prüfung: Fokus auf dem ersten fehlerhaften Feld, Fehler gehört zum Feld, nichts wird gesendet", async () => {
		await open("bereich=versand");
		await type(input("Benutzer"), "");
		await submit();
		const el = input("Benutzer");
		expect(document.activeElement).toBe(el);
		expect(el.getAttribute("aria-invalid")).toBe("true");
		expect(document.getElementById(el.getAttribute("aria-describedby")!)!.className).toBe("sm-err");
		expect(calls).not.toContain("admin/save");
	});

	it("Ablehnung durch den Server: Fokus auf dem gemeldeten Feld", async () => {
		await open("bereich=versand");
		await type(input("Benutzer"), "neu@example.com");
		await submit();
		expect(calls).toContain("admin/save");
		expect(document.activeElement).toBe(document.querySelector('#sm-versand-form [aria-invalid="true"]'));
		expect(document.activeElement).not.toBe(document.body);
	});
});

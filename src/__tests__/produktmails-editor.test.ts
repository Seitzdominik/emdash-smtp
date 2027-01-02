// @vitest-environment happy-dom
/** „Eigene Mails“ am Produkt (0.8.1): kleinste Verzögerung je Auslöser, Kästchen mit langem Text, Rahmen der Felder */
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { editorRoute, productInfo } from "../mails";
import { productMailStates } from "../queue/routes";
import { validateProductEmails } from "../server";
import { newProductMail, type ProductEmails, type ProductMail } from "../templates/product";
import { getTrigger, registerManifests, registerTriggers } from "../templates/registry";
import type { MailTrigger } from "../templates/types";
import { ORDER } from "./fixtures";
import { fakeCtx } from "./helpers";

const fake = fakeCtx({ role: 50 });
vi.mock("emdash-secrets", () => ({ readEnv: async () => undefined }));
// Antworten kommen aus den echten Routen, nur ohne HTTP
vi.mock("emdash/plugin-utils", () => ({
	apiFetch: async (url: string, init: { body: string }) => run(url.split("/smtp-mailer/")[1]!, JSON.parse(init.body)),
	parseApiResponse: async (r: unknown) => r,
}));

import { ProductEmailsField } from "../admin/editor/product-field";

async function run(route: string, input: Record<string, unknown>): Promise<unknown> {
	const ctx = { ...fake.ctx, input } as never;
	if (route === "mails/product-info") return editorRoute(productInfo)(ctx);
	if (route === "mails/productmail-states") return productMailStates(ctx, input);
	return { ok: false, error: "TEST" };
}

const KAUF: MailTrigger = { id: "commerce.purchase", plugin: "commerce", titel: "Nach dem Kauf", variablen: [] };
const INAKTIV: MailTrigger = { id: "kurse.inactive", plugin: "kurse", titel: "Länger nicht im Kurs", minTage: 1, variablen: [] };
const WOCHE: MailTrigger = { id: "kurse.week", plugin: "kurse", titel: "Nach einer Woche", minTage: 7, variablen: [] };
const mail = (t: MailTrigger, tage: number): ProductMail => ({ ...newProductMail(t, "pm_abc12345"), titel: "Erinnerung", tage });

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let value: ProductEmails | null;

function Host({ start }: { start: ProductEmails | null }) {
	const [v, setV] = React.useState<unknown>(start);
	value = v as ProductEmails | null;
	return React.createElement(ProductEmailsField, { value: v, onChange: setV });
}
const wait = (ms: number) => act(async () => new Promise<void>((r) => setTimeout(r, ms)));
async function show(mails: ProductMail[]) {
	root = createRoot(document.body.appendChild(document.createElement("div")));
	await act(async () => root.render(React.createElement(Host, { start: { v: 1, template: ORDER.id, zusatz: { du: [{ type: "text", content: [{ text: "x" }] }] }, mails } })));
	// „Eigene Mails“ erscheint nach zwei Anfragen, die zweite startet mit 400 ms Abstand
	for (let i = 0; i < 40 && !document.querySelector(".sm-pm"); i++) await wait(50);
}
const button = (text: string) => [...document.querySelectorAll("button")].find((b) => b.textContent!.trim() === text)!;
const row = () => document.querySelector<HTMLButtonElement>(".sm-pm-toggle")!;
const days = () => document.querySelector<HTMLInputElement>(".sm-pm-edit input[type=number]")!;
const trigger = () => document.querySelector<HTMLSelectElement>(".sm-pm-edit select")!;
const click = (el: HTMLElement) => act(async () => el.click());
const enter = (el: HTMLInputElement | HTMLSelectElement, v: string) =>
	act(async () => {
		Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!.call(el, v);
		el.dispatchEvent(new Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
	});
const leave = (el: HTMLElement) => act(async () => void el.dispatchEvent(new FocusEvent("focusout", { bubbles: true })));

beforeEach(() => {
	registerManifests([ORDER]);
	registerTriggers([INAKTIV, KAUF, WOCHE]);
});
afterEach(async () => {
	if (root) await act(async () => root.unmount());
	document.body.innerHTML = "";
	registerTriggers([]);
});

describe("Auslöser mit minTage", () => {
	it("anmelden: ganze Tage von 0 bis 365, ohne Angabe wie bisher", () => {
		expect(registerTriggers([KAUF, INAKTIV])).toEqual([]);
		expect(getTrigger("kurse.inactive")!.minTage).toBe(1);
		for (const minTage of [-1, 1.5, 366, "1", null]) expect(registerTriggers([{ ...INAKTIV, minTage }])[0]!.issues[0]!.at, String(minTage)).toBe("minTage");
	});

	it("eine neue Mail beginnt mit dem Mindestwert", () => {
		expect(newProductMail(INAKTIV, "pm_abc12345").tage).toBe(1);
		expect(newProductMail(KAUF, "pm_abc12345").tage).toBe(0);
	});

	it("Mails von früher mit 0 Tagen bleiben gültig, damit sich das Produkt weiter speichern lässt", () => {
		expect(validateProductEmails({ v: 1, mails: [mail(INAKTIV, 0)] }, null)).toEqual([]);
	});
});

describe("Editor", () => {
	it("die Zeile unter der Überschrift nennt beides, den Namen der Vorlage aus dem Manifest", async () => {
		registerManifests([{ ...ORDER, titel: "Auftragsbestätigung" }]);
		await show([]);
		expect(document.querySelector(".sm-between .sm-sub")!.textContent).toBe("Eigene Texte in der Auftragsbestätigung und eigene Mails nach dem Kauf.");
	});

	it("„Neue Mail“ beginnt mit 1 Tag und zeigt nie „sofort“", async () => {
		await show([]);
		await click(button("Neue Mail"));
		expect(value!.mails![0]).toMatchObject({ ausloeser: "kurse.inactive", tage: 1 });
		expect(row().textContent).toContain("nach 1 Tag");
		expect(days().value).toBe("1");
		expect(days().min).toBe("1");
		expect(document.querySelector(".sm-pm-edit")!.textContent).toContain("Verzögerung in Tagen (mindestens 1)");
		expect(document.querySelector(".sm-pm")!.textContent).not.toContain("sofort");
	});

	it("ohne Mindestwert bleibt alles wie bisher", async () => {
		await show([mail(KAUF, 0)]);
		expect(row().textContent).toContain("sofort");
		await click(row());
		expect(days().value).toBe("0");
		expect(document.querySelector(".sm-pm-edit")!.textContent).toContain("Verzögerung in Tagen (0 = sofort)");
	});

	it("Mail von früher mit 0 Tagen: Zeile und Feld zeigen den Mindestwert", async () => {
		await show([mail(INAKTIV, 0)]);
		expect(row().textContent).toContain("nach 1 Tag");
		await click(row());
		expect(days().value).toBe("1");
	});

	it("Wechsel des Auslösers hebt an, senkt aber nie", async () => {
		await show([mail(KAUF, 0)]);
		await click(row());
		await enter(trigger(), "kurse.week");
		expect(value!.mails![0]).toMatchObject({ ausloeser: "kurse.week", tage: 7 });
		await enter(trigger(), "kurse.inactive");
		expect(value!.mails![0]!.tage).toBe(7);
	});

	it("das Feld nimmt nichts Kleineres an und stört nicht beim Tippen", async () => {
		await show([mail(INAKTIV, 3)]);
		await click(row());
		await enter(days(), "");
		expect(days().value).toBe("");
		expect(value!.mails![0]!.tage).toBe(1);
		await enter(days(), "14");
		expect(days().value).toBe("14");
		expect(value!.mails![0]!.tage).toBe(14);
		await enter(days(), "0");
		expect(value!.mails![0]!.tage).toBe(1);
		await leave(days());
		expect(days().value).toBe("1");
		await enter(days(), "999");
		await leave(days());
		expect(days().value).toBe("365");
	});

	it("alle Felder haben den Rahmen, und der Text steht neben dem Kästchen", async () => {
		await show([mail(KAUF, 0)]);
		await click(row());
		const fields = [...document.querySelectorAll(".sm select,.sm input:not([type=checkbox])")];
		expect(fields.length).toBeGreaterThanOrEqual(6);
		expect(fields.filter((f) => !f.classList.contains("sm-input"))).toEqual([]);
		const boxes = [...document.querySelectorAll(".sm input[type=checkbox]")];
		expect(boxes).toHaveLength(2);
		for (const b of boxes) expect(b.parentElement!.className).toBe("sm-check");
		const css = document.querySelector("style")!.textContent!;
		expect(/\.sm-check\{[^}]*\}/.exec(css)![0]).not.toContain("wrap");
	});
});

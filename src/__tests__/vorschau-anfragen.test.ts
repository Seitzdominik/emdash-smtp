// @vitest-environment happy-dom
/** Verzögerte Vorschauen (0.8.2): eine Anfrage je Stand, keine weitere ohne Änderung. Mit echten Antworten der Routen. */
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { editorRoute, mailGet, mailPreview, productInfo, productPreview } from "../mails";
import { productMailStates } from "../queue/routes";
import { newProductMail, type ProductEmails } from "../templates/product";
import { registerManifests, registerTriggers } from "../templates/registry";
import type { MailTrigger } from "../templates/types";
import { ORDER } from "./fixtures";
import { fakeCtx } from "./helpers";

const fake = fakeCtx({ role: 50 });
const calls: { route: string; body: Record<string, any>; ok: boolean }[] = [];
const ROUTES: Record<string, (ctx: never) => Promise<unknown>> = {
	"mails/get": editorRoute((c, i) => mailGet(c, i.id, i.anrede)) as never,
	"mails/preview": editorRoute((c, i) => mailPreview(c, i)) as never,
	"mails/product-info": editorRoute(productInfo) as never,
	"mails/product-preview": editorRoute(productPreview) as never,
	"mails/productmail-states": ((c: { input: Record<string, unknown> }) => productMailStates(c as never, c.input)) as never,
};
async function run(route: string, body: Record<string, any>): Promise<unknown> {
	const answer = (await ROUTES[route]!({ ...fake.ctx, input: body } as never)) as { ok: boolean };
	calls.push({ route, body, ok: answer.ok });
	return answer;
}
vi.mock("emdash-secrets", () => ({ readEnv: async () => undefined }));
vi.mock("emdash/plugin-utils", () => ({
	apiFetch: async (url: string, init: { body: string }) => run(url.split("/smtp-mailer/")[1]!, JSON.parse(init.body)),
	parseApiResponse: async (r: unknown) => r,
}));

import { Editor } from "../admin/editor/page";
import { ProductEmailsField } from "../admin/editor/product-field";

const DASHBOARD = { ok: true, isAdmin: true, setup: { ready: true, source: "secrets", problem: null, encryptionReady: true, key: null, passwordOldKey: false }, queue: { geplant: 0, fehlgeschlagen: 0, pruefen: 0, widersprochen: 0 }, vorschlaege: [], stats: null, werbung: null, lastTest: null, settings: { anrede: "du" } };
const KAUF: MailTrigger = { id: "commerce.purchase", plugin: "commerce", titel: "Nach dem Kauf", variablen: [] };
const ALT = "2026-12-01T10:00:00.000Z";
const text = (t: string) => ({ type: "text" as const, content: [{ text: t }] });
const WERT: ProductEmails = { v: 1, template: ORDER.id, zusatz: { du: [text("Hallo")] }, mails: [{ ...newProductMail(KAUF, "pm_abc12345"), titel: "Tipps" }], updatedAt: ALT };

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let value: ProductEmails | null;
let setValue: (v: ProductEmails) => void;
function Host({ start }: { start: ProductEmails }) {
	const [v, setV] = React.useState<ProductEmails | null>(start);
	value = v;
	setValue = setV;
	return React.createElement(ProductEmailsField, { value: v, onChange: setV as never });
}
/** In kleinen Schritten, damit React dazwischen zeichnet wie im Browser. setImmediate bleibt echt: So werden die Antworten fertig. */
const pass = async (seconds: number) => {
	for (let i = 0; i < seconds * 10; i++)
		await act(async () => {
			await vi.advanceTimersByTimeAsync(100);
			for (let j = 0; j < 5; j++) await new Promise((done) => setImmediate(done));
		});
};
const show = async (el: React.ReactElement) => {
	root = createRoot(document.body.appendChild(document.createElement("div")));
	await act(async () => root.render(el));
};
const count = (route: string) => calls.filter((c) => c.route === route).length;
const button = (label: string) => [...document.querySelectorAll("button")].find((b) => b.textContent!.trim() === label)!;

beforeEach(async () => {
	registerManifests([ORDER]);
	registerTriggers([KAUF]);
	// Die Routen laden beim ersten Aufruf Module nach. Das soll nicht in die gezählte Zeit fallen.
	await run("mails/product-info", { template: ORDER.id });
	await run("mails/product-preview", { template: ORDER.id, anrede: "du", emails: WERT, mitWeiteren: false });
	await run("mails/get", { id: ORDER.id, anrede: "du" });
	calls.length = 0;
	vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
});
afterEach(async () => {
	await act(async () => root.unmount());
	document.body.innerHTML = "";
	registerTriggers([]);
	vi.useRealTimers();
});

it("Produktfeld: eine Anfrage beim Öffnen, genau eine weitere nach einer Änderung", async () => {
	await show(React.createElement(Host, { start: WERT }));
	await pass(10);
	expect(calls.filter((c) => c.route === "mails/product-preview").map((c) => c.ok)).toEqual([true]);
	expect(count("mails/productmail-states")).toBe(1);

	// Gleicher Inhalt als neues Objekt, zum Beispiel nach dem Speichern: keine Anfrage
	await act(async () => setValue(structuredClone(WERT)));
	await pass(5);
	expect(count("mails/product-preview")).toBe(1);

	await act(async () => setValue({ ...WERT, zusatz: { du: [text("Hallo Welt")] } }));
	await pass(10);
	expect(count("mails/product-preview")).toBe(2);
	expect(calls.at(-1)!.body.emails.zusatz.du).toEqual([text("Hallo Welt")]);
	expect(count("mails/productmail-states")).toBe(1);
});

it("Produktfeld: auch mit Fehler im Inhalt nur eine Anfrage", async () => {
	await show(React.createElement(Host, { start: { ...WERT, zusatz: { du: [text("{gibt.es.nicht}")] } } }));
	await pass(10);
	expect(calls.filter((c) => c.route === "mails/product-preview").map((c) => c.ok)).toEqual([false]);
});

it("Produktfeld: das Datum ändert sich nur bei einer Änderung im Feld", async () => {
	vi.setSystemTime(new Date("2027-01-02T12:00:00.000Z"));
	await show(React.createElement(Host, { start: WERT }));
	await pass(3);
	expect(value!.updatedAt).toBe(ALT);
	await act(async () => document.querySelector<HTMLInputElement>(".sm-check input")!.click());
	expect(value!.eigene?.aktiv).toBe(true);
	expect(value!.updatedAt).toBe("2027-01-02T12:00:03.000Z");
	await pass(10);
	expect(count("mails/product-preview")).toBe(2);
	await act(async () => button("Mit weiteren Produkten").click());
	await pass(10);
	expect(count("mails/product-preview")).toBe(3);
});

it("Vorlagen-Editor: eine Anfrage beim Öffnen, keine weitere ohne Änderung", async () => {
	await show(React.createElement(Editor, { id: ORDER.id, anrede: "du", go: () => {}, dash: DASHBOARD, isAdmin: true } as never));
	await pass(10);
	expect(count("mails/preview")).toBe(1);
});

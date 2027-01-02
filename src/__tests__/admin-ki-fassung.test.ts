// @vitest-environment happy-dom
/** Admin zeigt, welche Fassung eine KI gespeichert hat (0.6.1): Liste, Editor und Versionen, mit echten Antworten der Routen. */
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { ORDER } from "./fixtures";
import { fakeCtx } from "./helpers";

const fake = fakeCtx({ role: 50 });
const token = fakeCtx({ token: true }).ctx.request;
const DASHBOARD = { ok: true, isAdmin: true, setup: { ready: true, source: "secrets", problem: null, encryptionReady: true, key: null, passwordOldKey: false }, queue: { geplant: 0, fehlgeschlagen: 0, pruefen: 0, widersprochen: 0 }, vorschlaege: [], stats: null, werbung: null, lastTest: null, settings: { anrede: "du" } };
vi.mock("emdash-secrets", () => ({ readEnv: async () => undefined }));
vi.mock("emdash/plugin-utils", () => ({ apiFetch: async () => ({}), parseApiResponse: async () => ({}) }));
vi.mock("../admin/api", async (orig) => {
	const answer = async (route: string, body: unknown = null) => (route === "mails/dashboard" ? DASHBOARD : run(route, body));
	return { ...(await orig<object>()), post: answer, get: answer };
});

import { MailApp } from "../admin/app";
import { editorRoute, mailGet, mailPreview, mailSave, mailsList } from "../mails";
import { registerManifests } from "../templates/registry";

const ROUTES: Record<string, (ctx: never) => Promise<unknown>> = {
	"mails/list": editorRoute((c) => mailsList(c)) as never,
	"mails/get": editorRoute((c, i) => mailGet(c, i.id, i.anrede)) as never,
	"mails/save": editorRoute((c, i) => mailSave(c, i)) as never,
	"mails/preview": editorRoute((c, i) => mailPreview(c, i)) as never,
};
async function run(route: string, input: unknown, ki = false): Promise<{ revision: string | null }> {
	const ctx = { ...fake.ctx, input, ...(ki ? { request: token } : {}) };
	return (await ROUTES[route]!(ctx as never)) as never;
}

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
async function open(hash: string) {
	window.history.replaceState(null, "", `/_emdash/admin/plugins/smtp-mailer/#${hash}`);
	root = createRoot(document.body.appendChild(document.createElement("div")));
	await act(async () => root.render(React.createElement(MailApp, { start: "dashboard" })));
	await act(async () => {});
}
const close = async () => {
	await act(async () => root.unmount());
	document.body.innerHTML = "";
};
afterEach(close);
const chips = () => [...document.querySelectorAll(".eda-chip")].map((c) => c.textContent);

it("„von KI“ in Liste, Editor und Versionen, nach dem Speichern durch einen Menschen nur noch bei der alten Version", async () => {
	registerManifests([ORDER]);
	const save = async (betreff: string, ki: boolean) => {
		const { revision } = await run("mails/get", { id: ORDER.id, anrede: "du" });
		expect(await run("mails/save", { id: ORDER.id, anrede: "du", content: { ...ORDER.standard.du, betreff }, revision }, ki)).toMatchObject({ ok: true });
	};
	await save("KI", true);
	await open("bereich=mails");
	expect(chips()).toContain("von KI (Du)");
	await close();
	await open(`mail=${ORDER.id}&anrede=du`);
	expect(chips()).toContain("von KI");
	expect(document.querySelector(".sm-version")!.textContent).toContain("KI über das Konto admin@example.com");
	await close();

	await save("Mensch", false);
	await open(`mail=${ORDER.id}&anrede=du`);
	expect(chips()).not.toContain("von KI");
	expect([...document.querySelectorAll(".sm-version")].map((v) => v.textContent!.includes("KI über das Konto"))).toEqual([false, true]);
});

// @vitest-environment happy-dom
/** Karte „Vorschlag der KI“ im Admin (0.7.0), mit echten Antworten der Routen. */
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Block, MailContent } from "../templates/types";
import { ORDER } from "./fixtures";
import { fakeCtx } from "./helpers";

let fake = fakeCtx({ role: 50 });
let dashKaputt = false;
const token = fakeCtx({ token: true }).ctx.request;
const DASHBOARD = { ok: true, isAdmin: true, setup: { ready: true, source: "secrets", problem: null, encryptionReady: true, key: null, passwordOldKey: false }, queue: { geplant: 0, fehlgeschlagen: 0, pruefen: 0, widersprochen: 0 }, vorschlaege: [], stats: null, werbung: null, lastTest: null, settings: { anrede: "du" } };
vi.mock("emdash-secrets", () => ({ readEnv: async () => undefined }));
vi.mock("emdash/plugin-utils", () => ({ apiFetch: async () => ({}), parseApiResponse: async () => ({}) }));
vi.mock("../admin/api", async (orig) => {
	const answer = async (route: string, body: unknown = null) => (route === "mails/dashboard" ? dashKaputt ? { ok: false, error: "TEST", message: "nicht lesbar" } : { ...DASHBOARD, vorschlaege: await wartendeVorschlaege({ ...fake.ctx } as never) } : run(route, body));
	return { ...(await orig<object>()), post: answer, get: answer };
});

import { MailApp } from "../admin/app";
import { proposalRow, proposalTime } from "../admin/editor/proposal";
import { mailFilters, openForm } from "../admin/sections/mails";
import { editorRoute, mailGet, mailPreview, mailSave, mailsList, proposalAccept, proposalDiscard, proposalPreview, wartendeVorschlaege } from "../mails";
import { registerManifests } from "../templates/registry";

const ROUTES: Record<string, (ctx: never) => Promise<unknown>> = {
	"mails/list": editorRoute((c) => mailsList(c)) as never,
	"mails/get": editorRoute((c, i) => mailGet(c, i.id, i.anrede)) as never,
	"mails/save": editorRoute((c, i) => mailSave(c, i)) as never,
	"mails/preview": editorRoute((c, i) => mailPreview(c, i)) as never,
	"mails/proposal-accept": editorRoute(proposalAccept) as never,
	"mails/proposal-discard": editorRoute(proposalDiscard) as never,
	"mails/proposal-preview": editorRoute(proposalPreview) as never,
};
async function run(route: string, input: unknown, ki = false): Promise<Record<string, any>> {
	return (await ROUTES[route]!({ ...fake.ctx, input, ...(ki ? { request: token } : {}) } as never)) as never;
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
beforeEach(() => {
	fake = fakeCtx({ role: 50 });
	dashKaputt = false;
	registerManifests([ORDER]);
});
afterEach(close);

const EDITOR = `mail=${ORDER.id}&anrede=du`;
const base = ORDER.standard.du;
const mit = (...bloecke: unknown[]): MailContent => ({ ...base, bloecke: [...base.bloecke, ...(bloecke as Block[])] });
const FREMD = mit({ type: "button", label: "Termin buchen", url: "https://kalender.example.org/erst" }, { type: "image", src: "https://bilder.example.net/a.png", alt: "Banner" }, { type: "text", content: [{ text: "DE89 3704 0044 0532 0130 00" }] });
async function save(content: MailContent, ki: boolean, anrede = "du") {
	const { revision } = await run("mails/get", { id: ORDER.id, anrede });
	expect(await run("mails/save", { id: ORDER.id, anrede, content, revision }, ki)).toMatchObject({ ok: true });
}
const karte = () => document.querySelector(".sm-vorschlag");
const klick = async (name: string, in_: ParentNode = karte()!) => {
	const b = [...in_.querySelectorAll("button")].find((x) => x.textContent === name)!;
	await act(async () => b.click());
	await act(async () => {});
};
const chips = () => [...document.querySelectorAll(".eda-chip")].map((c) => c.textContent);

it("Marke in der Liste, Karte mit ganzer Adresse, Übernehmen macht daraus eine Version", async () => {
	await save(FREMD, true);
	await open("bereich=mails");
	expect(chips()).toContain("KI-Vorschlag (Du)");
	await close();
	await open(EDITOR);
	expect([...karte()!.querySelectorAll("li")].map((l) => l.textContent)).toEqual([
		"Link zu kalender.example.orgButton „Termin buchen“ · https://kalender.example.org/erst",
		"Bild von bilder.example.nethttps://bilder.example.net/a.png",
		"KontodatenDE89 3704 0044 0532 0130 00 · Firmendaten nicht lesbar",
	]);
	expect(karte()!.textContent).toMatch(/Vorschlag der KIHeute, \d\d:\d\d Uhr\. Bis du übernimmst, geht die bisherige Mail raus\.Neu in dieser Mail/);
	expect([...karte()!.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Vorschau", "Verwerfen", "Übernehmen"]);
	await klick("Übernehmen");
	expect(karte()).toBeNull();
	expect(document.querySelector(".sm-notice--ok")!.textContent).toContain("Übernommen");
	expect(chips()).toContain("von KI");
	expect(document.querySelector(".sm-version")!.textContent).toContain("KI über das Konto admin@example.com · übernommen von admin@example.com");
});

it("Vorschau im Dialog ohne fremdes Bild; Verwerfen lässt die Mail, wie sie ist", async () => {
	await save(FREMD, true);
	await open(EDITOR);
	await klick("Vorschau");
	const frame = document.querySelector<HTMLIFrameElement>("dialog.sm-vorschau iframe")!;
	expect(frame.getAttribute("sandbox")).toBe("");
	expect(frame.getAttribute("srcdoc")).not.toMatch(/<img[^>]+bilder\.example/);
	await klick("Textfassung", document.querySelector("dialog.sm-vorschau")!);
	expect(document.querySelector("dialog.sm-vorschau pre")!.textContent).toContain("https://kalender.example.org/erst");
	await klick("Schließen", document.querySelector("dialog.sm-vorschau")!);
	expect(document.querySelector("dialog.sm-vorschau")).toBeNull();
	await klick("Verwerfen");
	expect(karte()).toBeNull();
	expect(chips()).toContain("Standardtext");
});

it("nach der Vorschau steht der Fokus wieder auf dem Button, auch nach einem Fehler", async () => {
	await save(FREMD, true);
	await open(EDITOR);
	const button = [...karte()!.querySelectorAll("button")].find((b) => b.textContent === "Vorschau")!;
	const vorschau = async () => {
		button.focus();
		await act(async () => {
			button.click();
			// Browser nehmen einem gesperrten Button den Fokus, happy-dom nicht
			button.blur();
		});
		await act(async () => {});
	};
	const dialog = () => document.querySelector("dialog.sm-vorschau");
	await vorschau();
	await klick("Schließen", dialog()!);
	expect([dialog(), document.activeElement]).toEqual([null, button]);
	await vorschau();
	await act(async () => dialog()!.dispatchEvent(new Event("cancel", { cancelable: true })));
	expect([dialog(), document.activeElement]).toEqual([null, button]);
	await save(mit({ type: "button", label: "Neu", url: "https://neu.example.org/" }), true);
	await vorschau();
	expect(dialog()).toBeNull();
	expect(document.activeElement).toBe(button);
	// Die Karte zeigt jetzt wirklich den neuen Vorschlag
	expect(karte()!.textContent).toContain("https://neu.example.org/");
	expect(karte()!.textContent).not.toContain("kalender.example.org");
	expect(document.querySelector(".sm-notice--warn")!.textContent).toContain("inzwischen geändert");
	await vorschau();
	expect(dialog()).not.toBeNull();
	expect(document.querySelector(".sm-notice--warn")).toBeNull();
});

it("hat die KI den Vorschlag inzwischen ersetzt, wird nichts übernommen und der neue gezeigt", async () => {
	await save(FREMD, true);
	await open(EDITOR);
	await save(mit({ type: "button", label: "Neu", url: "https://neu.example.org/" }), true);
	await klick("Übernehmen");
	expect(karte()!.textContent).toContain("https://neu.example.org/");
	expect(document.querySelector(".sm-notice--warn")!.textContent).toContain("inzwischen geändert");
	expect(chips()).toContain("Standardtext");
});

it("nach Übernehmen und Verwerfen steht der Fokus auf der Meldung, außer er steht schon woanders", async () => {
	const druecke = async (label: string, danach?: () => void) => {
		const button = [...karte()!.querySelectorAll("button")].find((b) => b.textContent === label)!;
		button.focus();
		await act(async () => {
			button.click();
			button.blur();
			danach?.();
		});
		await act(async () => {});
	};
	const fokus = () => document.activeElement?.className;
	const neu = (url: string) => save(mit({ type: "button", label: "Neu", url }), true);
	for (const label of ["Übernehmen", "Verwerfen"]) {
		await neu(`https://${label === "Verwerfen" ? "a" : "b"}.example.org/`);
		await open(EDITOR);
		await druecke(label);
		expect([karte(), fokus()]).toEqual([null, "sm-notice sm-notice--ok"]);
		await close();
	}
	// Von der KI ersetzt: Die Karte bleibt, die Meldung sagt warum
	await neu("https://c.example.org/");
	await open(EDITOR);
	await neu("https://d.example.org/");
	await druecke("Übernehmen");
	expect(karte()).not.toBeNull();
	expect(fokus()).toBe("sm-notice sm-notice--warn");
	// Wer inzwischen in einem Feld steht, bleibt dort
	const feld = document.querySelector<HTMLInputElement>("input")!;
	await druecke("Verwerfen", () => feld.focus());
	expect(karte()).toBeNull();
	expect(document.activeElement).toBe(feld);
	await close();
	// Woanders schon entschieden: Bei der Vorschau verschwindet die Karte
	await neu("https://e.example.org/");
	await open(EDITOR);
	const { vorschlag, revision } = await run("mails/get", { id: ORDER.id, anrede: "du" });
	expect(await run("mails/proposal-discard", { id: ORDER.id, anrede: "du", kennung: vorschlag.kennung, revision })).toMatchObject({ ok: true });
	await druecke("Vorschau");
	expect([karte(), fokus()]).toEqual([null, "sm-notice sm-notice--warn"]);
});

it("Hinweise: Mail inzwischen geändert, nichts Fremdes mehr übrig", async () => {
	await save({ ...FREMD, betreff: "KI" }, true);
	await save(FREMD, false);
	await open(EDITOR);
	expect(karte()!.querySelectorAll("li")).toHaveLength(0);
	expect(karte()!.textContent).toContain("Alle fremden Adressen darin stehen inzwischen auch in der bisherigen Mail.");
	expect(karte()!.textContent).toContain("Die Mail wurde nach diesem Vorschlag geändert.");
});

it("Zeilen, Zeit, Filter und die Fassung beim Öffnen", () => {
	const f = { domain: null, technisch: null, ziel: "x", stelle: "Text", at: "" };
	expect(proposalRow({ ...f, art: "link", domain: "müller.example", technisch: "xn--mller-kva.example", ziel: "https://xn--mller-kva.example/" })).toEqual({ titel: "Link zu müller.example", stelle: "Text", ziel: "https://xn--mller-kva.example/", zusatz: "Technische Schreibweise: xn--mller-kva.example" });
	expect(proposalRow({ ...f, art: "link", platzhalter: true }).titel).toBe("Link aus einem Platzhalter");
	expect(proposalRow({ ...f, art: "konto", inFirmendaten: false }).zusatz).toBe("steht nicht in deinen Firmendaten");
	expect(proposalRow({ ...f, art: "konto", inFirmendaten: true }).zusatz).toBe("steht in deinen Firmendaten");
	expect([proposalRow({ ...f, art: "mail" }).titel, proposalRow({ ...f, art: "telefon" }).titel]).toEqual(["E-Mail-Adresse", "Telefonnummer"]);
	const jetzt = new Date(2026, 11, 28, 15, 0);
	expect(proposalTime(new Date(2026, 11, 28, 14, 20).toISOString(), jetzt)).toBe("Heute, 14:20 Uhr");
	expect(proposalTime(new Date(2026, 11, 27, 23, 59).toISOString(), jetzt)).toBe("Gestern, 23:59 Uhr");
	expect(proposalTime(new Date(2026, 11, 1, 9, 5).toISOString(), jetzt)).toMatch(/2026, 09:05 Uhr$/);
	const herkunft = { key: "shop", label: "Shop", order: 1 };
	expect(mailFilters([{ herkunft }]).map((x) => x.key)).toEqual(["herkunft", "angepasst"]);
	expect(mailFilters([{ herkunft, status: { du: { custom: false, vorschlag: true } } }]).map((x) => x.key)).toEqual(["herkunft", "angepasst", "vorschlag"]);
	const m = (du: boolean, sie: boolean) => ({ formen: ["du", "sie"], status: { du: { vorschlag: du }, sie: { vorschlag: sie } } }) as never;
	expect([openForm(m(false, false), "du"), openForm(m(false, true), "du"), openForm(m(true, true), "sie"), openForm(m(true, false), "sie")]).toEqual(["du", "sie", "sie", "du"]);
});

it("wartende Vorschläge: Zahl an „Vorlagen“, Eintrag im Dashboard öffnet genau diese Mail; nach der Entscheidung sind beide weg", async () => {
	const badge = () => document.querySelector(".eda-nav .eda-badge--warn");
	const zeilen = () => [...document.querySelectorAll<HTMLButtonElement>(".eda-arow")].filter((z) => z.textContent!.includes("KI-Vorschlag"));
	await open("");
	expect(badge()).toBeNull();
	expect(zeilen()).toEqual([]);
	await close();

	await save(FREMD, true, "sie");
	await open("");
	expect(badge()!.textContent).toBe("1");
	expect(badge()!.getAttribute("aria-label")).toBe("1 KI-Vorschlag wartet");
	expect(badge()!.closest("button")!.textContent).toContain("Vorlagen");
	expect(zeilen()).toHaveLength(1);
	expect(zeilen()[0]!.querySelector(".eda-arow__title")!.textContent).toBe("KI-Vorschlag wartet");
	expect(zeilen()[0]!.querySelector(".eda-arow__meta")!.textContent).toBe("Bestellbestätigung (Sie) · 1 fremder Link, 1 fremdes Bild, 1 Bankverbindung");
	expect(zeilen()[0]!.querySelector(".eda-arow__cta")!.textContent).toBe("Ansehen");

	await act(async () => zeilen()[0]!.click());
	await act(async () => {});
	expect(window.location.hash).toBe(`#mail=${ORDER.id}&anrede=sie`);
	expect(karte()).not.toBeNull();
	await klick("Verwerfen");
	expect(karte()).toBeNull();
	expect(badge()).toBeNull();
});

it("kommt ein Vorschlag dazu, während der Admin offen ist, zählt die Navigation ihn beim Öffnen der Liste", async () => {
	await open("bereich=geplant");
	await save(FREMD, true);
	await save(FREMD, true, "sie");
	expect(document.querySelector(".eda-badge--warn")).toBeNull();
	const vorlagen = [...document.querySelectorAll<HTMLButtonElement>(".eda-nav button")].find((b) => b.textContent!.includes("Vorlagen"))!;
	await act(async () => vorlagen.click());
	await act(async () => {});
	expect(document.querySelector(".eda-badge--warn")!.getAttribute("aria-label")).toBe("2 KI-Vorschläge warten");
});

it("lässt sich die Zahl nach der Entscheidung nicht auffrischen, bleibt der Editor stehen", async () => {
	await save(FREMD, true);
	await open(EDITOR);
	dashKaputt = true;
	await klick("Verwerfen");
	expect(document.querySelector("[role=status].sm-notice")!.textContent).toContain("Vorschlag verworfen");
	expect(document.querySelector("iframe, .sm-preview")).not.toBeNull();
	expect(document.body.textContent).not.toContain("nicht lesbar");
});

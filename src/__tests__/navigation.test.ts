// @vitest-environment happy-dom
/**
 * Navigation (0.5.7): Klick auf den aktiven Bereich führt zur Übersicht, „E-Mails“ in der Seitenleiste von EmDash zum
 * Dashboard. Mit der echten Seite gerendert, nur die Server-Antworten sind nachgebaut.
 */
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const calls: string[] = [];
const MAIL = { id: "commerce.order", titel: "Bestellbestätigung", beschreibung: "", empfaenger: "kunde", art: null, herkunft: { key: "commerce", label: "Shop", order: 1 }, untergruppe: null, formen: ["du"], status: { du: { custom: false, outdated: false, problem: null } } };
const ANSWERS: Record<string, unknown> = {
	"mails/dashboard": { ok: true, isAdmin: true, setup: { ready: true, source: "secrets", problem: null, encryptionReady: true, key: null, passwordOldKey: false }, queue: { geplant: 0, fehlgeschlagen: 0, pruefen: 0, widersprochen: 0 }, vorschlaege: [], stats: null, werbung: null, lastTest: null },
	"mails/list": { ok: true, isAdmin: true, anrede: "du", rejected: [], mails: [MAIL] },
};
vi.mock("../admin/api", async (orig) => {
	const answer = async (route: string) => {
		calls.push(route);
		return ANSWERS[route] ?? { ok: false, error: "TEST", message: "nicht nachgebaut" };
	};
	return { ...(await orig<object>()), post: answer, get: answer };
});
// Dashboard, Editor und Einstellungen: nur Kopfzeile mit Entwurf; geprüft wird die Navigation, nicht der Inhalt
vi.mock("../admin/editor/page", async () => {
	const { PageHeader } = await import("../admin/ui");
	return { Editor: draftPage("Editor", PageHeader) };
});
vi.mock("../admin/sections/einstellungen", async () => {
	const { PageHeader } = await import("../admin/ui");
	return { EinstellungenSection: draftPage("Einstellungen", PageHeader) };
});
vi.mock("../admin/sections/dashboard", async () => {
	const { PageHeader } = await import("../admin/ui");
	return { DashboardSection: draftPage("Dashboard", PageHeader) };
});
vi.mock("../admin/sections/versand", () => ({ VersandSection: () => null }));
function draftPage(name: string, Header: unknown) {
	return function Page() {
		const [text, setText] = React.useState("");
		React.useEffect(() => void calls.push(`auf:${name}`), []);
		return React.createElement("div", { "data-page": name }, React.createElement(Header as React.FC<Record<string, unknown>>, { crumbs: [{ label: name }], title: name, dirty: text !== "" }), React.createElement("button", { id: "tippen", onClick: () => setText("Entwurf") }, `Text:${text}`));
	};
}

import { MailApp } from "../admin/app";
import { isOverview, parseHash } from "../admin/route";
import { isHomeClick } from "../admin/ui/shell";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const PAGE = "/_emdash/admin/plugins/smtp-mailer/";
let root: Root;
let host: HTMLElement;

async function open(hash: string) {
	window.history.replaceState(null, "", PAGE + (hash ? `#${hash}` : ""));
	host = document.body.appendChild(document.createElement("div"));
	root = createRoot(host);
	await act(async () => root.render(React.createElement(MailApp, { start: "dashboard" })));
	calls.length = 0;
}
beforeEach(() => void (calls.length = 0));
afterEach(async () => {
	await act(async () => root?.unmount());
	document.body.innerHTML = "";
	window.history.replaceState(null, "", "/");
});
const click = async (el: Element | null | undefined) => {
	if (!el) throw new Error("Element fehlt");
	await act(async () => (el as HTMLElement).click());
};
const nav = (label: string) => [...host.querySelectorAll(".eda-nav button")].find((b) => b.textContent === label);
const button = (label: string) => [...document.querySelectorAll("button")].find((b) => b.textContent === label);
const active = () => host.querySelector('.eda-nav [aria-current="page"]')?.textContent;
const page = () => host.querySelector("[data-page]")?.getAttribute("data-page") ?? null;

/** Eintrag „E-Mails“ wie in der Seitenleiste von EmDash: Der Router ändert nur die Adresse, außer der Klick ist schon behandelt */
function sidebarLink(): HTMLAnchorElement {
	const a = document.body.appendChild(document.createElement("a"));
	a.href = PAGE;
	a.addEventListener("click", (e) => {
		if (e.defaultPrevented) return;
		e.preventDefault();
		window.history.pushState(null, "", PAGE);
	});
	return a;
}

describe("Übersicht eines Bereichs", () => {
	const at = (h: string) => isOverview(parseHash(h, "dashboard"), `#${h}`);
	it("offene Mail, Gruppe, Suche und Filter sind keine Übersicht, der Bereich allein schon", () => {
		for (const h of ["mail=commerce.order&anrede=du", "bereich=mails&gruppe=commerce", "bereich=mails&q=rechnung", "bereich=geplant&f-status=geplant"]) expect(at(h), h).toBe(false);
		for (const h of ["", "bereich=mails", "bereich=geplant", "bereich=versand"]) expect(at(h), h).toBe(true);
	});
});

describe("Klick auf den aktiven Bereich", () => {
	it("offene Vorlage: zurück zur Liste", async () => {
		await open("mail=commerce.order&anrede=du");
		expect(page()).toBe("Editor");
		await click(nav("Vorlagen"));
		expect(page()).toBeNull();
		expect(window.location.hash).toBe("#bereich=mails");
		expect(host.textContent).toContain("1 Vorlagen");
	});

	it("Suche in der Liste wird geleert", async () => {
		await open("bereich=mails&q=gibtsnicht");
		expect(host.textContent).toContain("0 von 1 Vorlagen");
		await click(nav("Vorlagen"));
		expect(window.location.hash).toBe("#bereich=mails");
		expect(host.querySelector<HTMLInputElement>("input[type=search]")!.value).toBe("");
		expect(host.textContent).toContain("1 Vorlagen");
	});

	it("schon auf der Übersicht: nichts lädt neu, die Elemente bleiben stehen", async () => {
		await open("bereich=mails");
		const before = host.querySelector("input[type=search]");
		await click(nav("Vorlagen"));
		expect(calls).toEqual([]);
		expect(host.querySelector("input[type=search]")).toBe(before);
	});

	it("ungespeicherte Änderungen: Nachfrage; „Weiter bearbeiten“ behält, „Verwerfen“ vergisst den Entwurf", async () => {
		await open("bereich=einstellungen");
		await click(host.querySelector("#tippen"));
		await click(nav("Einstellungen"));
		await click(button("Weiter bearbeiten"));
		expect(host.querySelector("#tippen")!.textContent).toBe("Text:Entwurf");
		await click(nav("Einstellungen"));
		await click(button("Verwerfen"));
		expect(host.querySelector("#tippen")!.textContent).toBe("Text:");
		expect(active()).toBe("Einstellungen");
	});
});

describe("Klick auf „E-Mails“ in der Seitenleiste von EmDash", () => {
	it("führt aus einer offenen Vorlage zum Dashboard", async () => {
		await open("mail=commerce.order&anrede=du");
		await click(sidebarLink());
		expect(active()).toBe("Dashboard");
		expect(page()).toBe("Dashboard");
		expect(window.location.hash).toBe("");
	});

	it("fragt bei ungespeicherten Änderungen nach; „Weiter bearbeiten“ lässt Adresse und Entwurf stehen", async () => {
		await open("mail=commerce.order&anrede=du");
		await click(host.querySelector("#tippen"));
		const link = sidebarLink();
		await click(link);
		await click(button("Weiter bearbeiten"));
		expect(page()).toBe("Editor");
		expect(host.querySelector("#tippen")!.textContent).toBe("Text:Entwurf");
		expect(window.location.hash).toBe("#mail=commerce.order&anrede=du");
		await click(link);
		await click(button("Verwerfen"));
		expect(active()).toBe("Dashboard");
	});

	it("auf dem Dashboard lädt nichts neu", async () => {
		await open("");
		await click(sidebarLink());
		expect(active()).toBe("Dashboard");
		expect(calls).toEqual([]);
	});

	it("andere Links und Klicks mit Zusatztaste bleiben beim Browser", () => {
		const e = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, defaultPrevented: false };
		const here = { origin: "https://site.example", pathname: PAGE };
		const link = { ...here, search: "", hash: "" };
		expect(isHomeClick(e, link, here)).toBe(true);
		for (const l of [{ hash: "#bereich=mails" }, { search: "?x=1" }, { pathname: "/_emdash/admin/plugins/commerce/" }, { origin: "https://anders.example" }, { target: "_blank" }]) expect(isHomeClick(e, { ...link, ...l }, here)).toBe(false);
		for (const x of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { button: 1 }, { defaultPrevented: true }]) expect(isHomeClick({ ...e, ...x }, link, here)).toBe(false);
	});
});

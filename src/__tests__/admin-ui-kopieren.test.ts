// @vitest-environment happy-dom
/** Kopier-Button: „Kopiert“ nur, wenn wirklich kopiert wurde; sonst der markierte Text zum Selbstkopieren (ab 0.5.12) */
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CopyButton, copyText } from "../admin/ui";
import { popPlace } from "../admin/ui/controls";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLElement;
const writeText = vi.fn<(t: string) => Promise<void>>();
const exec = vi.fn<(cmd: string) => boolean>();

beforeEach(() => {
	writeText.mockReset().mockRejectedValue(new Error("NotAllowedError"));
	exec.mockReset().mockReturnValue(false);
	vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
	(document as unknown as { execCommand: typeof exec }).execCommand = exec;
	host = document.body.appendChild(document.createElement("div"));
	root = createRoot(host);
});
afterEach(async () => {
	await act(async () => root.unmount());
	document.body.innerHTML = "";
	vi.unstubAllGlobals();
});

async function clickCopy(): Promise<HTMLButtonElement> {
	await act(async () => root.render(React.createElement(CopyButton, { text: "{kunde.vorname}", label: "Platzhalter kopieren" })));
	const btn = host.querySelector<HTMLButtonElement>(".eda-copy")!;
	await act(async () => btn.click());
	return btn;
}
const status = () => host.querySelector(".eda-copy__done")!.textContent;
const box = () => host.querySelector<HTMLElement>("[role=dialog]");

describe("copyText", () => {
	it("Zwischenablage erlaubt: true, ohne Ersatzweg", async () => {
		writeText.mockResolvedValue();
		expect(await copyText("abc")).toBe(true);
		expect(writeText).toHaveBeenCalledWith("abc");
		expect(exec).not.toHaveBeenCalled();
	});

	it("Ersatzweg: Rückgabewert von execCommand zählt, das Hilfsfeld verschwindet, der Fokus bleibt", async () => {
		const input = document.body.appendChild(document.createElement("input"));
		input.focus();
		let copied = "";
		exec.mockImplementation(() => {
			copied = (document.activeElement as HTMLTextAreaElement).value;
			return true;
		});
		expect(await copyText("abc")).toBe(true);
		expect(copied).toBe("abc");
		exec.mockReturnValue(false).mockImplementation(() => false);
		expect(await copyText("abc")).toBe(false);
		exec.mockImplementation(() => {
			throw new Error("nicht erlaubt");
		});
		expect(await copyText("abc")).toBe(false);
		expect(document.querySelector("textarea")).toBeNull();
		expect(document.activeElement).toBe(input);
	});

	it("Ersatzweg im offenen Dialog: Hilfsfeld liegt im Dialog", async () => {
		const dialog = document.body.appendChild(document.createElement("dialog"));
		dialog.setAttribute("open", "");
		let inside = false;
		exec.mockImplementation(() => (inside = dialog.contains(document.activeElement)));
		expect(await copyText("abc")).toBe(true);
		expect(inside).toBe(true);
	});
});

describe("CopyButton", () => {
	it("Erfolg: „Kopiert“, kein Fenster", async () => {
		writeText.mockResolvedValue();
		await clickCopy();
		expect(status()).toBe("Kopiert");
		expect(box()).toBeNull();
	});

	it("Nicht kopiert: kein „Kopiert“, Fenster mit dem Text im Fokus; Escape schließt nur das Fenster", async () => {
		const btn = await clickCopy();
		expect(status()).toBe("");
		const field = box()!.querySelector("textarea")!;
		expect(field.value).toBe("{kunde.vorname}");
		expect(field.readOnly).toBe(true);
		expect(document.activeElement).toBe(field);
		expect(btn.getAttribute("aria-expanded")).toBe("true");

		const outer = vi.fn();
		document.addEventListener("keydown", outer);
		await act(async () => void field.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })));
		document.removeEventListener("keydown", outer);
		expect(outer).not.toHaveBeenCalled();
		expect(box()).toBeNull();
		expect(document.activeElement).toBe(btn);
		expect(btn.hasAttribute("aria-expanded")).toBe(false);
	});

	it("Klick daneben und zweiter Klick auf den Button schließen das Fenster", async () => {
		const btn = await clickCopy();
		await act(async () => void document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })));
		expect(box()).toBeNull();
		await act(async () => btn.click());
		expect(box()).not.toBeNull();
		await act(async () => btn.click());
		expect(box()).toBeNull();
	});
});

describe("popPlace", () => {
	const view = { width: 400, height: 600 };
	const size = { width: 320, height: 120 };
	it("unter dem Button, am Rand hineingerückt, unten kein Platz: darüber", () => {
		expect(popPlace({ left: 20, top: 100, bottom: 126 }, size, view)).toEqual({ left: 20, top: 132 });
		expect(popPlace({ left: 370, top: 100, bottom: 126 }, size, view)).toEqual({ left: 72, top: 132 });
		expect(popPlace({ left: 20, top: 560, bottom: 586 }, size, view)).toEqual({ left: 20, top: 434 });
	});
});

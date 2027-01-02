/**
 * Das fertige CSS der Admin-Seite (ab 0.8.1). Bleibt von einer gelöschten Regel eine halbe Zeile stehen, verwirft der
 * Browser die nächste Regel ohne Meldung. So fehlte den Badges bis 0.8.0 ihre Grundform. postcss bricht dort ab.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import postcss from "postcss";
import { describe, expect, it } from "vitest";
import { EDITOR_CSS } from "../admin/editor/styles";
import { ADMIN_CSS } from "../admin/styles";
import { UI_CSS } from "../admin/ui";

const ADMIN = join(__dirname, "../admin");

/** Regeln als Liste; wirft bei halben Zeilen. Angaben außerhalb einer Regel sind ebenfalls ein Rest. */
function rules(css: string): { selector: string; props: Record<string, string> }[] {
	const root = postcss.parse(css);
	for (const n of root.nodes) if (n.type === "decl") throw new Error(`Angabe ohne Regel: ${n.toString()}`);
	const out: { selector: string; props: Record<string, string> }[] = [];
	root.walkRules((r) => {
		const props: Record<string, string> = {};
		r.each((d) => void (d.type === "decl" && (props[d.prop] = d.value)));
		out.push({ selector: r.selector, props });
	});
	return out;
}

describe("CSS der Admin-Seite", () => {
	it.each([
		["ADMIN_CSS", ADMIN_CSS],
		["EDITOR_CSS", EDITOR_CSS],
		["UI_CSS", UI_CSS],
		["zusammen, wie es die Seite lädt", ADMIN_CSS + EDITOR_CSS + UI_CSS],
	])("%s: keine halben Zeilen", (_name, css) => {
		expect(rules(css).length).toBeGreaterThan(30);
	});

	it("die Prüfung erkennt halbe Zeilen", () => {
		expect(() => rules(".a{color:red}\nbackground:blue;color:red}\n.b{color:red}")).toThrow();
		expect(() => rules(".a{color:red}\nbackground:blue;\n.b{color:red}")).toThrow();
		expect(() => rules(".a{color:red\n.b{color:red}")).toThrow();
	});

	it("„Eigene Mails“ darf schmaler werden als der Inhalt, sonst ragt eine aufgeklappte Mail am Handy aus der Karte", () => {
		const all = rules(ADMIN_CSS + EDITOR_CSS);
		for (const c of [".sm-pm", ".sm-pm-item", ".sm-pm-edit"]) {
			const props = Object.assign({}, ...all.filter((r) => r.selector.split(",").includes(c)).map((r) => r.props));
			expect(props, c).toMatchObject({ display: "grid", "grid-template-columns": "minmax(0,1fr)" });
		}
	});

	it("Liste „Geplant“: feste Spalten mit Umbruch, damit „Erneut versuchen“ nicht abgeschnitten wird", () => {
		const all = rules(ADMIN_CSS);
		expect(all.find((r) => r.selector === ".sm-queue")?.props).toMatchObject({ "table-layout": "fixed" });
		expect(all.find((r) => r.selector === ".sm-queue td")?.props).toMatchObject({ "overflow-wrap": "anywhere" });
		expect(ADMIN_CSS).toMatch(/@container edamain \(max-width:690px\)\{\.sm-queue,\.sm-queue tbody\{display:block\}/);
	});

	it("Karte „Versionen“: lange Adressen brechen um, statt unter die Buttons zu laufen; in schmalen Karten eine Spalte", () => {
		const all = rules(EDITOR_CSS);
		expect(all.find((r) => r.selector === ".sm-log .sm-version")?.props["grid-template-columns"]).toBe("minmax(0,1fr) minmax(0,1.2fr)");
		expect(all.find((r) => r.selector === ".sm-version>span")?.props).toMatchObject({ "overflow-wrap": "anywhere", "min-width": "0" });
		expect(EDITOR_CSS).toMatch(/@container smversions \(max-width:440px\)\{\.sm-log \.sm-version\{grid-template-columns:minmax\(0,1fr\)/);
	});

	it("„Zu erledigen“ in der schmalen Seitenspalte: „Ansehen“ rutscht unter den Text", () => {
		expect(UI_CSS).toMatch(/\.eda-alist\{container:edaalist\/inline-size\}/);
		expect(UI_CSS).toMatch(/@container edaalist \(max-width:300px\)\{\.eda-arow__cta\{grid-column:2\/-1/);
	});

	it("Liste „Platzhalter“: lange Links brechen um, statt unter den Kopier-Button zu laufen", () => {
		expect(rules(EDITOR_CSS).find((r) => r.selector === ".sm-ph-item")?.props).toMatchObject({ "overflow-wrap": "anywhere", "min-width": "0" });
		expect(rules(EDITOR_CSS).find((r) => r.selector === ".sm-ph-item .sm-ph")?.props).toMatchObject({ "white-space": "normal" });
	});

	it("die Badges haben ihre Grundform, den Punkt und jede Farbe, die der Code benutzt", () => {
		const all = rules(ADMIN_CSS + EDITOR_CSS + UI_CSS);
		const find = (selector: string) => all.find((r) => r.selector === selector)?.props;
		expect(find(".sm-badge")).toMatchObject({ display: "inline-flex", padding: "2px 10px", "border-radius": "999px" });
		expect(find(".sm-badge::before")).toMatchObject({ flex: "none", "border-radius": "50%" });
		const code = (readdirSync(ADMIN, { recursive: true }) as string[]).filter((f) => f.endsWith(".tsx")).map((f) => readFileSync(join(ADMIN, f), "utf8")).join("\n");
		const used = new Set(code.match(/sm-badge--[a-z]+/g));
		expect(used.size).toBeGreaterThanOrEqual(4);
		for (const c of used) if (c !== "sm-badge--muted") expect(find(`.${c}`), c).toBeTruthy();
	});
});

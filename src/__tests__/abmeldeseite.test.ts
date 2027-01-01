/**
 * Vorlage der Abmeldeseite (vorlagen/src/pages/abmelden.astro) und die CSRF-Prüfung von EmDash.
 *
 * Fund aus dem Ende-zu-Ende-Test von 0.3.2: Mit `Referrer-Policy: no-referrer` schickt Chrome beim Formular-POST
 * `Origin: null`, EmDash antwortet 403 CSRF_REJECTED. Die Vorlage setzt deshalb `strict-origin` (bis 0.7.1 `same-origin`).
 * Der zweite Teil prüft an der installierten EmDash-Version, dass genau diese Origins so behandelt werden.
 */
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const page = readFileSync(join(here, "../../vorlagen/src/pages/abmelden.astro"), "utf8");
const code = page.replace(/\/\*\*[\s\S]*?\*\//g, "");

describe("Vorlage Abmeldeseite", () => {
	it("Referrer nennt nur die Domain (Kopfzeile und meta), nie no-referrer", () => {
		expect(code).toMatch(/headers\.set\("Referrer-Policy", "strict-origin"\)/);
		expect(code).toMatch(/<meta name="referrer" content="strict-origin" \/>/);
		expect(code).not.toContain("no-referrer");
	});

	it("noindex, kein Cache, kein Skript, Formular-POST an die Abmelderoute", () => {
		expect(code).toContain('headers.set("Cache-Control", "private, no-store")');
		expect(code).toContain('headers.set("X-Robots-Tag", "noindex, nofollow")');
		expect(code).toContain("export const prerender = false");
		expect(code).not.toMatch(/<script/i);
		expect(code).toMatch(/<form method="post" action=\{action\}>/);
		expect(code).toContain("/_emdash/api/plugins/smtp-mailer/unsubscribe?t=");
	});
});

describe("CSRF-Prüfung von EmDash für öffentliche Routen", () => {
	const require = createRequire(import.meta.url);
	const dist = dirname(require.resolve("emdash"));
	const file = readdirSync(dist).find((f) => /^csrf-.*\.mjs$/.test(f));

	const load = async () => {
		expect(file, "csrf-*.mjs in emdash/dist nicht gefunden: EmDash-Version prüfen").toBeTruthy();
		const mod = (await import(pathToFileURL(join(dist, file!)).href)) as Record<string, unknown>;
		const fn = Object.values(mod).find((v) => typeof v === "function" && v.name === "checkPublicCsrf") as
			| ((req: Request, url: URL, publicOrigin?: string) => Response | null)
			| undefined;
		expect(fn, "checkPublicCsrf nicht gefunden: EmDash-Version prüfen").toBeTruthy();
		return fn!;
	};
	const url = new URL("https://shop.example/_emdash/api/plugins/smtp-mailer/unsubscribe?t=x");
	const post = (origin?: string) => new Request(url, { method: "POST", headers: origin ? { Origin: origin } : {}, body: "bestaetigt=1" });

	it("Origin null (no-referrer) wird abgelehnt: deshalb strict-origin in der Vorlage", async () => {
		const check = await load();
		expect(check(post("null"), url)?.status).toBe(403);
	});

	it("Knopf auf der eigenen Seite (Origin der Website) geht durch", async () => {
		const check = await load();
		expect(check(post("https://shop.example"), url)).toBeNull();
	});

	it("Ein-Klick aus dem Mailprogramm (ohne Origin) geht durch, fremde Website nicht", async () => {
		const check = await load();
		expect(check(post(), url)).toBeNull();
		expect(check(post("https://evil.example"), url)?.status).toBe(403);
	});
});

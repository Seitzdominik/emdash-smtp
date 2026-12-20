import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { smtpMailer } from "../index";
import { CAPABILITIES, PLUGIN_ID, VERSION } from "../meta";

const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as {
	name: string;
	version: string;
	exports: Record<string, string>;
	dependencies: Record<string, string>;
};

describe("Paket", () => {
	it("Version im Plugin entspricht package.json", () => {
		expect(VERSION).toBe(pkg.version);
		expect(smtpMailer().version).toBe(pkg.version);
	});

	it("Plugin-ID bleibt smtp-mailer (Auswahl unter Einstellungen → E-Mail bleibt erhalten)", () => {
		expect(PLUGIN_ID).toBe("smtp-mailer");
		expect(smtpMailer().id).toBe("smtp-mailer");
	});

	it("Einträge im Descriptor zeigen auf vorhandene Exporte", () => {
		const src = readFileSync(new URL("../index.ts", import.meta.url), "utf8");
		const subs = [...src.matchAll(/"(emdash-smtp\/[a-z]+)"/g)].map((m) => `./${m[1]!.split("/")[1]}`);
		expect(subs.sort()).toEqual(["./admin", "./plugin"]);
		for (const sub of [...subs, "./server"]) {
			expect(pkg.exports[sub], sub).toBeTruthy();
			expect(() => readFileSync(new URL(`../../${pkg.exports[sub]}`, import.meta.url))).not.toThrow();
		}
		expect(pkg.name).toBe("emdash-smtp");
	});

	it("Server-Export ohne EmDash-Laufzeit beim Import", () => {
		const src = readFileSync(new URL("../server.ts", import.meta.url), "utf8");
		expect(src).not.toMatch(/^import [^;]*from "emdash";/m);
		expect(src).not.toMatch(/from "astro/);
	});

	it("nur E-Mail-Transport und Lesen von Inhalten (Produktmails, ab 0.3.0) als Capability", () => {
		expect([...CAPABILITIES]).toEqual(["hooks.email-transport:register", "content:read"]);
	});

	it("emdash-secrets per Tag oder vollem Commit eingebunden (kein lokaler Pfad, kein Branch)", () => {
		// Vollständiger Commit bis zum Tag v0.2.0 (Tag erst mit Dominiks Go); danach wieder #vX.Y.Z
		expect(pkg.dependencies["emdash-secrets"]).toMatch(/^github:Seitzdominik\/emdash-secrets#(v\d+\.\d+\.\d+|[0-9a-f]{40})$/);
	});
});

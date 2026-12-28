/**
 * S-2 (0.5.6): kein STARTTLS-Downgrade. Ohne SSL/TLS muss der Server STARTTLS anbieten, sonst geht kein AUTH raus.
 * Teil 2 ist ein Canary gegen den installierten worker-mailer: Ändert ein Update das Innenleben, schlägt er fehl.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it, vi } from "vitest";
import { connectWorkerMailer, strictSmtpInit, type SmtpInternals } from "../engine/transport";

// worker-mailer braucht cloudflare:sockets; hier ein Ersatz, der Optionen und Schritte festhält
const made: Array<{ options: Record<string, unknown>; steps: string[]; closed: boolean }> = [];
let offerStartTls = true;
vi.mock("worker-mailer", () => {
	class WorkerMailer {
		secure: boolean;
		supportsStartTls = false;
		allowAuth = false;
		authTypeSupported: string[] = [];
		supportsDSN = false;
		active = false;
		rec: { options: Record<string, unknown>; steps: string[]; closed: boolean };
		socket = { close: async () => void (this.rec.closed = true) };
		private constructor(options: Record<string, unknown>) {
			this.secure = Boolean(options.secure);
			this.rec = { options, steps: [], closed: false };
			made.push(this.rec);
		}
		static async connect() {
			throw new Error("connect() darf nicht benutzt werden");
		}
		async waitForSocketConnected() {}
		async greet() {}
		async ehlo() {
			this.rec.steps.push("ehlo");
			this.supportsStartTls = offerStartTls;
			this.allowAuth = true;
			this.authTypeSupported.push("plain");
		}
		async tls() {
			this.rec.steps.push("starttls");
		}
		async auth() {
			this.rec.steps.push("auth");
		}
		async start() {}
		async body() {}
		async send() {}
		async close() {}
	}
	return { WorkerMailer, LogLevel: { DEBUG: 0, INFO: 1, WARN: 2, ERROR: 3, NONE: 4 } };
});

/** Fake-Server: Fähigkeiten vor und nach STARTTLS, Protokoll der Schritte */
function fake(opts: { secure: boolean; plain: string[]; afterTls?: string[] }) {
	const steps: string[] = [];
	let tls = false;
	const m: SmtpInternals = {
		secure: opts.secure,
		supportsStartTls: false,
		allowAuth: false,
		authTypeSupported: [],
		supportsDSN: false,
		active: false,
		waitForSocketConnected: async () => void steps.push("connect"),
		greet: async () => void steps.push("greet"),
		ehlo: async () => {
			steps.push(tls ? "ehlo-tls" : "ehlo");
			const caps = tls || opts.secure ? (opts.afterTls ?? opts.plain) : opts.plain;
			if (caps.includes("STARTTLS")) m.supportsStartTls = true;
			if (caps.some((c) => c.startsWith("AUTH"))) m.allowAuth = true;
			for (const c of caps) if (c.startsWith("AUTH ")) m.authTypeSupported.push(...c.slice(5).toLowerCase().split(" "));
		},
		tls: async () => {
			steps.push("starttls");
			tls = true;
		},
		auth: async () => void steps.push(m.allowAuth ? `auth:${m.authTypeSupported.join(",")}` : "auth:keine"),
	};
	return { m, steps };
}

describe("STARTTLS ist Pflicht (Port 587)", () => {
	it("Server bietet kein STARTTLS (z. B. aus EHLO entfernt): Abbruch vor AUTH", async () => {
		const { m, steps } = fake({ secure: false, plain: ["AUTH PLAIN LOGIN"] });
		await expect(strictSmtpInit(m)).rejects.toMatchObject({ name: "SmtpError", kind: "connection", detail: "STARTTLS nicht angeboten" });
		expect(steps).toEqual(["connect", "greet", "ehlo"]);
		expect(steps.some((s) => s.startsWith("auth"))).toBe(false);
		expect(m.active).toBe(false);
	});

	it("mit STARTTLS: erst verschlüsseln, neues EHLO, dann AUTH nur mit den Fähigkeiten danach", async () => {
		const { m, steps } = fake({ secure: false, plain: ["STARTTLS", "AUTH CRAM-MD5"], afterTls: ["AUTH PLAIN LOGIN"] });
		await strictSmtpInit(m);
		expect(steps).toEqual(["connect", "greet", "ehlo", "starttls", "ehlo-tls", "auth:plain,login"]);
		expect(m.active).toBe(true);
	});

	it("AUTH aus dem unverschlüsselten EHLO zählt nach STARTTLS nicht mehr", async () => {
		const { m, steps } = fake({ secure: false, plain: ["STARTTLS", "AUTH PLAIN"], afterTls: [] });
		await strictSmtpInit(m);
		expect(steps.at(-1)).toBe("auth:keine");
	});

	it("Port 465 (SSL/TLS von Anfang an): kein STARTTLS nötig", async () => {
		const { m, steps } = fake({ secure: true, plain: ["AUTH PLAIN"] });
		await strictSmtpInit(m);
		expect(steps).toEqual(["connect", "greet", "ehlo", "auth:plain"]);
	});
});

describe("connectWorkerMailer", () => {
	const cfg = { host: "smtp.example.com", port: 587, user: "u@example.com", pass: "x", from: "u@example.com", fromName: "", replyTo: "" } as never;

	it("Logger stumm (keine Adressen im Log), eigene strenge Anmeldung statt connect()", async () => {
		made.length = 0;
		offerStartTls = true;
		await connectWorkerMailer(cfg);
		expect(made[0]!.options).toMatchObject({ logLevel: 4, secure: false, startTls: true });
		expect(made[0]!.steps).toEqual(["ehlo", "starttls", "ehlo", "auth"]);
	});

	it("ohne STARTTLS: Fehler, kein AUTH, Socket geschlossen", async () => {
		made.length = 0;
		offerStartTls = false;
		await expect(connectWorkerMailer(cfg)).rejects.toMatchObject({ kind: "connection" });
		expect(made[0]!.steps).toEqual(["ehlo"]);
		expect(made[0]!.closed).toBe(true);
	});
});

describe("Canary: worker-mailer 1.3.1", () => {
	const require = createRequire(import.meta.url);
	const dir = require.resolve("worker-mailer").replace(/\/dist\/.*$/, "");
	const pkg = JSON.parse(readFileSync(`${dir}/package.json`, "utf8")) as { version: string };
	const src = readFileSync(`${dir}/dist/index.mjs`, "utf8");
	const own = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { dependencies: Record<string, string> };

	it("ist exakt gepinnt und installiert", () => {
		expect(own.dependencies["worker-mailer"]).toBe("1.3.1");
		expect(pkg.version).toBe("1.3.1");
	});

	it("Innenleben, auf das strictSmtpInit baut, ist da", () => {
		for (const m of ["async waitForSocketConnected()", "async greet()", "async ehlo()", "async tls()", "async auth()", "async start()", "parseCapabilities(e)"]) expect(src, m).toContain(m);
		for (const f of ["supportsStartTls=!1", "allowAuth=!1", "authTypeSupported=[]", "supportsDSN=!1", "active=!1", "this.secure=!!e.secure"]) expect(src, f).toContain(f);
		// Konstruktor öffnet nur den Socket (STARTTLS-Modus) und meldet sich nicht an
		expect(src).toMatch(/secureTransport:this\.secure\?"on":this\.startTls\?"starttls":"off"/);
		expect(src).toContain("this.logger=new p(e.logLevel");
		expect(src).toMatch(/NONE=4/);
	});
});

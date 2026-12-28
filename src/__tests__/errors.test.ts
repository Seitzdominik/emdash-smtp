import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { classifySmtpError, KIND_MESSAGES, kindMessage, scrubAddresses, SmtpError } from "../engine/errors";

/** Meldungen, wie worker-mailer 1.3 sie wirft (Server-Antworten typischer Anbieter). */
const CASES: Array<[string, string]> = [
	["Failed to login authentication: 535 5.7.8 Error: authentication failed: UGFzc3dvcmQ6", "auth"],
	["Failed to plain authentication: 535 5.7.3 Authentication unsuccessful", "auth"],
	["Invalid login: 530 5.7.0 Must issue a STARTTLS command first", "auth"],
	["Failed to login authentication: 534-5.7.9 Application-specific password required", "auth"],
	["No supported auth method found.", "auth"],
	["Invalid MAIL FROM: <info@fremd.de> 553 5.7.1 <info@fremd.de>: Sender address rejected: not owned by user kunde@example.com", "sender"],
	["Invalid RCPT TO: <x@example.com> 553 5.7.1 <info@fremd.de>: Sender address rejected: not owned by user", "sender"],
	["Failed to send DATA: 554 5.2.252 SendAsDenied; info@example.com not allowed to send as info@fremd.de", "sender"],
	["Invalid RCPT TO: <niemand@example.com> 550 5.1.1 <niemand@example.com>: Recipient address rejected: User unknown", "recipient"],
	["Failed send email body: 451 4.3.0 Temporary server error", "connection"],
	["Failed send email body: 452 4.3.1 Insufficient system storage", "connection"],
	["Failed to connect to SMTP server: 421 4.3.2 Service not available", "connection"],
	["Failed to connect to SMTP server: 554 5.7.1 No SMTP service here", "connection"],
	["Failed to HELO. 421 Service not available", "connection"],
	["Failed to start TLS: 454 4.7.0 not available", "connection"],
	["Failed to plain authentication: 454 4.7.0 Temporary failure", "auth"],
	["smtp server requires authentication, but no credentials found", "auth"],
	["Invalid MAIL FROM: <info@example.com> 451 4.3.0 try later", "sender"],
	["Failed to send DATA: 552 5.3.4 Message size exceeds fixed limit", "message"],
	["Socket timeout!", "connection"],
	["Timeout while waiting for smtp server response", "connection"],
	["SMTP connection closed by server", "connection"],
	["Network connection lost.", "connection"],
	["proxy request failed, cannot connect to the specified address", "connection"],
	["Failed to EHLO. 421 Service not available", "connection"],
	["etwas ganz anderes", "unknown"],
];

describe("classifySmtpError", () => {
	for (const [raw, kind] of CASES) {
		it(`${kind}: ${raw.slice(0, 50)}`, () => {
			const e = classifySmtpError(new Error(raw));
			expect(e).toBeInstanceOf(SmtpError);
			expect(e.kind).toBe(kind);
			expect(e.message).not.toMatch(/@/);
			expect(e.detail ?? "").not.toMatch(/[a-z0-9]@[a-z]/i);
		});
	}

	it("Antwort des Servers ohne Befehl und ohne Adressen", () => {
		const e = classifySmtpError(new Error("Invalid MAIL FROM: <info@fremd.de> 553 5.7.1 <info@fremd.de>: Sender address rejected"));
		expect(e.detail).toBe("553 5.7.1 <…>: Sender address rejected");
	});

	it("lässt SmtpError durch und kürzt lange Antworten", () => {
		const own = new SmtpError("config");
		expect(classifySmtpError(own)).toBe(own);
		expect(classifySmtpError(new Error("x".repeat(1000))).detail!.length).toBeLessThanOrEqual(300);
	});
});

describe("vorübergehende Absagen (0.7.0)", () => {
	it("weder „Keine Verbindung“ noch „Server und Port prüfen“, die Art bleibt connection", () => {
		for (const raw of ["Failed to connect to SMTP server: 421 4.3.2 Service not available", "Failed to EHLO. 421 try later", "Failed to HELO. 421 try later", "Failed to start TLS: 454 4.7.0 not available", "Failed send email body: 451 4.3.0 try later"]) {
			const e = classifySmtpError(new Error(raw));
			expect(e, raw).toMatchObject({ kind: "connection", temporary: true });
			expect(e.message, raw).toBe("Der Mailserver nimmt die Mail gerade nicht an. Bitte später noch einmal versuchen.");
			expect(kindMessage(e.kind, e.temporary)).toBe(e.message);
		}
	});

	it("alles andere behält seinen Text", () => {
		for (const raw of ["Failed to connect to SMTP server: 554 5.7.1 No SMTP service here", "Failed to connect to SMTP server: 4", "Socket timeout!", "Failed to login authentication: 535 5.7.8 no", "Failed send email body: 550 no"]) {
			const e = classifySmtpError(new Error(raw));
			expect(e.temporary, raw).toBe(false);
			expect(e.message, raw).toBe(KIND_MESSAGES[e.kind]);
		}
		expect(kindMessage("auth", true)).toBe(KIND_MESSAGES.auth);
		expect(kindMessage("vorlage:template")).toBeNull();
	});

	/** Schützt beim Update von worker-mailer: Neue oder geänderte Meldungen fallen hier auf */
	it("jede Meldung des installierten worker-mailer mit einer 4xx-Antwort hat eine Art", () => {
		const quelle = readFileSync(createRequire(import.meta.url).resolve("worker-mailer"), "utf8");
		const texte = [...quelle.matchAll(/Error\((`[^`]*`|"[^"]*"(?:\+[\w$]+)?)/g)].map((m) => {
			const antwort = "451 4.3.0 try later";
			if (/^`Invalid \$\{/.test(m[1]!)) return `Invalid MAIL FROM: <a@example.com> ${antwort}`;
			return m[1]!.startsWith("`") ? m[1]!.slice(1, -1).replace(/\$\{[^}]*\}/g, antwort) : m[1]!.replace(/^"([^"]*)"(\+.*)?$/, (_, t: string, wert?: string) => t + (wert ? antwort : ""));
		});
		expect(texte.length).toBeGreaterThanOrEqual(20);
		const unbekannt = [...new Set(texte.filter((t) => classifySmtpError(new Error(t)).kind === "unknown"))].sort();
		// Keine Antworten auf den Versand: falscher Aufruf, kaputte Anmelde-Abfrage, eigenes Beenden, Zurücksetzen nach der Mail
		expect(unbekannt).toEqual(["At least one of text or html must be provided", "Failed to reset: 451 4.3.0 try later", "Invalid CRAM-MD5 challenge: 451 4.3.0 try later", "WorkerMailer is shutting down"]);
	});
});

describe("scrubAddresses", () => {
	it("entfernt Adressen in allen Schreibweisen", () => {
		expect(scrubAddresses("an <a.b@c.de>, foo@bar.com; (x@y.org)")).toBe("an <…>, …@…; (…@…)");
	});
});

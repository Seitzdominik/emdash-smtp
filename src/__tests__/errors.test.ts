import { describe, expect, it } from "vitest";
import { classifySmtpError, scrubAddresses, SmtpError } from "../engine/errors";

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

describe("scrubAddresses", () => {
	it("entfernt Adressen in allen Schreibweisen", () => {
		expect(scrubAddresses("an <a.b@c.de>, foo@bar.com; (x@y.org)")).toBe("an <…>, …@…; (…@…)");
	});
});

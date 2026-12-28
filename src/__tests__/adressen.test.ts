/** Audit Fund 6 (0.6.5): Adressen mit Apostroph (O'Neil) gehen durch, Kopfzeilen und SMTP-Befehle bleiben dicht. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { isEmail } from "../engine/config";
import { classifySmtpError, scrubAddresses } from "../engine/errors";
import { checkMessage, createSession } from "../engine/transport";
import { server } from "./smtp-server";

vi.mock("cloudflare:sockets", () => import("./smtp-server"));

const CFG = { host: "smtp.example.com", port: 465, user: "u@example.com", pass: "pw", from: "shop@example.com", fromName: "Shop", replyTo: "" };
const ONEIL = "o'neil@example.com";
beforeEach(() => server.reset());

describe("Adressprüfung", () => {
	it("erlaubt vor dem @ alle Zeichen aus RFC 5321", () => {
		for (const c of "!#$%&'*+-/=?^_`{|}~.") expect(isEmail(`a${c}b@example.com`), c).toBe(true);
		for (const a of [ONEIL, "d'angelo+shop@example.co.uk", "müller@example.com"]) expect(isEmail(a), a).toBe(true);
	});

	it("verbietet alles, was aus Kopfzeile oder Befehl ausbrechen könnte", () => {
		for (const c of ["\r", "\n", "\r\n", "\t", "\0", "\u007f", "\u2028", " ", "<", ">", ",", ";", ":", '"', "(", ")", "@"]) {
			for (const a of [`a${c}b@example.com`, `${c}a@example.com`, `a@exa${c}mple.com`, `a@example.com${c}`]) expect(isEmail(a), JSON.stringify(a)).toBe(false);
		}
		for (const a of ["a@exam'ple.com", "a@example", "@example.com", "", `${"a".repeat(250)}@example.com`]) expect(isEmail(a), a).toBe(false);
	});

	it("gilt für Empfänger, Kopie und Antwort-Adresse", () => {
		const mail = { subject: "x", text: "x" };
		expect(checkMessage({ ...mail, to: ONEIL, cc: ONEIL, replyTo: ONEIL })).toEqual({ to: [ONEIL], cc: [ONEIL] });
		for (const bad of ["a'\r\nBcc: b@example.com", "a'>\r\nDATA@example.com", "a',b@example.com"]) {
			expect(() => checkMessage({ ...mail, to: bad })).toThrow(/ungültig/);
			expect(() => checkMessage({ ...mail, to: ONEIL, replyTo: bad })).toThrow(/ungültig/);
		}
	});
});

describe("Versand mit dem echten worker-mailer", () => {
	it("Apostroph steht unverändert in Befehl und Kopfzeilen, sonst nichts Zusätzliches", async () => {
		const s = createSession(CFG);
		await s.send({ to: ONEIL, cc: "d'angelo@example.com", replyTo: "o'hara@example.com", subject: "Deine Bestellung", text: "Hallo" });
		await s.close();
		expect(server.commands.filter((c) => /^(MAIL|RCPT|DATA)/.test(c))).toEqual(["MAIL FROM: <shop@example.com>", "RCPT TO: <o'neil@example.com>", "RCPT TO: <d'angelo@example.com>", "DATA"]);
		const head = server.mails[0]!.split("\r\n\r\n")[0]!.split("\r\n");
		expect(head).toContain("To: o'neil@example.com");
		expect(head).toContain("CC: d'angelo@example.com");
		expect(head).toContain("Reply-To: o'hara@example.com");
		expect(head.map((l) => l.split(":")[0]).sort()).toEqual(["CC", "Content-Type", "Date", "From", "MIME-Version", "Message-ID", "Reply-To", "Subject", "To"]);
	});

	it("lehnt der Server die Adresse ab, steht sie nicht im Log und nicht im Fehler", async () => {
		server.replies.RCPT = `550 5.1.1 o'neil@example.com unbekannt ('o'neil@example.com')`;
		const lines: unknown[] = [];
		const log = { info: (...a: unknown[]) => lines.push(a), warn: (...a: unknown[]) => lines.push(a) };
		const s = createSession(CFG, { log });
		const error = await s.send({ to: ONEIL, subject: "x", text: "x" }).catch((e) => e);
		await s.close();
		expect(error).toMatchObject({ kind: "recipient" });
		for (const text of [JSON.stringify(lines), error.message, error.detail]) expect(text).not.toMatch(/neil|example\.com/);
	});
});

describe("Adressen aus Texten entfernen", () => {
	it("auch der Teil vor dem Apostroph verschwindet", () => {
		expect(scrubAddresses("an o'neil@example.com, <o'neil@example.com>")).toBe("an …@…, <…>");
		expect(classifySmtpError(new Error("Failed to send DATA: 550 o'neil@example.com")).detail).toBe("550 …@…");
	});
});

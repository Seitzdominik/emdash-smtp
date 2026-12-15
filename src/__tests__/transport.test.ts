import { describe, expect, it } from "vitest";
import type { SmtpConfig } from "../engine/config";
import { SmtpError } from "../engine/errors";
import { checkMessage, createSession, type Mailer } from "../engine/transport";
import { sendMail, smtpStatus, withSmtpSession } from "../server";
import { buildStored } from "../engine/config";
import { KEY, memoryEnv } from "./helpers";

const CFG: SmtpConfig = { host: "smtp.example.com", port: 587, user: "u@example.com", pass: "pw", from: "absender@example.com", fromName: "Firma", replyTo: "antwort@example.com" };

function fakeMailer() {
	const sent: Parameters<Mailer["send"]>[0][] = [];
	let connects = 0;
	let closes = 0;
	let failNext: Error | null = null;
	const connect = async () => {
		connects++;
		return {
			async send(o: Parameters<Mailer["send"]>[0]) {
				if (failNext) {
					const e = failNext;
					failNext = null;
					throw e;
				}
				sent.push(o);
			},
			async close() {
				closes++;
			},
		} satisfies Mailer;
	};
	return {
		connect,
		sent,
		get connects() {
			return connects;
		},
		get closes() {
			return closes;
		},
		fail(e: Error) {
			failNext = e;
		},
	};
}

function memLog() {
	const lines: Array<{ message: string; data?: Record<string, unknown> }> = [];
	return { lines, info: (message: string, data?: Record<string, unknown>) => lines.push({ message, data }), warn: (message: string, data?: Record<string, unknown>) => lines.push({ message, data }) };
}

describe("Sitzung", () => {
	it("mehrere Mails über eine Verbindung, danach geschlossen", async () => {
		const f = fakeMailer();
		const s = createSession(CFG, { connect: f.connect });
		const a = await s.send({ to: "a@example.com", subject: "A", text: "a" });
		const b = await s.send({ to: ["b@example.com", "c@example.com"], cc: "d@example.com", subject: "B", text: "b", replyTo: "r@example.com" });
		await s.close();
		expect(f.connects).toBe(1);
		expect(f.closes).toBe(1);
		expect(a.reused).toBe(false);
		expect(b).toMatchObject({ reused: true, connectMs: 0 });
		expect(f.sent[0]).toMatchObject({ from: { email: "absender@example.com", name: "Firma" }, to: ["a@example.com"], reply: "antwort@example.com" });
		expect(f.sent[1]).toMatchObject({ to: ["b@example.com", "c@example.com"], cc: ["d@example.com"], reply: "r@example.com" });
	});

	it("Anhänge als Base64, Bytes und ArrayBuffer", async () => {
		const f = fakeMailer();
		const s = createSession(CFG, { connect: f.connect });
		const bytes = new TextEncoder().encode("%PDF-1.7 Hallo");
		await s.send({
			to: "a@example.com",
			subject: "Rechnung",
			text: "anbei",
			attachments: [
				{ filename: "Rechnung.pdf", content: bytes, mimeType: "application/pdf" },
				{ filename: "b.txt", content: bytes.buffer as ArrayBuffer },
				{ filename: "c.txt", content: "SGFsbG8=" },
			],
		});
		await s.close();
		const att = f.sent[0]!.attachments!;
		expect(att[0]).toEqual({ filename: "Rechnung.pdf", content: btoa("%PDF-1.7 Hallo"), mimeType: "application/pdf" });
		expect(att[1]!.content).toBe(btoa("%PDF-1.7 Hallo"));
		expect(att[2]!.content).toBe("SGFsbG8=");
	});

	it("nach einem Fehler neue Verbindung; Fehler übersetzt; Log ohne Adressen", async () => {
		const f = fakeMailer();
		const log = memLog();
		const s = createSession(CFG, { connect: f.connect, log });
		f.fail(new Error("Invalid RCPT TO: <weg@example.com> 550 5.1.1 <weg@example.com>: User unknown"));
		await expect(s.send({ to: "weg@example.com", subject: "x", text: "x" })).rejects.toMatchObject({ kind: "recipient" });
		await s.send({ to: "ok@example.com", subject: "y", text: "y" });
		await s.close();
		expect(f.connects).toBe(2);
		const text = JSON.stringify(log.lines);
		expect(text).not.toMatch(/@example\.com/);
		expect(log.lines.map((l) => l.message)).toEqual(["SMTP-Versand fehlgeschlagen", "Mail per SMTP verschickt"]);
		expect(log.lines[1]!.data).toMatchObject({ recipients: 1, attachments: 0, reused: false });
		expect(typeof log.lines[1]!.data!.connectMs).toBe("number");
		expect(typeof log.lines[1]!.data!.sendMs).toBe("number");
	});

	it("Mails laufen nacheinander, auch wenn gleichzeitig verschickt", async () => {
		const f = fakeMailer();
		const s = createSession(CFG, { connect: f.connect });
		await Promise.all([1, 2, 3].map((i) => s.send({ to: `n${i}@example.com`, subject: String(i), text: "x" })));
		await s.close();
		expect(f.connects).toBe(1);
		expect(f.sent.map((m) => m.subject)).toEqual(["1", "2", "3"]);
	});

	it("Zeitgrenze je Mail: hängender Server endet mit verständlicher Meldung, nächste Mail verbindet neu", async () => {
		let connects = 0;
		let hang = true;
		const connect = async () => {
			connects++;
			return {
				send: () => (hang ? new Promise<void>(() => {}) : Promise.resolve()),
				close: () => new Promise<void>(() => {}), // auch das Schließen hängt
			} satisfies Mailer;
		};
		const s = createSession(CFG, { connect, deadlineMs: 50 });
		const t0 = Date.now();
		await expect(s.send({ to: "a@example.com", subject: "x", text: "x" })).rejects.toMatchObject({ kind: "connection", detail: "Zeitüberschreitung nach 0 s" });
		expect(Date.now() - t0).toBeLessThan(1500);
		hang = false;
		await s.send({ to: "a@example.com", subject: "y", text: "y" });
		expect(connects).toBe(2);
	});

	it("geschlossene Sitzung nimmt nichts mehr an", async () => {
		const s = createSession(CFG, { connect: fakeMailer().connect });
		await s.close();
		await expect(s.send({ to: "a@example.com", subject: "x", text: "x" })).rejects.toBeInstanceOf(SmtpError);
	});
});

describe("checkMessage", () => {
	const ok = { to: "a@example.com", subject: "x", text: "x" };
	it("prüft Empfänger, Betreff, Anhänge", () => {
		expect(() => checkMessage({ ...ok, to: [] })).toThrow(/keinen Empfänger/);
		expect(() => checkMessage({ ...ok, to: "kaputt" })).toThrow(/ungültig/);
		expect(() => checkMessage({ ...ok, subject: "a\r\nBcc: x@y.de" })).toThrow(/Zeilenumbruch/);
		expect(() => checkMessage({ ...ok, attachments: [{ filename: "../a", content: "" }] })).toThrow(/Dateinamen/);
		expect(() => checkMessage({ ...ok, attachments: [{ filename: "gross.bin", content: new Uint8Array(26 * 1024 * 1024) }] })).toThrow(/25 MB/);
		expect(checkMessage(ok)).toEqual({ to: ["a@example.com"], cc: [] });
	});
});

describe("emdash-smtp/server", () => {
	it("sendMail mit gespeicherten Admin-Angaben", async () => {
		const env = memoryEnv({ EMDASH_ENCRYPTION_KEY: KEY });
		const built = await buildStored({ host: "smtp.ionos.de", port: 465, user: "info@example.com", password: "pw", from: "", fromName: "", replyTo: "" }, null, { env, now: () => new Date(), by: null });
		if (!built.ok) throw new Error("build");
		const f = fakeMailer();
		const timing = await sendMail({ to: "k@example.com", subject: "s", text: "t" }, { stored: built.stored, env, connect: f.connect, log: null });
		expect(timing.reused).toBe(false);
		expect(f.sent).toHaveLength(1);
		expect(f.closes).toBe(1);
	});

	it("withSmtpSession teilt die Verbindung und schließt auch bei Fehler", async () => {
		const env = memoryEnv({ SMTP_HOST: "smtp.secret.de", SMTP_USER: "s@example.com", SMTP_PASS: "x" });
		const f = fakeMailer();
		await expect(
			withSmtpSession(
				async (smtp) => {
					await smtp.send({ to: "a@example.com", subject: "1", text: "x" });
					await smtp.send({ to: "b@example.com", subject: "2", text: "x" });
					throw new Error("Aufgabe kaputt");
				},
				{ stored: null, env, connect: f.connect, log: null },
			),
		).rejects.toThrow("Aufgabe kaputt");
		expect(f.connects).toBe(1);
		expect(f.closes).toBe(1);
		expect(f.sent).toHaveLength(2);
	});

	it("nicht eingerichtet: SmtpError config; smtpStatus ohne Verbindung", async () => {
		const env = memoryEnv({});
		await expect(sendMail({ to: "a@example.com", subject: "s", text: "t" }, { stored: null, env, log: null })).rejects.toMatchObject({ kind: "config" });
		expect(await smtpStatus({ stored: null, env })).toEqual({ ready: false, source: null, problem: null });
		expect(await smtpStatus({ stored: null, env: memoryEnv({ SMTP_HOST: "h.de", SMTP_USER: "u", SMTP_PASS: "p" }) })).toEqual({ ready: true, source: "secrets", problem: null });
	});
});

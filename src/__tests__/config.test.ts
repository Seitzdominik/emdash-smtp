import { describe, expect, it } from "vitest";
import { adminView, asStored, buildStored, normalizeInput, passwordState, resolveConfig, secretsView, type StoredSmtp } from "../engine/config";
import { KEY, memoryEnv } from "./helpers";

const NOW = new Date("2026-12-15T10:00:00Z");
const deps = (env: Record<string, string | undefined> = { EMDASH_ENCRYPTION_KEY: KEY }) => ({ env: memoryEnv(env), now: () => NOW, by: "admin@example.com" });
const INPUT = { host: "smtp.ionos.de", port: 465, user: "info@example.com", password: "geheim-123", from: "", fromName: "Beispiel GmbH", replyTo: "" };

async function saved(input: Record<string, unknown> = INPUT, previous: StoredSmtp | null = null, env?: Record<string, string | undefined>) {
	const r = await buildStored(input, previous, deps(env));
	if (!r.ok) throw new Error(JSON.stringify(r));
	return r;
}

describe("normalizeInput", () => {
	it("bereinigt und prüft", () => {
		const { input, issues } = normalizeInput({ ...INPUT, host: " SMTP.IONOS.DE. ", port: "587", from: " Info@Example.com " });
		expect(issues).toEqual([]);
		expect(input.host).toBe("smtp.ionos.de");
		expect(input.port).toBe(587);
		expect(input.from).toBe("info@example.com");
	});

	it("meldet Fehler je Feld", () => {
		const { issues } = normalizeInput({ host: "https://smtp.x.de", port: 25, user: "", from: "kaputt", replyTo: "a@", fromName: "a\nb" });
		expect(issues.map((i) => i.field).sort()).toEqual(["from", "fromName", "host", "port", "replyTo", "user"].sort());
		expect(normalizeInput({ ...INPUT, user: "nutzer", from: "" }).issues.map((i) => i.field)).toEqual(["from"]);
		expect(normalizeInput({ ...INPUT, password: "a\r\nb" }).issues.map((i) => i.field)).toEqual(["password"]);
	});
});

describe("buildStored", () => {
	it("verschlüsselt das Passwort, Klartext steht nirgends", async () => {
		const r = await saved();
		expect(r.stored.password).toMatch(/^v1\./);
		expect(JSON.stringify(r.stored)).not.toContain("geheim-123");
		expect(r.stored.updatedBy).toBe("admin@example.com");
		expect(r.changed).toContain("password");
	});

	it("ohne neues Passwort bleibt das alte; Änderungen werden als Feldnamen gemeldet", async () => {
		const first = await saved();
		const second = await saved({ ...INPUT, password: "", fromName: "Neu" }, first.stored);
		expect(second.stored.password).toBe(first.stored.password);
		expect(second.changed).toEqual(["fromName"]);
	});

	it("Server oder Benutzer geändert: Passwort muss neu eingetragen werden (S-3, nicht umgeschlüsselt)", async () => {
		const first = await saved();
		expect(await buildStored({ ...INPUT, host: "smtp.angreifer.example", password: "" }, first.stored, deps())).toMatchObject({ ok: false, error: "PASSWORD_REQUIRED" });
		expect(await buildStored({ ...INPUT, user: "andere@example.com", password: "" }, first.stored, deps())).toMatchObject({ ok: false, error: "PASSWORD_REQUIRED" });
		// Port allein ändern behält das Passwort
		const port = await saved({ ...INPUT, port: 587, password: "" }, first.stored);
		expect(port.stored.password).toBe(first.stored.password);
		// mit neuem Passwort geht es
		const second = await saved({ ...INPUT, host: "smtp.strato.de", password: "neu-456" }, first.stored);
		const r = await resolveConfig(second.stored, memoryEnv({ EMDASH_ENCRYPTION_KEY: KEY }));
		expect(r.config?.pass).toBe("neu-456");
		expect(r.config?.host).toBe("smtp.strato.de");
	});

	it("verlangt beim ersten Speichern ein Passwort und EMDASH_ENCRYPTION_KEY", async () => {
		expect(await buildStored({ ...INPUT, password: "" }, null, deps())).toMatchObject({ ok: false, error: "PASSWORD_REQUIRED" });
		expect(await buildStored(INPUT, null, deps({}))).toMatchObject({ ok: false, error: "NO_ENCRYPTION_KEY" });
	});

	it("unlesbares altes Passwort wird nicht still weitergetragen", async () => {
		const first = await saved();
		const other = { EMDASH_ENCRYPTION_KEY: `${KEY}-neu` };
		expect(await buildStored({ ...INPUT, password: "" }, first.stored, deps(other))).toMatchObject({ ok: false, error: "PASSWORD_UNREADABLE" });
		expect(await buildStored({ ...INPUT, host: "smtp.strato.de", password: "" }, first.stored, deps(other))).toMatchObject({ ok: false, error: "PASSWORD_REQUIRED" });
		expect((await buildStored(INPUT, first.stored, deps(other))).ok).toBe(true);
	});
});

describe("resolveConfig", () => {
	const SECRETS = { SMTP_HOST: "smtp.secret.de", SMTP_USER: "s@example.com", SMTP_PASS: "secret-pass", SMTP_FROM_NAME: "Secret" };

	it("ohne Admin-Eintrag: Secrets", async () => {
		const r = await resolveConfig(null, memoryEnv(SECRETS));
		expect(r).toMatchObject({ source: "secrets", problem: null });
		expect(r.config).toMatchObject({ host: "smtp.secret.de", port: 465, from: "s@example.com", fromName: "Secret", pass: "secret-pass" });
	});

	it("unvollständige Secrets: nichts", async () => {
		expect(await resolveConfig(null, memoryEnv({ SMTP_HOST: "x.de", SMTP_USER: "u" }))).toEqual({ source: null, config: null, problem: null });
	});

	it("Admin vor Secrets, nie gemischt", async () => {
		const { stored } = await saved();
		const r = await resolveConfig(stored, memoryEnv({ ...SECRETS, EMDASH_ENCRYPTION_KEY: KEY }));
		expect(r.source).toBe("admin");
		expect(r.config).toEqual({ host: "smtp.ionos.de", port: 465, user: "info@example.com", pass: "geheim-123", from: "info@example.com", fromName: "Beispiel GmbH", replyTo: "" });
	});

	it("Admin-Passwort nicht lesbar: kein Rückfall auf die Secrets", async () => {
		const { stored } = await saved();
		expect(await resolveConfig(stored, memoryEnv({ ...SECRETS, EMDASH_ENCRYPTION_KEY: `${KEY}-neu` }))).toEqual({ source: "admin", config: null, problem: "password_unreadable" });
		expect(await resolveConfig(stored, memoryEnv(SECRETS))).toEqual({ source: "admin", config: null, problem: "no_encryption_key" });
	});

	it("Host in der Datenbank umgebogen: Passwort nicht lesbar", async () => {
		const { stored } = await saved();
		const tampered = { ...stored, host: "evil.example.net" };
		expect((await resolveConfig(tampered, memoryEnv({ EMDASH_ENCRYPTION_KEY: KEY }))).problem).toBe("password_unreadable");
	});
});

describe("Sicht für den Admin", () => {
	it("nur Zustand des Passworts", async () => {
		const { stored } = await saved();
		expect(await passwordState(stored, memoryEnv({ EMDASH_ENCRYPTION_KEY: KEY }))).toBe("set");
		expect(await passwordState(stored, memoryEnv({ EMDASH_ENCRYPTION_KEY: "anderer-schluessel-1234567890" }))).toBe("unreadable");
		expect(await passwordState(null, memoryEnv({}))).toBe("unset");
		const view = await adminView(stored, memoryEnv({ EMDASH_ENCRYPTION_KEY: KEY }));
		expect(view?.password).toBe("set");
		expect(JSON.stringify(view)).not.toContain(stored.password!);
	});

	it("Secrets: Passwort nur als gesetzt", async () => {
		const v = await secretsView(memoryEnv({ SMTP_HOST: "h.de", SMTP_USER: "u@h.de", SMTP_PASS: "pw-secret-xyz" }));
		expect(v.complete).toBe(true);
		expect(v.present.SMTP_PASS).toBe(true);
		expect(JSON.stringify(v)).not.toContain("pw-secret-xyz");
	});

	it("asStored verwirft kaputte Einträge und unbekannte Passwortformate", () => {
		expect(asStored(null)).toBeNull();
		expect(asStored({ v: 2 })).toBeNull();
		expect(asStored({ v: 1, host: "h", user: "u", password: "klartext" })?.password).toBeNull();
	});
});

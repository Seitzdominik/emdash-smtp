/**
 * Schlüsselliste EMDASH_ENCRYPTION_KEY (0.5.7, mit emdash-secrets 0.2.0): Abmeldelinks und SMTP-Passwort überstehen
 * einen Schlüsselwechsel wie in EmDash. Nichts wird still neu verschlüsselt.
 */
import { describe, expect, it } from "vitest";
import { dashboardStatus } from "../admin/sections/status";
import { buildStored, passwordOnOldKey, resolveConfig } from "../engine/config";
import { addressHash, unsubscribeToken, verifyUnsubscribeToken } from "../queue/optout";
import { KEY, memoryEnv } from "./helpers";

/** Signatur wie bis 0.5.6: HKDF über den ganzen Wert von EMDASH_ENCRYPTION_KEY */
async function legacySign(secret: string, hash: string): Promise<string> {
	const enc = new TextEncoder();
	const ikm = await crypto.subtle.importKey("raw", enc.encode(secret), "HKDF", false, ["deriveBits"]);
	const bits = await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: enc.encode("emdash-smtp"), info: enc.encode("unsubscribe:hmac") }, ikm, 256);
	const key = await crypto.subtle.importKey("raw", bits, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
	const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`optout:${hash}`))).slice(0, 16);
	return btoa(String.fromCharCode(...sig)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const NEU = "emdash_enc_v1_NEUneuNEUneuNEUneuNEUneuNEUneuNEUneuNEUneuN";
const TO = "kundin@example.org";
const INPUT = { host: "smtp.ionos.de", port: 465, user: "info@example.com", password: "geheim-123", from: "", fromName: "", replyTo: "" };
const deps = (key: string) => ({ env: memoryEnv({ EMDASH_ENCRYPTION_KEY: key }), now: () => new Date("2026-12-21T10:00:00Z"), by: "admin@example.com" });

describe("Abmeldelinks nach Schlüsselwechsel", () => {
	it("alter Link (Einzelschlüssel) bleibt gültig, solange der alte Schlüssel in der Liste steht", async () => {
		const alt = await unsubscribeToken(TO, KEY);
		const hash = await addressHash(TO);
		// Einzelschlüssel: gleiche Signatur wie bis 0.5.6 (Links in verschickten Mails)
		expect(alt).toBe(`${hash}.${await legacySign(KEY, hash)}`);
		expect(await verifyUnsubscribeToken(alt, `${NEU},${KEY}`)).toBe(hash);
		expect(await verifyUnsubscribeToken(alt, ` ${KEY} , ${NEU}`)).toBe(hash);
		// ohne den alten Schlüssel ungültig (laut 400 in der Route, kein Eintrag)
		expect(await verifyUnsubscribeToken(alt, NEU)).toBeNull();
	});

	it("neue Links werden mit dem ersten Schlüssel signiert", async () => {
		const neu = await unsubscribeToken(TO, `${NEU},${KEY}`);
		expect(neu).toBe(await unsubscribeToken(TO, NEU));
		expect(await verifyUnsubscribeToken(neu, KEY)).toBeNull();
	});

	it("schon früher gesetzte Komma-Liste: Links von damals (ganzer Text als Schlüssel) bleiben gültig", async () => {
		const raw = `${KEY},${NEU}`;
		const hash = await addressHash(TO);
		const damals = `${hash}.${await legacySign(raw, hash)}`; // so hat 0.5.6 signiert
		expect(await verifyUnsubscribeToken(damals, raw)).toBe(hash);
		expect(await verifyUnsubscribeToken(damals, KEY)).toBeNull();
	});

	it("kaputte Liste scheitert laut", async () => {
		await expect(unsubscribeToken(TO, `${NEU},kurz`)).rejects.toThrow(/Eintrag 2/);
	});
});

describe("SMTP-Passwort nach Schlüsselwechsel", () => {
	it("bleibt lesbar, wird beim Speichern ohne neues Passwort nicht umgeschlüsselt, Hinweis „alter Schlüssel“", async () => {
		const first = await buildStored(INPUT, null, deps(KEY));
		if (!first.ok) throw new Error("speichern");
		const env = memoryEnv({ EMDASH_ENCRYPTION_KEY: `${NEU},${KEY}` });
		expect((await resolveConfig(first.stored, env)).config?.pass).toBe("geheim-123");
		expect(await passwordOnOldKey(first.stored, env)).toBe(true);
		const kept = await buildStored({ ...INPUT, password: "", fromName: "Neu" }, first.stored, deps(`${NEU},${KEY}`));
		if (!kept.ok) throw new Error("speichern");
		expect(kept.stored.password).toBe(first.stored.password);
		// neu eingetragen → mit dem ersten Schlüssel
		const fresh = await buildStored(INPUT, first.stored, deps(`${NEU},${KEY}`));
		if (!fresh.ok) throw new Error("speichern");
		expect(await passwordOnOldKey(fresh.stored, env)).toBe(false);
		expect((await resolveConfig(fresh.stored, memoryEnv({ EMDASH_ENCRYPTION_KEY: NEU }))).config?.pass).toBe("geheim-123");
	});

	it("alter Schlüssel aus der Liste entfernt: nicht lesbar, gespeicherter Wert bleibt unverändert", async () => {
		const first = await buildStored(INPUT, null, deps(KEY));
		if (!first.ok) throw new Error("speichern");
		expect(await resolveConfig(first.stored, memoryEnv({ EMDASH_ENCRYPTION_KEY: NEU }))).toMatchObject({ config: null, problem: "password_unreadable" });
		expect(await buildStored({ ...INPUT, password: "" }, first.stored, deps(NEU))).toMatchObject({ ok: false, error: "PASSWORD_UNREADABLE" });
		expect((await resolveConfig(first.stored, memoryEnv({ EMDASH_ENCRYPTION_KEY: `${NEU},${KEY}` }))).config?.pass).toBe("geheim-123");
	});
});

describe("Hinweise im Dashboard (Admins)", () => {
	const base = { isAdmin: true, queue: { geplant: 0, fehlgeschlagen: 0, pruefen: 0, widersprochen: 0 }, stats: null, werbung: null, lastTest: null };
	const setup = (patch: object) => ({ ready: true, source: "admin", problem: null, encryptionReady: true, key: { state: "ok", count: 1, freeFormat: false, message: null }, passwordOldKey: false, ...patch });
	const run = (patch: object, isAdmin = true) => dashboardStatus({ ...base, isAdmin, setup: setup(patch) } as never, { pluginId: "smtp-mailer" }).map((s) => `${s.tone}:${s.title}`);

	it("ungültige Liste rot, zu kurz und freies Format gelb, Passwort mit altem Schlüssel gelb", () => {
		expect(run({ key: { state: "invalid", count: 0, freeFormat: false, message: "Eintrag 2 der Liste ist zu kurz." } })).toContain("error:EMDASH_ENCRYPTION_KEY ist ungültig");
		expect(run({ key: { state: "short", count: 0, freeFormat: false, message: "zu kurz" } })).toContain("warn:Schlüssel zu kurz, bitte rotieren");
		expect(run({ key: { state: "ok", count: 1, freeFormat: true, message: "Format" } })).toContain("warn:Schlüssel nicht im EmDash-Format");
		expect(run({ passwordOldKey: true })).toContain("warn:SMTP-Passwort mit altem Schlüssel verschlüsselt");
		expect(run({})).toEqual(["ok:Versand läuft"]);
	});

	it("Redakteur:innen sehen keine Schlüsselhinweise", () => {
		expect(run({ key: null, passwordOldKey: null }, false)).toEqual(["ok:Versand läuft"]);
	});
});

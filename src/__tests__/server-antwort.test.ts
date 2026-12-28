/** 0.6.5: Die technische Antwort des Mailservers (`detail`) sehen nur Admins im Browser, nicht Redaktion und KI. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPlugin } from "../plugin";
import { registerManifests, registerTriggers } from "../templates/registry";
import { ORDER } from "./fixtures";
import { fakeCtx, KEY, withProcessEnv } from "./helpers";
import { server } from "./smtp-server";

vi.mock("cloudflare:sockets", () => import("./smtp-server"));

const routes = (createPlugin() as unknown as { routes: Record<string, { handler: (ctx: never) => Promise<Record<string, unknown>> }> }).routes;
const MAIL = { id: "pm_antwort01", titel: "Tipps", ausloeser: "commerce.purchase", tage: 0, aktiv: true, du: { betreff: "Tipps", vorschau: "", bloecke: [{ type: "text", content: [{ text: "Hallo" }] }] } };
const PATHS: [string, Record<string, unknown>][] = [
	["mails/test", { id: ORDER.id, anrede: "du" }],
	["mails/product-test", { template: ORDER.id, anrede: "du" }],
	["mails/productmail-test", { mail: MAIL, anrede: "du" }],
];

let restore: () => void;
beforeEach(() => {
	server.reset();
	server.replies.AUTH = "535 5.7.8 konto-intern auf mx7.intern abgelehnt";
	restore = withProcessEnv({ EMDASH_ENCRYPTION_KEY: KEY, SMTP_HOST: "smtp.example.org", SMTP_PORT: "465", SMTP_USER: "u@example.org", SMTP_PASS: "test" });
	registerManifests([ORDER]);
	registerTriggers([{ id: "commerce.purchase", plugin: "commerce", titel: "Nach dem Kauf", variablen: [{ name: "kunde.vorname", beschreibung: "Vorname", beispiel: "Kim" }] }]);
});
afterEach(() => restore());

describe.each(PATHS)("%s", (path, input) => {
	const run = (options: { role: number; token?: boolean }) => routes[path]!.handler(fakeCtx({ ...options, input }).ctx as never);

	it("Admin im Browser sieht die Antwort", async () => {
		expect(await run({ role: 50 })).toMatchObject({ ok: false, error: "SEND_FAILED", kind: "auth", detail: expect.stringContaining("mx7.intern") });
	});

	it.each([{ role: 40 }, { role: 50, token: true }, { role: 40, token: true }])("ohne Antwort, aber mit verständlicher Meldung oder gesperrt: %o", async (who) => {
		// Die Testmail einer Produktmail geht mit Token gar nicht
		const r = await run(who).catch((e: Error) => ({ ok: false, message: e.message }));
		expect(r.ok).toBe(false);
		expect(JSON.stringify(r)).not.toMatch(/intern|535|detail/);
		if (!who.token) expect(r).toMatchObject({ kind: "auth", message: expect.stringContaining("Anmeldung fehlgeschlagen") });
	});
});

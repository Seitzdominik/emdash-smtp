/**
 * Sichtprüfung des Layouts mit Mailgun Inspect (Email on Acid).
 *
 *   INSPECT_OUT=/pfad/zum/ordner npx vitest run --config scripts/inspect/vitest.config.ts
 *
 * Der API-Schlüssel kommt aus dem macOS-Schlüsselbund (Dienst „mailgun-inspect“, Konto „api“) und wird nie
 * ausgegeben. Rendert die Prüfmails mit dem echten Renderer, legt je Mail einen Test an, wartet auf die
 * Screenshots und speichert sie samt Ergebnissen der Code- und Barrierefreiheitsprüfung in INSPECT_OUT.
 *
 * Optionen (Umgebung):
 *   INSPECT_CLIENTS  Komma-Liste von Client-IDs (sonst die Standardauswahl unten)
 *   INSPECT_ONLY     Komma-Liste von Prüfmail-Namen (sonst alle)
 *   INSPECT_DRY=1    nur rendern, nichts hochladen
 *   INSPECT_REGION   "us" (Standard) oder "eu"
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { it } from "vitest";
import { FIXTURES } from "./fixtures";

const OUT = process.env.INSPECT_OUT ?? "";
const BASE = process.env.INSPECT_REGION === "eu" ? "https://api.eu.mailgun.net" : "https://api.mailgun.net";

/** Auswahl nach PLAN: Outlook klassisch und neu, Outlook.com, Gmail Web/App, Apple Mail, iPhone, GMX, web.de, t-online */
export const DEFAULT_CLIENTS = [
	"outlook16_win10",
	"outlook2021_win11_lm_dt",
	"outlook2021_win11_dm_dt",
	"olk_win_lm_dt",
	"olk_win_dm_dt",
	"outlookcom-lm_chrcurrent_win10",
	"outlookcom-dm_chrcurrent_win10",
	"gmailcom-lm_chrcurrent_win10",
	"gmailcom-dm_chrcurrent_win10",
	"android15_gmailapp_pixel9_lm",
	"android15_gmailapp_pixel9_dm",
	"applemail16",
	"applemail16_dm",
	"iphone15_17",
	"iphone15_17_dm",
	"gmxnet-lm_chrcurrent_win10",
	"webde-lm_chrcurrent_win10",
	"tonlinede-lm_chrcurrent_win10",
];

function authHeader(): string {
	const key = execFileSync("security", ["find-generic-password", "-s", "mailgun-inspect", "-a", "api", "-w"], { encoding: "utf8" }).trim();
	return `Basic ${Buffer.from(`api:${key}`).toString("base64")}`;
}

async function api<T>(auth: string, method: string, path: string, body?: unknown): Promise<T> {
	const res = await fetch(`${BASE}${path}`, {
		method,
		headers: { Authorization: auth, "Content-Type": "application/json", Accept: "application/json" },
		body: body === undefined ? undefined : JSON.stringify(body),
	});
	const text = await res.text();
	if (!res.ok) throw new Error(`${method} ${path}: HTTP ${res.status} ${text.slice(0, 300)}`);
	return (text ? JSON.parse(text) : {}) as T;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

it("Sichtprüfung", async () => {
	if (!OUT) throw new Error("INSPECT_OUT fehlt");
	mkdirSync(OUT, { recursive: true });
	const clients = process.env.INSPECT_CLIENTS ? process.env.INSPECT_CLIENTS.split(",") : DEFAULT_CLIENTS;
	const only = process.env.INSPECT_ONLY?.split(",");
	const fixtures = FIXTURES.filter((f) => !only || only.includes(f.name));

	const rendered = [];
	for (const f of fixtures) {
		const r = await f.render();
		writeFileSync(join(OUT, `${f.name}.html`), r.html);
		writeFileSync(join(OUT, `${f.name}.txt`), `${r.subject}\n${r.preheader}\n\n${r.text}`);
		rendered.push({ name: f.name, ...r, bytes: Buffer.byteLength(r.html) });
		console.log(`gerendert ${f.name}: ${Buffer.byteLength(r.html)} Bytes, ${r.layoutVersion}`);
	}
	if (process.env.INSPECT_DRY) return;

	const auth = authHeader();
	const tests: { name: string; id: string }[] = [];
	for (const r of rendered) {
		const created = await api<{ id: string; warnings?: { name: string; message: string }[] }>(auth, "POST", "/v2/preview/tests", {
			subject: `[${r.layoutVersion}] ${r.name}: ${r.subject}`,
			html: r.html,
			clients,
			image_blocking: false,
			content_checking: { accessibility: true, code_analysis: true, image_validation: false, link_validation: false },
		});
		tests.push({ name: r.name, id: created.id });
		console.log(`Test ${r.name}: ${created.id}${created.warnings?.length ? ` Warnungen: ${JSON.stringify(created.warnings)}` : ""}`);
	}
	writeFileSync(join(OUT, "tests.json"), JSON.stringify(tests, null, 2));

	for (const t of tests) {
		const deadline = Date.now() + 15 * 60_000;
		let info: { completed: string[]; processing: string[]; bounced: string[]; content_checking?: unknown } = { completed: [], processing: clients, bounced: [] };
		while (Date.now() < deadline) {
			info = await api(auth, "GET", `/v2/preview/tests/${t.id}`);
			if (!info.processing?.length) break;
			await sleep(15_000);
		}
		writeFileSync(join(OUT, `${t.name}.info.json`), JSON.stringify(info, null, 2));
		const results = await api<Record<string, { status: string; screenshots?: Record<string, string>; displayname?: string; os?: string }>>(auth, "GET", `/v1/preview/tests/${t.id}/results`);
		writeFileSync(join(OUT, `${t.name}.results.json`), JSON.stringify(results, null, 2));
		const dir = join(OUT, t.name);
		mkdirSync(dir, { recursive: true });
		for (const [client, r] of Object.entries(results)) {
			const url = r.screenshots?.default;
			if (!url) {
				console.log(`${t.name} ${client}: ${r.status} (kein Screenshot)`);
				continue;
			}
			let res = await fetch(url);
			if (!res.ok) res = await fetch(url, { headers: { Authorization: auth } });
			if (!res.ok) {
				console.log(`${t.name} ${client}: Screenshot HTTP ${res.status}`);
				continue;
			}
			const type = res.headers.get("content-type") ?? "";
			const ext = type.includes("png") ? "png" : "jpg";
			writeFileSync(join(dir, `${client}.${ext}`), Buffer.from(await res.arrayBuffer()));
		}
		console.log(`${t.name}: ${info.completed?.length ?? 0} fertig, ${info.bounced?.length ?? 0} abgelehnt, ${info.processing?.length ?? 0} offen`);
	}
});

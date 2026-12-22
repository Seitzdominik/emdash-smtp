/** Aufrufe der Plugin-Routen und kleine Formatierer für die Admin-Seite */
import { apiFetch, parseApiResponse } from "emdash/plugin-utils";
import { PLUGIN_ID } from "../meta";

const API = `/_emdash/api/plugins/${PLUGIN_ID}`;

export type Failure = { ok: false; error: string; message?: string; /** Art hängt von der Route ab (Feld- oder Bausteinfehler) */
	issues?: unknown[]; kind?: string; detail?: string | null };

export async function post<T>(route: string, body: unknown = {}): Promise<T | Failure> {
	const res = await apiFetch(`${API}/${route}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
	return parseApiResponse<T | Failure>(res, "Anfrage fehlgeschlagen");
}

export async function get<T>(route: string): Promise<T | Failure> {
	const res = await apiFetch(`${API}/${route}`);
	return parseApiResponse<T | Failure>(res, "Anfrage fehlgeschlagen");
}

export function errorText(e: unknown): string {
	return e instanceof Error ? e.message : String(e);
}

/** Zum Seitenanfang. Im EmDash-Admin scrollt nicht das Fenster, sondern ein Element um die Plugin-Seite. */
export function scrollToTop(): void {
	for (let el = document.querySelector<HTMLElement>(".sm-app"); el; el = el.parentElement) el.scrollTop = 0;
	window.scrollTo?.({ top: 0 });
}

export function dateTime(iso: string | null | undefined): string {
	if (!iso) return "";
	const d = new Date(iso);
	return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" });
}

export function seconds(ms: number): string {
	return `${(ms / 1000).toFixed(1).replace(".", ",")} s`;
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

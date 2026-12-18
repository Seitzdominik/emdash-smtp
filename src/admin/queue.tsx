/**
 * Seite „Geplant / Versendet“ (ab 0.3.0): Produktmails in der Warteschlange.
 *
 * Redakteur:innen sehen Status, Produkt, Mail und Zeitpunkt (ohne Adressen) und können geplante Mails abbrechen.
 * Admins sehen zusätzlich die Empfängeradresse und pflegen die Widerspruchsliste (Werbung).
 */
import { apiFetch, parseApiResponse } from "emdash/plugin-utils";
import * as React from "react";
import { PLUGIN_ID } from "../meta";
import type { QueueStatus } from "../queue/store";
import { ADMIN_CSS } from "./styles";

const API = `/_emdash/api/plugins/${PLUGIN_ID}`;
type Failure = { ok: false; error: string; message?: string };

async function post<T>(route: string, body: unknown = {}): Promise<T | Failure> {
	const res = await apiFetch(`${API}/${route}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
	return parseApiResponse<T | Failure>(res, "Anfrage fehlgeschlagen");
}

interface Item {
	key: string;
	productId: string;
	produkt: string;
	mailId: string;
	titel: string;
	trigger: string;
	status: QueueStatus;
	art: "info" | "werbung" | null;
	sendAt: string;
	sentAt: string | null;
	updatedAt: string;
	attempts: number;
	error: string | null;
	note: string | null;
	to?: string | null;
	addressDeleted: boolean;
	retryable: boolean;
}

interface ListResponse {
	ok: true;
	isAdmin: boolean;
	items: Item[];
	cursor: string | null;
	counts: Record<QueueStatus, number>;
	triggers: { id: string; titel: string }[];
}

const STATUS_LABEL: Record<QueueStatus, string> = {
	geplant: "Geplant",
	sendet: "Wird gesendet",
	versendet: "Versendet",
	abgebrochen: "Abgebrochen",
	fehlgeschlagen: "Fehlgeschlagen",
	widersprochen: "Widerspruch",
	ohne_werbeerlaubnis: "Keine Werbeerlaubnis",
	ohne_freigabe: "Ohne Freigabe",
	pruefen: "Prüfen",
};
const STATUS_TONE: Partial<Record<QueueStatus, string>> = { versendet: "ok", geplant: "info", fehlgeschlagen: "error", pruefen: "warn", widersprochen: "warn", ohne_werbeerlaubnis: "warn" };

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" }) : "–");

export function QueuePage() {
	const [status, setStatus] = React.useState<QueueStatus | "">("");
	const [data, setData] = React.useState<ListResponse | null>(null);
	const [more, setMore] = React.useState<Item[]>([]);
	const [error, setError] = React.useState<string | null>(null);
	const [note, setNote] = React.useState<{ tone: string; text: string } | null>(null);

	const load = React.useCallback(() => {
		post<ListResponse>("mails/queue", { status: status || undefined })
			.then((r) => (r.ok ? (setData(r), setMore([]), setError(null)) : setError(r.message ?? r.error)))
			.catch((e) => setError(e instanceof Error ? e.message : String(e)));
	}, [status]);
	React.useEffect(load, [load]);

	const loadMore = async () => {
		const cursor = more.length ? undefined : data?.cursor;
		if (!cursor) return;
		const r = await post<ListResponse>("mails/queue", { status: status || undefined, cursor });
		if (r.ok) setMore(r.items);
	};
	const cancel = async (item: Item) => {
		if (!confirm(`„${item.titel || item.mailId}“ für ${item.produkt || item.productId} nicht verschicken?`)) return;
		const r = await post<{ ok: true }>("mails/queue-cancel", { key: item.key });
		setNote(r.ok ? { tone: "ok", text: "Abgebrochen." } : { tone: "error", text: r.message ?? r.error });
		load();
	};

	const retry = async (item: Item) => {
		const r = await post<{ ok: true }>("mails/queue-retry", { key: item.key });
		setNote(r.ok ? { tone: "ok", text: "Erneut eingeplant. Der nächste Lauf (spätestens in 5 Minuten) prüft die Mail neu." } : { tone: "error", text: r.message ?? r.error });
		load();
	};
	const items = [...(data?.items ?? []), ...more];
	return (
		<div className="sm">
			<style>{ADMIN_CSS}</style>
			<div className="sm-card">
				<div>
					<h2>Geplant / Versendet</h2>
					<p className="sm-sub">
						Eigene Mails der Produkte. Sie werden alle 5 Minuten verschickt, sobald sie fällig sind. Vor dem Senden gelten immer die aktuellen Texte am Produkt; Empfängeradressen
						werden 90 Tage nach dem Versand gelöscht.
					</p>
				</div>
				{error && <p className="sm-notice sm-notice--error">{error}</p>}
				{data && (
					<div className="sm-row" role="group" aria-label="Status">
						<button type="button" className="sm-btn sm-btn--chip" aria-pressed={status === ""} onClick={() => setStatus("")}>
							Alle
						</button>
						{(Object.keys(STATUS_LABEL) as QueueStatus[])
							.filter((s) => data.counts[s] > 0 || s === status)
							.map((s) => (
								<button key={s} type="button" className="sm-btn sm-btn--chip" aria-pressed={status === s} onClick={() => setStatus(s)}>
									{STATUS_LABEL[s]} ({data.counts[s]})
								</button>
							))}
					</div>
				)}
				{note && <p className={`sm-notice sm-notice--${note.tone}`}>{note.text}</p>}
				{data && items.length === 0 && <p className="sm-sub">Noch keine Mails{status ? ` mit Status „${STATUS_LABEL[status]}“` : ""}.</p>}
				{items.length > 0 && (
					<div className="sm-table-wrap">
						<table className="sm-table">
							<thead>
								<tr>
									<th>Status</th>
									<th>Mail</th>
									<th>Produkt</th>
									{data?.isAdmin && <th>An</th>}
									<th>Zeitpunkt</th>
									<th />
								</tr>
							</thead>
							<tbody>
								{items.map((i) => (
									<tr key={i.key}>
										<td>
											<span className={`sm-badge sm-badge--${STATUS_TONE[i.status] ?? "muted"}`}>{STATUS_LABEL[i.status]}</span>
											{i.art === "werbung" && <span className="sm-sub"> · Werbung</span>}
										</td>
										<td>
											{i.titel || i.mailId}
											{i.note && <div className="sm-sub">{i.note}</div>}
											{i.error && <div className="sm-sub">Code: {i.error}</div>}
											{i.attempts > 1 && <div className="sm-sub">{i.attempts} Versuche</div>}
										</td>
										<td>{i.produkt || i.productId}</td>
										{data?.isAdmin && <td>{i.addressDeleted ? <span className="sm-sub">gelöscht</span> : i.to}</td>}
										<td title={i.status === "geplant" || i.status === "sendet" ? "geplant für" : i.status === "versendet" ? "versendet am" : "bearbeitet am"}>
											{i.status === "versendet" ? fmt(i.sentAt) : i.status === "geplant" || i.status === "sendet" ? fmt(i.sendAt) : fmt(i.updatedAt)}
										</td>
										<td>
											{i.status === "geplant" && (
												<button type="button" className="sm-btn sm-btn--sm" onClick={() => cancel(i)}>
													Abbrechen
												</button>
											)}
											{i.retryable && (
												<button type="button" className="sm-btn sm-btn--sm" title="Nach einer Korrektur der Einrichtung: wird beim nächsten Lauf (alle 5 Minuten) neu geprüft" onClick={() => retry(i)}>
													Erneut versuchen
												</button>
											)}
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				)}
				{data?.cursor && more.length === 0 && (
					<button type="button" className="sm-btn sm-btn--sm" onClick={loadMore}>
						Weitere laden
					</button>
				)}
			</div>
			{data?.isAdmin && <OptoutCard />}
		</div>
	);
}

function OptoutCard() {
	const [state, setState] = React.useState<{ count: number } | null>(null);
	const [address, setAddress] = React.useState("");
	const [note, setNote] = React.useState<{ tone: string; text: string } | null>(null);
	const load = () => {
		post<{ ok: true; count: number }>("admin/optout").then((r) => r.ok && setState(r));
	};
	React.useEffect(load, []);
	const act = async (action: "check" | "add" | "remove") => {
		const r = await post<{ ok: true; listed: boolean; changed?: boolean }>("admin/optout-change", { address, action });
		if (!r.ok) return setNote({ tone: "error", text: r.message ?? r.error });
		if (action === "check") setNote({ tone: "ok", text: r.listed ? "Diese Adresse hat der Werbung widersprochen." : "Kein Widerspruch für diese Adresse." });
		else if (action === "add") setNote({ tone: "ok", text: r.changed ? "Eingetragen: Diese Adresse bekommt keine Werbung mehr." : "War schon eingetragen." });
		else setNote({ tone: "ok", text: r.changed ? "Entfernt. Nur tun, wenn die Person ausdrücklich wieder Werbung möchte." : "War nicht eingetragen." });
		load();
	};
	return (
		<div className="sm-card">
			<div>
				<h2>Widerspruch gegen Werbung</h2>
				<p className="sm-sub">
					{state ? `${state.count} ${state.count === 1 ? "Adresse" : "Adressen"}` : "…"} auf der Liste. Gespeichert wird nur ein Prüfwert der Adresse, nicht die Adresse selbst. Einträge
					kommen über den Abmeldelink in Werbe-Mails oder von hier (z. B. nach einem Widerspruch per Mail).
				</p>
			</div>
			<div className="sm-row">
				<input type="email" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="name@example.com" aria-label="E-Mail-Adresse" style={{ minWidth: 260 }} />
				<button type="button" className="sm-btn sm-btn--sm" disabled={!address} onClick={() => act("check")}>
					Prüfen
				</button>
				<button type="button" className="sm-btn sm-btn--sm" disabled={!address} onClick={() => act("add")}>
					Eintragen
				</button>
				<button type="button" className="sm-btn sm-btn--sm sm-btn--danger" disabled={!address} onClick={() => act("remove")}>
					Entfernen
				</button>
			</div>
			{note && <p className={`sm-notice sm-notice--${note.tone}`}>{note.text}</p>}
		</div>
	);
}

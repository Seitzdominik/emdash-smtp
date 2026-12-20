/**
 * Protokoll (nur Admins): Änderungen und Testmails, ohne Passwörter und Empfängeradressen. Im Dashboard die letzten
 * Einträge („Letzte Aktivitäten“), „Alle anzeigen“ öffnet die volle Liste als Unteransicht ohne Navigationspunkt.
 */
import * as React from "react";
import type { AuditEntry } from "../../engine/audit";
import { dateTime, errorText, post } from "../api";
import { Icon, PageHeader, SectionHead } from "../ui";
import { rootCrumb, sendStatus, type SectionProps } from "./types";

export function LogList({ entries }: { entries: AuditEntry[] }) {
	return (
		<ul className="sm-log">
			{entries.map((e, i) => (
				<li key={`${e.at}-${i}`}>
					<time dateTime={e.at}>{dateTime(e.at)}</time>
					<span>
						{e.message}
						{e.by ? <span className="sm-sub"> · {e.by}</span> : null}
					</span>
				</li>
			))}
		</ul>
	);
}

export const RECENT_COUNT = 8;

/** Karte „Letzte Aktivitäten“ im Dashboard (nur Admins) */
export function RecentActivity({ onAll }: { onAll: () => void }) {
	const [log, setLog] = React.useState<AuditEntry[] | null>(null);
	const [error, setError] = React.useState<string | null>(null);
	React.useEffect(() => {
		post<{ ok: true; log: AuditEntry[] }>("admin/log")
			.then((r) => (r.ok ? setLog(r.log) : setError(r.message ?? r.error)))
			.catch((e) => setError(errorText(e)));
	}, []);
	return (
		<div className="eda-card">
			<div className="eda-card__head">
				<h3>Letzte Aktivitäten</h3>
				<button type="button" className="eda-btn eda-btn--sm" onClick={onAll} disabled={!log?.length}>
					Alle anzeigen
				</button>
			</div>
			{error ? (
				<p className="sm-sub">Protokoll: {error}</p>
			) : log === null ? (
				<p className="sm-sub">Lade …</p>
			) : log.length === 0 ? (
				<p className="sm-sub">Noch keine Einträge.</p>
			) : (
				<LogList entries={log.slice(0, RECENT_COUNT)} />
			)}
		</div>
	);
}

export function ProtokollSection({ go, dash, intro }: SectionProps) {
	const [log, setLog] = React.useState<AuditEntry[] | null>(null);
	const [error, setError] = React.useState<string | null>(null);
	const [filter, setFilter] = React.useState("");

	const load = React.useCallback(async () => {
		try {
			const r = await post<{ ok: true; log: AuditEntry[] }>("admin/log");
			if (r.ok) {
				setLog(r.log);
				setError(null);
			} else setError(r.message ?? r.error);
		} catch (e) {
			setError(errorText(e));
		}
	}, []);
	React.useEffect(() => {
		void load();
	}, [load]);

	const q = filter.trim().toLowerCase();
	const shown = (log ?? []).filter((e) => !q || `${e.message} ${e.by ?? ""}`.toLowerCase().includes(q));

	return (
		<>
			<PageHeader
				crumbs={[rootCrumb(go), { label: "Protokoll" }]}
				title="Protokoll"
				status={sendStatus(dash)}
				actions={
					<button type="button" className="eda-btn" onClick={() => void load()}>
						<Icon name="refresh" size={16} />
						Aktualisieren
					</button>
				}
			/>
			<SectionHead title="Protokoll" intro={intro}>
				<label className="eda-field" style={{ minWidth: 240 }}>
					<span className="eda-sr">Protokoll durchsuchen</span>
					<input className="sm-input" type="search" placeholder="Protokoll durchsuchen" value={filter} onChange={(e) => setFilter(e.target.value)} />
				</label>
			</SectionHead>
			{error && <div className="sm-notice sm-notice--error">{error}</div>}
			<div className="sm-card">
				{log === null && !error ? (
					<p className="sm-sub">Lade …</p>
				) : shown.length === 0 ? (
					<p className="sm-sub">{q ? `Kein Eintrag passt zu „${filter}“.` : "Noch keine Einträge."}</p>
				) : (
					<LogList entries={shown} />
				)}
				<p className="sm-sub">Die letzten 200 Einträge. Passwörter und Empfängeradressen stehen nie im Protokoll.</p>
			</div>
		</>
	);
}

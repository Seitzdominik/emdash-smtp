/** Bereich „Protokoll“ (nur Admins): Änderungen und Testmails, ohne Passwörter und Empfängeradressen */
import * as React from "react";
import type { AuditEntry } from "../../engine/audit";
import { dateTime, errorText, post } from "../api";
import { Card, ListToolbar, PageHeader, SectionHead } from "../ui";
import { rootCrumb, sendStatus, type SectionProps } from "./types";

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
			<PageHeader crumbs={[rootCrumb(go), { label: "Protokoll" }]} title="Protokoll" status={sendStatus(dash, go)} secondary={[{ label: "Aktualisieren", icon: "refresh", onClick: () => void load() }]} />
			<SectionHead title="Protokoll" intro={intro} info={<p>Es bleiben die letzten 200 Einträge. Passwörter und Empfängeradressen stehen nie im Protokoll.</p>} />
			{log && log.length > 0 && <ListToolbar search={{ value: filter, onChange: setFilter, label: "Protokoll durchsuchen" }} count={q ? `${shown.length} von ${log.length} Einträgen` : `${log.length} Einträge`} />}
			{error && <div className="sm-notice sm-notice--error">{error}</div>}
			<Card flush={false}>
				{log === null && !error ? (
					<p className="sm-sub">Lade …</p>
				) : shown.length === 0 ? (
					<p className="sm-sub">{q ? `Kein Eintrag passt zu „${filter}“.` : "Noch keine Einträge."}</p>
				) : (
					<ul className="sm-log">
						{shown.map((e, i) => (
							<li key={`${e.at}-${i}`}>
								<time dateTime={e.at}>{dateTime(e.at)}</time>
								<span>
									{e.message}
									{e.by ? <span className="sm-sub"> · {e.by}</span> : null}
								</span>
							</li>
						))}
					</ul>
				)}
			</Card>
		</>
	);
}

/**
 * Bereich „Geplant“ (ab 0.3.0, im Rahmen ab 0.4.0): Produktmails in der Warteschlange.
 *
 * Redakteur:innen sehen Status, Produkt, Mail und Zeitpunkt (ohne Adressen) und können geplante Mails abbrechen.
 * Admins sehen zusätzlich die Empfängeradresse und pflegen die Widerspruchsliste (Werbung).
 */
import * as React from "react";
import type { QueueStatus } from "../queue/store";
import { EMAIL_RE, errorText, post } from "./api";
import { rootCrumb, sendStatus, type SectionProps } from "./sections/types";
import { Button, Card, LabeledField, ListEmpty, ListToolbar, PageHeader, SectionHead, useConfirm, useListHash, type ListSpec } from "./ui";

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

/** Filter im Hash (f-status); Status mit Zählern zeigt die Werkzeugleiste */
const QUEUE_SPEC: ListSpec = { filters: [{ key: "status", label: "Status", options: (Object.keys(STATUS_LABEL) as QueueStatus[]).map((value) => ({ value, label: STATUS_LABEL[value] })) }] };

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" }) : "–");

export function QueueSection({ go, dash, reloadDash, intro }: SectionProps) {
	const [confirmDialog, ask] = useConfirm();
	const [list, setList] = useListHash(QUEUE_SPEC);
	const status = (list.filters.status ?? "") as QueueStatus | "";
	const [data, setData] = React.useState<ListResponse | null>(null);
	const [more, setMore] = React.useState<Item[]>([]);
	const [error, setError] = React.useState<string | null>(null);
	const [note, setNote] = React.useState<{ tone: string; text: string } | null>(null);

	const load = React.useCallback(() => {
		post<ListResponse>("mails/queue", { status: status || undefined })
			.then((r) => (r.ok ? (setData(r), setMore([]), setError(null)) : setError(r.message ?? r.error)))
			.catch((e) => setError(errorText(e)));
	}, [status]);
	React.useEffect(load, [load]);

	const loadMore = async () => {
		const cursor = more.length ? undefined : data?.cursor;
		if (!cursor) return;
		const r = await post<ListResponse>("mails/queue", { status: status || undefined, cursor });
		if (r.ok) setMore(r.items);
	};
	const cancel = async (item: Item) => {
		if (!(await ask({ title: "Mail nicht verschicken?", text: `„${item.titel || item.mailId}“ für ${item.produkt || item.productId} wird nicht verschickt.`, confirmLabel: "Nicht verschicken", cancelLabel: "Behalten", tone: "danger" }))) return;
		const r = await post<{ ok: true }>("mails/queue-cancel", { key: item.key });
		setNote(r.ok ? { tone: "ok", text: "Abgebrochen." } : { tone: "error", text: r.message ?? r.error });
		load();
		void reloadDash();
	};

	const retry = async (item: Item) => {
		const r = await post<{ ok: true }>("mails/queue-retry", { key: item.key });
		setNote(r.ok ? { tone: "ok", text: "Erneut eingeplant. Der nächste Lauf (spätestens in 5 Minuten) prüft die Mail neu." } : { tone: "error", text: r.message ?? r.error });
		load();
		void reloadDash();
	};
	const items = [...(data?.items ?? []), ...more];
	return (
		<>
			{confirmDialog}
			<PageHeader crumbs={[rootCrumb(go), { label: "Geplant" }]} title="Geplant" status={sendStatus(dash, go)} secondary={[{ label: "Aktualisieren", icon: "refresh", onClick: () => (load(), void reloadDash()) }]} />
			<SectionHead
				title="Geplant"
				intro={intro}
				info={
					<p>
						Fällige Mails gehen alle 5 Minuten raus. Vor dem Senden gelten immer die aktuellen Texte am Produkt. Empfängeradressen werden 90 Tage nach dem Versand gelöscht.
					</p>
				}
			/>
			{error && <p className="sm-notice sm-notice--error">{error}</p>}
			{data && (
				<ListToolbar
					filters={[{ key: "status", label: "Status", options: (Object.keys(STATUS_LABEL) as QueueStatus[]).filter((s) => data.counts[s] > 0 || s === status).map((value) => ({ value, label: `${STATUS_LABEL[value]} (${data.counts[value]})` })) }]}
					active={list.filters}
					onFilters={(f) => setList({ ...list, filters: f })}
					count={`${items.length}${data.cursor && more.length === 0 ? "+" : ""} ${items.length === 1 ? "Mail" : "Mails"}`}
				/>
			)}
			<Card flush={false}>
				{note && <p className={`sm-notice sm-notice--${note.tone}`}>{note.text}</p>}
				{data && items.length === 0 && (status ? <ListEmpty text={`Keine Mails mit Status „${STATUS_LABEL[status]}“.`} action={{ label: "Filter zurücksetzen", icon: "close", onClick: () => setList({ ...list, filters: {} }) }} /> : <p className="sm-sub">Noch keine Mails geplant.</p>)}
				{items.length > 0 && (
					<div className="sm-table-wrap">
						{/* Rollen ausdrücklich: Schmal stehen die Zellen untereinander (CSS), ohne Rollen wäre es dann keine Tabelle mehr */}
						<table role="table" className="sm-table sm-queue">
							<thead role="rowgroup">
								<tr role="row">
									<th role="columnheader">Status</th>
									<th role="columnheader">Mail</th>
									<th role="columnheader">Produkt</th>
									{data?.isAdmin && <th role="columnheader">An</th>}
									<th role="columnheader">Zeitpunkt</th>
								</tr>
							</thead>
							<tbody role="rowgroup">
								{items.map((i) => (
									<tr role="row" key={i.key}>
										<td role="cell">
											<span className={`sm-badge sm-badge--${STATUS_TONE[i.status] ?? "muted"}`}>{STATUS_LABEL[i.status]}</span>
											{i.art === "werbung" && <span className="sm-sub"> · Werbung</span>}
											{i.status === "geplant" && (
												<div className="sm-queue-act">
													<Button size="sm" onClick={() => cancel(i)}>
														Abbrechen
													</Button>
												</div>
											)}
											{i.retryable && (
												<div className="sm-queue-act">
													<Button size="sm" icon="refresh" title="Nach einer Korrektur der Einrichtung: wird beim nächsten Lauf (alle 5 Minuten) neu geprüft" onClick={() => retry(i)}>
														Erneut versuchen
													</Button>
												</div>
											)}
										</td>
										<td role="cell">
											{i.titel || i.mailId}
											{i.note && <div className="sm-sub">{i.note}</div>}
											{i.error && <div className="sm-sub">Code: {i.error}</div>}
											{i.attempts > 1 && <div className="sm-sub">{i.attempts} Versuche</div>}
										</td>
										<td role="cell">{i.produkt || i.productId}</td>
										{data?.isAdmin && <td role="cell">{i.addressDeleted ? <span className="sm-sub">gelöscht</span> : <Address to={i.to} />}</td>}
										<td role="cell" title={i.status === "geplant" || i.status === "sendet" ? "geplant für" : i.status === "versendet" ? "versendet am" : "bearbeitet am"}>
											{i.status === "versendet" ? fmt(i.sentAt) : i.status === "geplant" || i.status === "sendet" ? fmt(i.sendAt) : fmt(i.updatedAt)}
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				)}
				{data?.cursor && more.length === 0 && (
					<Button size="sm" onClick={loadMore} style={{ alignSelf: "flex-start" }}>
						Weitere laden
					</Button>
				)}
			</Card>
			{data?.isAdmin && <OptoutCard />}
		</>
	);
}

/** Adresse, die bei Platzmangel zuerst vor dem @ umbricht */
function Address({ to }: { to?: string | null }) {
	const at = to?.lastIndexOf("@") ?? -1;
	if (!to || at < 1) return <>{to}</>;
	return (
		<>
			{to.slice(0, at)}
			<wbr />
			{to.slice(at)}
		</>
	);
}

function OptoutCard() {
	const [confirmDialog, ask] = useConfirm();
	const [state, setState] = React.useState<{ count: number } | null>(null);
	const [address, setAddress] = React.useState("");
	/** Ergebnis der letzten Prüfung für genau diese Adresse */
	const [checked, setChecked] = React.useState<{ address: string; listed: boolean } | null>(null);
	const [note, setNote] = React.useState<{ tone: string; text: string } | null>(null);
	const [busy, setBusy] = React.useState(false);
	const load = () => {
		post<{ ok: true; count: number }>("admin/optout").then((r) => r.ok && setState(r));
	};
	React.useEffect(load, []);
	const valid = EMAIL_RE.test(address.trim());
	const act = async (action: "check" | "add" | "remove") => {
		setBusy(true);
		try {
			const r = await post<{ ok: true; listed: boolean; changed?: boolean; existed?: boolean }>("admin/optout-change", { address, action });
			if (!r.ok) return setNote({ tone: "error", text: r.message ?? r.error });
			setChecked({ address, listed: r.listed });
			if (action === "check") setNote({ tone: r.listed ? "warn" : "ok", text: r.listed ? "Diese Adresse hat der Werbung widersprochen." : "Kein Widerspruch für diese Adresse." });
			else if (action === "add") setNote({ tone: "ok", text: `${r.existed ? "Stand schon auf der Liste, der Widerspruch gilt jetzt mit heutigem Datum." : "Eingetragen: Über diese Website geht keine Werbung mehr an diese Adresse."} Einen Newsletter, zum Beispiel über Brevo, bitte dort extra abmelden.` });
			else setNote({ tone: "ok", text: r.changed ? "Entfernt. Nur tun, wenn die Person ausdrücklich wieder Werbung möchte." : "War nicht eingetragen." });
			load();
		} catch (e) {
			setNote({ tone: "error", text: errorText(e) });
		} finally {
			setBusy(false);
		}
	};
	const listed = checked?.address === address && checked.listed;
	return (
		<Card
			title="Widerspruch gegen Werbung"
			intro={`${state ? `${state.count} ${state.count === 1 ? "Adresse" : "Adressen"}` : "…"} auf der Liste.`}
			info={<p>Gespeichert wird nur ein Prüfwert der Adresse, nicht die Adresse selbst. Einträge kommen über den Abmeldelink in Werbe-Mails oder von hier (z. B. nach einem Widerspruch per Mail). Die Liste gilt für Werbe-Mails dieses Plugins, nicht für einen Newsletter über einen anderen Dienst wie Brevo.</p>}
		>
			{confirmDialog}
			<form
				onSubmit={(e) => {
					e.preventDefault();
					if (valid) void act("check");
				}}
				noValidate
			>
				<LabeledField
					label="E-Mail-Adresse"
					hint="Erst prüfen; „Entfernen“ erscheint nur, wenn die Adresse auf der Liste steht. Widerspricht jemand noch einmal, bitte erneut eintragen."
					actions={
						<>
							<Button type="submit" disabled={!valid || busy}>
								Prüfen
							</Button>
							<Button disabled={!valid || busy} onClick={() => void act("add")}>
								{listed ? "Erneut eintragen" : "Adresse eintragen"}
							</Button>
							{listed && (
								<Button variant="danger" icon="trash" disabled={busy} onClick={() => void ask({ title: "Widerspruch entfernen?", text: "Danach dürfen wieder Werbe-Mails dieser Website an die Adresse gehen. Bei einem Newsletter-Dienst wie Brevo ändert sich dadurch nichts.", confirmLabel: "Entfernen", tone: "danger" }).then((ok) => { if (ok) void act("remove"); })}>
									Entfernen
								</Button>
							)}
						</>
					}
				>
					{(id, desc) => (
						<input
							id={id}
							aria-describedby={desc}
							className="sm-input"
							type="email"
							autoComplete="off"
							value={address}
							onChange={(e) => {
								setAddress(e.target.value);
								setNote(null);
							}}
							placeholder="name@example.com"
						/>
					)}
				</LabeledField>
			</form>
			{note && (
				<p className={`sm-notice sm-notice--${note.tone}`} role="status">
					{note.text}
				</p>
			)}
		</Card>
	);
}

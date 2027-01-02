/**
 * Bereich „Vorlagen“ (bis 0.5.4 „E-Mails“, Hash weiter bereich=mails): Mails nach Herkunft gruppiert (Shop, Kurse, Konto & System …), Zeile mit Icon für die Art,
 * ganze Zeile öffnet den Editor. Badges nur für Abweichungen („angepasst“, „Vorlage neu“, „Fehler“).
 * Gruppen zuklappbar (Zustand im localStorage), große Gruppen mit Unterkategorien (templates/mail-groups.ts).
 * Ab 0.5.0 mit Werkzeugleiste (§ 11.5): Suche und Filter-Chips „Herkunft“ und „angepasst“, beides im Hash.
 */
import * as React from "react";
import type { MailsList } from "../../mails";
import { MAIL_ARTEN, recipientLabel, type MailArt } from "../../templates/types";
import { errorText, get } from "../api";
import { subgroupOrder } from "../../templates/mail-groups";
import { Chip, ListEmpty, ListGroup, ListRow, ListSubgroup, ListToolbar, PageHeader, SectionHead, useListHash, type FilterDef, type IconName, type ListSpec } from "../ui";
import type { Anrede } from "../route";
import { rootCrumb, sendStatus, type SectionProps } from "./types";


type Mail = MailsList["mails"][number];

/** Abweichungen einer Mail (beide Fassungen zusammen) */
export function mailBadges(m: Pick<Mail, "formen" | "status">): { tone: "ok" | "warn" | "error" | "info"; text: string; title?: string }[] {
	const forms = m.formen as Anrede[];
	const st = forms.map((a) => [a, m.status[a]] as const).filter((x): x is readonly [Anrede, NonNullable<Mail["status"]["du"]>] => Boolean(x[1]));
	const out: { tone: "ok" | "warn" | "error" | "info"; text: string; title?: string }[] = [];
	const problem = st.find(([, s]) => s.problem);
	if (problem) out.push({ tone: "error", text: "Fehler", title: `${problem[0] === "du" ? "Du" : "Sie"}-Fassung passt nicht mehr, es geht der Standardtext raus: ${problem[1].problem}` });
	const vorschlag = st.filter(([, s]) => s.vorschlag).map(([a]) => a);
	if (vorschlag.length) out.push({ tone: "warn", text: vorschlag.length === forms.length ? "KI-Vorschlag" : `KI-Vorschlag (${vorschlag[0] === "du" ? "Du" : "Sie"})`, title: "Diese Fassung gilt erst, wenn du sie in der Mail übernimmst." });
	const custom = st.filter(([, s]) => s.custom).map(([a]) => a);
	const ki = st.filter(([, s]) => s.custom && s.ki).map(([a]) => a);
	if (custom.length) out.push({ tone: "info", text: custom.length === forms.length || forms.length === 1 ? "angepasst" : `angepasst (${custom[0] === "du" ? "Du" : "Sie"})` });
	if (ki.length) out.push({ tone: "info", text: ki.length === forms.length ? "von KI" : `von KI (${ki[0] === "du" ? "Du" : "Sie"})`, title: "Diese Fassung hat eine KI geschrieben." });
	if (st.some(([, s]) => s.outdated && !s.problem)) out.push({ tone: "warn", text: "Vorlage neu", title: "Die Vorlage wurde aktualisiert; die eigene Fassung passt weiter." });
	return out;
}

export function artIcon(art: MailArt | null): { icon: IconName; label: string } {
	return art ? { icon: art, label: MAIL_ARTEN[art] } : { icon: "mail", label: "Mail" };
}

export const groupAnchor = (key: string) => `sm-gruppe-${key}`;

const CLOSED_KEY = "emdash-smtp:gruppen-zu";

/** Zugeklappte Gruppen aus dem localStorage (fehlerfest: privater Modus, kaputter Wert) */
export function readClosed(raw: string | null): Set<string> {
	try {
		const v: unknown = raw ? JSON.parse(raw) : [];
		return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
	} catch {
		return new Set();
	}
}

/** Offen ist eine Gruppe, wenn sie nicht zugeklappt ist; bei Suche jede Gruppe mit Treffern (eigener Zustand) */
export function groupOpen(key: string, closed: Set<string>, searching: boolean, closedInSearch: Set<string>): boolean {
	return searching ? !closedInSearch.has(key) : !closed.has(key);
}

/** Mails einer Gruppe nach Unterkategorie; `null` = ohne Unterüberschrift */
export function bySubgroup<T extends { untergruppe: string | null }>(list: T[]): { title: string | null; list: T[] }[] {
	const map = new Map<string | null, T[]>();
	for (const m of list) map.set(m.untergruppe, [...(map.get(m.untergruppe) ?? []), m]);
	return [...map.entries()].sort((a, b) => subgroupOrder(a[0]) - subgroupOrder(b[0]) || String(a[0]).localeCompare(String(b[0]))).map(([title, l]) => ({ title, list: l }));
}

type MitVorschlag = { status?: { [a in Anrede]?: { custom: boolean; vorschlag?: boolean } | null } };
const hatVorschlag = (m: MitVorschlag) => Boolean(m.status?.du?.vorschlag || m.status?.sie?.vorschlag);

/** Welche Fassung beim Öffnen: die verschickte, außer nur in der anderen wartet ein Vorschlag */
export function openForm(m: Pick<Mail, "formen" | "status">, anrede: Anrede): Anrede {
	const forms = m.formen as Anrede[];
	const start = forms.includes(anrede) ? anrede : "du";
	return m.status[start]?.vorschlag ? start : (forms.find((a) => m.status[a]?.vorschlag) ?? start);
}

/** Filter der Mail-Liste: Herkunft (aus den geladenen Mails), „angepasst“ und, wenn etwas wartet, „KI-Vorschlag“ */
export function mailFilters(mails: (Pick<Mail, "herkunft"> & MitVorschlag)[]): FilterDef[] {
	const herkunft = new Map<string, { label: string; order: number }>();
	for (const m of mails) herkunft.set(m.herkunft.key, { label: m.herkunft.label, order: m.herkunft.order });
	const options = [...herkunft.entries()].sort((a, b) => a[1].order - b[1].order || a[1].label.localeCompare(b[1].label)).map(([value, h]) => ({ value, label: h.label }));
	return [{ key: "herkunft", label: "Herkunft", options }, { key: "angepasst", label: "angepasst" }, ...(mails.some(hatVorschlag) ? [{ key: "vorschlag", label: "KI-Vorschlag" }] : [])];
}

/** Mails nach Suche und Filtern */
export function filterMails<T extends Pick<Mail, "titel" | "beschreibung" | "id" | "herkunft" | "status">>(mails: T[], q: string, filters: Record<string, string>): T[] {
	const query = q.trim().toLowerCase();
	return mails.filter(
		(m) =>
			(!query || `${m.titel} ${m.beschreibung} ${m.id}`.toLowerCase().includes(query)) &&
			(!filters.herkunft || m.herkunft.key === filters.herkunft) &&
			(!filters.angepasst || Boolean(m.status.du?.custom || m.status.sie?.custom)) &&
			(!filters.vorschlag || hatVorschlag(m)),
	);
}

export function MailListSection({ go, dash, reloadDash, intro, gruppe }: SectionProps & { gruppe?: string }) {
	const [data, setData] = React.useState<MailsList | null>(null);
	const [error, setError] = React.useState<string | null>(null);
	const spec = React.useMemo<ListSpec>(() => ({ filters: mailFilters(data?.mails ?? []) }), [data]);
	const [list, setList] = useListHash(spec);
	const filter = list.q;
	const [closed, setClosed] = React.useState<Set<string>>(() => {
		try {
			const s = readClosed(window.localStorage.getItem(CLOSED_KEY));
			if (gruppe) s.delete(gruppe); // „Shop“ im Pfad öffnet die Gruppe aufgeklappt
			return s;
		} catch {
			return new Set();
		}
	});
	const [closedInSearch, setClosedInSearch] = React.useState<Set<string>>(new Set());
	React.useEffect(() => setClosedInSearch(new Set()), [filter, list.filters]);
	React.useEffect(() => {
		try {
			window.localStorage.setItem(CLOSED_KEY, JSON.stringify([...closed]));
		} catch {
			// localStorage nicht verfügbar: Zustand gilt nur bis zum Neuladen
		}
	}, [closed]);
	const toggleIn = (set: React.Dispatch<React.SetStateAction<Set<string>>>, key: string) =>
		set((prev) => {
			const next = new Set(prev);
			if (next.has(key)) next.delete(key);
			else next.add(key);
			return next;
		});

	React.useEffect(() => {
		get<MailsList>("mails/list")
			.then((r) => (r.ok ? setData(r) : setError(r.message ?? r.error)))
			.catch((e) => setError(errorText(e)));
	}, []);

	// Kam inzwischen ein Vorschlag der KI dazu oder ist einer erledigt, stimmt die Zahl in der Navigation nicht mehr
	React.useEffect(() => {
		if (!data) return;
		const waiting = data.mails.reduce((n, m) => n + Number(Boolean(m.status.du.vorschlag)) + Number(Boolean(m.status.sie?.vorschlag)), 0);
		if (waiting !== dash.vorschlaege.length) void reloadDash({ quiet: true });
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [data, reloadDash]);

	// Aus dem Pfad im Editor („Vorlagen › Shop“): zur Gruppe springen
	React.useEffect(() => {
		if (!data || !gruppe) return;
		const el = document.getElementById(groupAnchor(gruppe));
		el?.scrollIntoView({ block: "start" });
		el?.focus({ preventScroll: true });
	}, [data, gruppe]);

	const header = <PageHeader crumbs={[rootCrumb(go), { label: "Vorlagen" }]} title="Vorlagen" status={sendStatus(dash, go)} />;
	if (error)
		return (
			<>
				{header}
				<p className="sm-notice sm-notice--error">{error}</p>
			</>
		);
	if (!data)
		return (
			<>
				{header}
				<p className="sm-sub">Lade …</p>
			</>
		);

	const q = filter.trim().toLowerCase();
	const filtered = q !== "" || Object.keys(list.filters).length > 0;
	const mails = filterMails(data.mails, filter, list.filters);
	const groups = new Map<string, { key: string; label: string; order: number; list: Mail[] }>();
	for (const m of mails) {
		const g = groups.get(m.herkunft.key) ?? { key: m.herkunft.key, label: m.herkunft.label, order: m.herkunft.order, list: [] };
		g.list.push(m);
		groups.set(m.herkunft.key, g);
	}
	const sorted = [...groups.values()].sort((a, b) => a.order - b.order || a.label.localeCompare(b.label));
	const open = (m: Mail) => go({ section: "mails", mail: { id: m.id, anrede: openForm(m, data.anrede) } });

	return (
		<>
			{header}
			<SectionHead
				title="Vorlagen"
				intro={intro}
				info={
					<>
						<p>Eine Zeile anklicken, um die Vorlage zu bearbeiten. Verschickt wird die {data.anrede === "sie" ? "Sie" : "Du"}-Fassung{data.isAdmin ? "; die Anrede stellst du unter Einstellungen um" : ""}.</p>
						<p>Badges zeigen nur Abweichungen: „angepasst“ (eigener Text), „von KI“ (die KI hat ihn geschrieben), „KI-Vorschlag“ (gilt erst, wenn du ihn übernimmst), „Vorlage neu“ (die Vorlage wurde aktualisiert) und „Fehler“ (es geht der Standardtext raus).</p>
					</>
				}
			/>
			{data.rejected.length > 0 && (
				<div className="sm-notice sm-notice--warn">
					<strong>Nicht geladene Vorlagen</strong>
					{data.rejected.map((r) => (
						<span key={r.id}>
							<code>{r.id}</code>: {r.issues.slice(0, 3).map((i) => `${i.at} ${i.message}`).join("; ")}
						</span>
					))}
				</div>
			)}
			{data.mails.length > 0 && (
				<ListToolbar
					search={{ value: filter, onChange: (v) => setList({ ...list, q: v }), label: "Vorlage suchen" }}
					filters={spec.filters}
					active={list.filters}
					onFilters={(f) => setList({ ...list, filters: f })}
					count={filtered ? `${mails.length} von ${data.mails.length} Vorlagen` : `${data.mails.length} Vorlagen`}
				/>
			)}
			{data.mails.length === 0 && <ListEmpty text="Noch keine Vorlagen registriert. Plugins wie Commerce melden ihre Mails beim Start an." />}
			{data.mails.length > 0 && mails.length === 0 && <ListEmpty text={q ? `Keine Vorlage passt zu „${filter}“.` : "Keine Vorlage passt zu den Filtern."} action={{ label: "Filter zurücksetzen", icon: "close", onClick: () => setList({ q: "", filters: {}, sort: "" }) }} />}
			{sorted.map((g) => {
				const parts = bySubgroup(g.list);
				const row = (m: Mail) => {
					const a = artIcon(m.art);
					return (
						<ListRow
							key={m.id}
							icon={a.icon}
							iconLabel={a.label}
							title={m.titel}
							sub={[m.beschreibung, recipientLabel(m.empfaenger)].filter(Boolean).join(" · ")}
							actionLabel="bearbeiten"
							badges={mailBadges(m).map((b) => (
								<span key={b.text} title={b.title}>
									<Chip tone={b.tone}>{b.text}</Chip>
								</span>
							))}
							onClick={() => open(m)}
						/>
					);
				};
				const withSub = parts.some((p) => p.title !== null);
				return (
					<ListGroup
						key={g.key}
						anchor={groupAnchor(g.key)}
						title={g.label}
						count={g.list.length}
						open={groupOpen(g.key, closed, filtered, closedInSearch)}
						onToggle={() => toggleIn(filtered ? setClosedInSearch : setClosed, g.key)}
						plain={withSub}
					>
						{withSub
							? parts.map((p) => (
									<ListSubgroup key={p.title ?? ""} title={p.title ?? "Weitere"} count={p.list.length}>
										{p.list.map(row)}
									</ListSubgroup>
								))
							: g.list.map(row)}
					</ListGroup>
				);
			})}
		</>
	);
}

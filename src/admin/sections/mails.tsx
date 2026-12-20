/**
 * Bereich „E-Mails“: Mails nach Herkunft gruppiert (Shop, Kurse, Konto & System …), Zeile mit Icon für die Art,
 * ganze Zeile öffnet den Editor. Badges nur für Abweichungen („angepasst“, „Vorlage neu“, „Fehler“).
 * Gruppen zuklappbar (Zustand im localStorage), große Gruppen mit Unterkategorien (templates/mail-groups.ts).
 */
import * as React from "react";
import type { MailsList } from "../../mails";
import { MAIL_ARTEN, type MailArt } from "../../templates/types";
import { errorText, get } from "../api";
import { subgroupOrder } from "../../templates/mail-groups";
import { Chip, ListGroup, ListRow, ListSubgroup, PageHeader, SectionHead, type IconName } from "../ui";
import type { Anrede } from "../route";
import { sendStatus, type SectionProps } from "./types";

const EMPF_LABEL: Record<string, string> = { kunde: "an Kund:innen", admin: "an das Team", shop: "an den Shop", nutzer: "an Nutzer:innen", buchhaltung: "an die Buchhaltung" };

type Mail = MailsList["mails"][number];

/** Abweichungen einer Mail (beide Fassungen zusammen) */
export function mailBadges(m: Pick<Mail, "formen" | "status">): { tone: "ok" | "warn" | "error" | "info"; text: string; title?: string }[] {
	const forms = m.formen as Anrede[];
	const st = forms.map((a) => [a, m.status[a]] as const).filter((x): x is readonly [Anrede, NonNullable<Mail["status"]["du"]>] => Boolean(x[1]));
	const out: { tone: "ok" | "warn" | "error" | "info"; text: string; title?: string }[] = [];
	const problem = st.find(([, s]) => s.problem);
	if (problem) out.push({ tone: "error", text: "Fehler", title: `${problem[0] === "du" ? "Du" : "Sie"}-Fassung passt nicht mehr, es geht der Standardtext raus: ${problem[1].problem}` });
	const custom = st.filter(([, s]) => s.custom).map(([a]) => a);
	if (custom.length) out.push({ tone: "info", text: custom.length === forms.length || forms.length === 1 ? "angepasst" : `angepasst (${custom[0] === "du" ? "Du" : "Sie"})` });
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

export function MailListSection({ go, dash, intro, gruppe }: SectionProps & { gruppe?: string }) {
	const [data, setData] = React.useState<MailsList | null>(null);
	const [error, setError] = React.useState<string | null>(null);
	const [filter, setFilter] = React.useState("");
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
	React.useEffect(() => setClosedInSearch(new Set()), [filter]);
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

	// Aus dem Pfad im Editor („E-Mails › Shop“): zur Gruppe springen
	React.useEffect(() => {
		if (!data || !gruppe) return;
		const el = document.getElementById(groupAnchor(gruppe));
		el?.scrollIntoView({ block: "start" });
		el?.focus({ preventScroll: true });
	}, [data, gruppe]);

	const header = <PageHeader crumbs={[{ label: "E-Mails" }]} title="E-Mails" status={sendStatus(dash)} />;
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
	const mails = data.mails.filter((m) => !q || `${m.titel} ${m.beschreibung} ${m.id}`.toLowerCase().includes(q));
	const groups = new Map<string, { key: string; label: string; order: number; list: Mail[] }>();
	for (const m of mails) {
		const g = groups.get(m.herkunft.key) ?? { key: m.herkunft.key, label: m.herkunft.label, order: m.herkunft.order, list: [] };
		g.list.push(m);
		groups.set(m.herkunft.key, g);
	}
	const sorted = [...groups.values()].sort((a, b) => a.order - b.order || a.label.localeCompare(b.label));
	const open = (m: Mail) => go({ section: "mails", mail: { id: m.id, anrede: (m.formen as Anrede[]).includes(data.anrede) ? data.anrede : "du" } });

	return (
		<>
			{header}
			<SectionHead title="E-Mails" intro={intro}>
				<label className="eda-field" style={{ minWidth: 240 }}>
					<span className="eda-sr">Mail suchen</span>
					<input className="sm-input" type="search" placeholder="Mail suchen" value={filter} onChange={(e) => setFilter(e.target.value)} />
				</label>
			</SectionHead>
			<p className="sm-sub">
				Verschickt wird die {data.anrede === "sie" ? "Sie" : "Du"}-Fassung{data.isAdmin ? " (änderbar unter Einstellungen)" : ""}.
			</p>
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
			{data.mails.length === 0 && (
				<div className="eda-card">
					<p>Noch keine Mails registriert. Plugins wie Commerce melden ihre Mails beim Start an.</p>
				</div>
			)}
			{data.mails.length > 0 && mails.length === 0 && <p className="sm-sub">Keine Mail passt zu „{filter}“.</p>}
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
							sub={`${m.beschreibung} · ${EMPF_LABEL[m.empfaenger] ?? m.empfaenger}`}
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
						open={groupOpen(g.key, closed, Boolean(q), closedInSearch)}
						onToggle={() => toggleIn(q ? setClosedInSearch : setClosed, g.key)}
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

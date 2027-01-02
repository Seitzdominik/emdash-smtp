/**
 * Admin-Seite „E-Mails“ (ab 0.4.0): ein Eintrag in der EmDash-Seitenleiste, Bereiche in der linken Navigation.
 * Redakteur:innen sehen Dashboard, Vorlagen und Geplant; Versand, Protokoll und Einstellungen nur Admins (der Server
 * prüft die Rechte zusätzlich bei jeder Anfrage).
 */
import * as React from "react";
import type { DashboardState } from "../plugin";
import { post, errorText, scrollToTop } from "./api";
import { allowedRoute, buildHash, isOverview, NAV, parseHash, visibleSections, type Route, type Section } from "./route";
import { ADMIN_CSS } from "./styles";
import { EDITOR_CSS } from "./editor/styles";
import { AdminShell, UI_CSS, type NavigateInfo, type NavItem } from "./ui";
import { DashboardSection } from "./sections/dashboard";
import { MailListSection } from "./sections/mails";
import { Editor } from "./editor/page";
import { QueueSection } from "./queue";
import { VersandSection } from "./sections/versand";
import { ProtokollSection } from "./sections/protokoll";
import { EinstellungenSection } from "./sections/einstellungen";
import type { SectionProps } from "./sections/types";

/** Ergänzungen, damit die bisherigen sm-Klassen im neuen Rahmen passen */
const APP_CSS = `
.sm.sm-app{max-width:none;display:block}
.sm-app .sm-card{border-radius:12px}
`;

function writeHash(r: Route) {
	const url = new URL(window.location.href);
	url.hash = buildHash(r);
	window.history.replaceState(window.history.state, "", url.href);
}

export function MailApp({ start }: { start: Section }) {
	const [route, setRoute] = React.useState<Route>(() => (typeof window === "undefined" ? { section: start } : parseHash(window.location.hash, start)));
	const [dash, setDash] = React.useState<DashboardState | null>(null);
	const [error, setError] = React.useState<string | null>(null);

	const reloadDash = React.useCallback(async ({ quiet = false } = {}) => {
		try {
			const r = await post<DashboardState>("mails/dashboard");
			if (r.ok) {
				setDash(r);
				setError(null);
			} else if (!quiet) setError(r.message ?? r.error);
		} catch (e) {
			if (!quiet) setError(errorText(e));
		}
	}, []);

	React.useEffect(() => {
		void reloadDash();
	}, [reloadDash]);

	// Hash von außen geändert (z. B. Link aus einer anderen Seite)
	React.useEffect(() => {
		const h = () => setRoute(parseHash(window.location.hash, start));
		window.addEventListener("hashchange", h);
		return () => window.removeEventListener("hashchange", h);
	}, [start]);

	const go = React.useCallback((r: Route) => {
		writeHash(r);
		setRoute(r);
		scrollToTop();
	}, []);

	/** Zählt hoch, wenn ein Klick auf den aktiven Bereich ihn frisch öffnet (Entwürfe, Suche und Filter sind dann weg) */
	const [visit, setVisit] = React.useState(0);

	const css = <style>{ADMIN_CSS + EDITOR_CSS + UI_CSS + APP_CSS}</style>;
	if (error)
		return (
			<div className="sm sm-app eda">
				{css}
				<div className="sm-notice sm-notice--error">E-Mails: {error}</div>
			</div>
		);
	if (!dash)
		return (
			<div className="sm sm-app eda">
				{css}
				<p className="sm-sub">Lade …</p>
			</div>
		);

	const isAdmin = dash.isAdmin;
	const current = allowedRoute(route, isAdmin);
	const visible = visibleSections(isAdmin);
	const items: NavItem<Section>[] = NAV.filter((n) => visible.includes(n.id)).map((n) => ({
		id: n.id,
		label: n.label,
		icon: n.icon,
		bottom: n.bottom,
		...(n.id === "geplant" ? { badge: dash.queue.fehlgeschlagen + dash.queue.pruefen || undefined } : {}),
		...(n.id === "mails" && dash.vorschlaege.length ? { badge: dash.vorschlaege.length, badgeTone: "warn" as const, badgeLabel: dash.vorschlaege.length === 1 ? "1 KI-Vorschlag wartet" : `${dash.vorschlaege.length} KI-Vorschläge warten` } : {}),
	}));
	const toOverview = (id: Section, { discarded }: NavigateInfo) => {
		if (id === current.section) {
			if (isOverview(current, window.location.hash) && !discarded) return;
			setVisit((v) => v + 1);
		}
		go({ section: id });
	};
	const props: SectionProps = { go, isAdmin, dash, reloadDash, intro: NAV.find((n) => n.id === current.section)!.intro };

	return (
		<div className="sm sm-app eda">
			{css}
			<AdminShell items={items} active={current.section} navLabel="Bereiche der E-Mails" onNavigate={toOverview}>
				<React.Fragment key={visit}>
				{current.section === "dashboard" && <DashboardSection {...props} />}
				{current.section === "mails" && (current.mail ? <Editor key={`${current.mail.id}:${current.mail.anrede}`} id={current.mail.id} anrede={current.mail.anrede} {...props} /> : <MailListSection key={current.gruppe ?? ""} gruppe={current.gruppe} {...props} />)}
				{current.section === "geplant" && <QueueSection {...props} />}
				{current.section === "versand" && <VersandSection {...props} />}
				{current.section === "protokoll" && <ProtokollSection {...props} />}
				{current.section === "einstellungen" && <EinstellungenSection {...props} />}
				</React.Fragment>
			</AdminShell>
		</div>
	);
}

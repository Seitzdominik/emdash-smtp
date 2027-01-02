import type * as React from "react";
import type { DashboardState } from "../../plugin";
import type { Route } from "../route";
import { Chip, type Crumb } from "../ui";
import { createElement } from "react";

export interface SectionProps {
	go: (r: Route) => void;
	isAdmin: boolean;
	dash: DashboardState;
	/** `quiet`: nur die Zahlen auffrischen. Klappt das nicht, bleibt die Seite stehen (offene Entwürfe im Editor). */
	reloadDash: (opts?: { quiet?: boolean }) => Promise<void>;
	/** Satz unter der Überschrift des Bereichs */
	intro: string;
}

/** Erster Eintrag im Breadcrumb: das Plugin, führt zum Dashboard */
export function rootCrumb(go: SectionProps["go"]): Crumb {
	return { label: "E-Mails", onClick: () => go({ section: "dashboard" }) };
}

/**
 * Status des Versands in der Kopfzeile. Für Admins klickbar (§ 11.2): führt zu Versand, wo man ihn ändert.
 * Redakteur:innen sehen Versand nicht, für sie bleibt es eine Anzeige.
 */
export function sendStatus(dash: DashboardState, go?: SectionProps["go"]): React.ReactNode {
	const ready = dash.setup.ready;
	const onClick = go && dash.isAdmin ? () => go({ section: "versand" }) : undefined;
	return createElement(Chip, { tone: ready ? "ok" : "error", onClick, label: onClick ? "Zum Versand" : undefined, children: ready ? "Versand aktiv" : "Versand nicht eingerichtet" });
}

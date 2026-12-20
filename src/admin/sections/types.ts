import type * as React from "react";
import type { DashboardState } from "../../plugin";
import type { Route } from "../route";
import { Chip, type Crumb } from "../ui";
import { createElement } from "react";

export interface SectionProps {
	go: (r: Route) => void;
	isAdmin: boolean;
	dash: DashboardState;
	reloadDash: () => Promise<void>;
	/** Satz unter der Überschrift des Bereichs */
	intro: string;
}

/** Erster Eintrag im Breadcrumb: das Plugin, führt zum Dashboard */
export function rootCrumb(go: SectionProps["go"]): Crumb {
	return { label: "E-Mails", onClick: () => go({ section: "dashboard" }) };
}

/** Status des Versands in der Kopfzeile */
export function sendStatus(dash: DashboardState): React.ReactNode {
	return dash.setup.ready ? createElement(Chip, { tone: "ok", children: "Versand aktiv" }) : createElement(Chip, { tone: "error", children: "Versand nicht eingerichtet" });
}

/**
 * Listen nach UI-Leitfaden §4: Gruppe mit Überschrift, feiner Linie und Card; jede Zeile mit Icon für die Art,
 * ganz klickbar (Hover, Stift am Ende), Badges nur für Abweichungen.
 */
import * as React from "react";
import { Icon, type IconName } from "./icons";

/**
 * Gruppe mit Überschrift. `anchor`: id des Abschnitts, damit man ihn ansteuern kann (scrollt mit Abstand zur
 * Kopfzeile). Mit `open`/`onToggle` zuklappbar: die Überschrift wird ein Knopf mit Pfeil, aria-expanded und
 * aria-controls. `plain`: Inhalt ohne Card (z. B. für Unterkategorien mit eigenen Cards).
 */
export function ListGroup(props: { title: string; count?: number; anchor?: string; open?: boolean; onToggle?: () => void; plain?: boolean; children: React.ReactNode }) {
	const id = React.useId();
	const bodyId = `${id}-inhalt`;
	const collapsible = props.onToggle !== undefined;
	const open = !collapsible || props.open !== false;
	const label = (
		<>
			{props.title}
			{props.count !== undefined && (
				<span className="eda-group__count">
					<span className="eda-sr">: </span>
					{props.count}
				</span>
			)}
		</>
	);
	return (
		<section className="eda-group" aria-labelledby={id} id={props.anchor} tabIndex={props.anchor ? -1 : undefined}>
			<h3 id={id} className="eda-group__title">
				{collapsible ? (
					<button type="button" className="eda-group__toggle" aria-expanded={open} aria-controls={bodyId} onClick={props.onToggle}>
						<Icon name={open ? "chevronDown" : "chevronRight"} size={16} />
						{label}
					</button>
				) : (
					label
				)}
			</h3>
			<div id={bodyId} className="eda-group__body" hidden={!open}>
				{props.plain ? props.children : <ul className="eda-card eda-card--flush eda-rows">{props.children}</ul>}
			</div>
		</section>
	);
}

/** Unterkategorie innerhalb einer Gruppe: kleine Überschrift, darunter eine Card mit Zeilen */
export function ListSubgroup({ title, count, children }: { title: string; count?: number; children: React.ReactNode }) {
	const id = React.useId();
	return (
		<div className="eda-subgroup" role="group" aria-labelledby={id}>
			<h4 id={id} className="eda-subgroup__title">
				{title}
				{count !== undefined && (
					<span className="eda-group__count">
						<span className="eda-sr">: </span>
						{count}
					</span>
				)}
			</h4>
			<ul className="eda-card eda-card--flush eda-rows">{children}</ul>
		</div>
	);
}

export function ListRow(props: { icon: IconName; iconLabel: string; title: string; sub?: React.ReactNode; badges?: React.ReactNode; onClick: () => void; actionLabel?: string }) {
	return (
		<li>
			<button type="button" className="eda-row" onClick={props.onClick} aria-label={props.actionLabel ? `${props.title}: ${props.actionLabel}` : undefined}>
				<span className="eda-row__icon" title={props.iconLabel}>
					<Icon name={props.icon} />
					<span className="eda-sr">{props.iconLabel}</span>
				</span>
				<span className="eda-row__text">
					<strong>{props.title}</strong>
					{props.sub && <span className="eda-row__sub">{props.sub}</span>}
				</span>
				{props.badges && <span className="eda-row__badges">{props.badges}</span>}
				<span className="eda-row__edit">
					<Icon name="pencil" size={16} />
				</span>
			</button>
		</li>
	);
}

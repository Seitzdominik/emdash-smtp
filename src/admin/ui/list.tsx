/**
 * Listen nach UI-Leitfaden §4: Gruppe mit Überschrift, feiner Linie und Card; jede Zeile mit Icon für die Art,
 * ganz klickbar (Hover, Stift am Ende), Badges nur für Abweichungen.
 */
import * as React from "react";
import { Icon, type IconName } from "./icons";

/** `anchor`: id des Abschnitts, damit man ihn ansteuern kann (scrollt mit Abstand zur Kopfzeile) */
export function ListGroup({ title, count, anchor, children }: { title: string; count?: number; anchor?: string; children: React.ReactNode }) {
	const id = React.useId();
	return (
		<section className="eda-group" aria-labelledby={id} id={anchor} tabIndex={anchor ? -1 : undefined}>
			<h3 id={id} className="eda-group__title">
				{title}
				{count !== undefined && (
					<span className="eda-group__count">
						<span className="eda-sr">: </span>
						{count}
					</span>
				)}
			</h3>
			<ul className="eda-card eda-card--flush eda-rows">{children}</ul>
		</section>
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

/**
 * Info-Button (UI-Leitfaden § 11.4, ab 0.5.0): i im Kreis, öffnet ein kleines Popover mit Erklärung. Per Tastatur
 * erreichbar (Enter/Leertaste öffnen, der Fokus springt ins Popover, Escape und Klick daneben schließen, der Fokus
 * kehrt zum Button zurück). aria-expanded und aria-controls am Button.
 *
 * Unter einer Überschrift steht höchstens ein Satz; alles, was man einmal liest und danach nicht mehr, kommt hier
 * hinein. Warnungen, die jetzt eine Entscheidung verlangen, gehören nicht hinter den Info-Button.
 */
import * as React from "react";
import { buttonClass } from "./button";
import { Popover } from "./controls";
import { Icon } from "./icons";

export function InfoButton(props: {
	/** Beschriftung des Buttons für Screenreader und Tooltip, z. B. „Mehr zum Versand“ */
	label: string;
	/** Überschrift im Popover */
	title?: string;
	children: React.ReactNode;
	align?: "start" | "end";
}) {
	return (
		<Popover
			label={props.title ?? props.label}
			align={props.align}
			className="eda-info__pop"
			wrapClassName="eda-info"
			initialFocus="box"
			trigger={(t) => (
				<button type="button" ref={t.ref} className="eda-info__btn" aria-label={props.label} title={props.label} aria-expanded={t["aria-expanded"]} aria-haspopup="dialog" aria-controls={t["aria-controls"]} onClick={t.toggle}>
					<Icon name="info" size={16} />
				</button>
			)}
		>
			{(close) => (
				<div className="eda-info__body">
					{props.title && <p className="eda-info__title">{props.title}</p>}
					<div className="eda-info__text">{props.children}</div>
					<button type="button" className={buttonClass("icon", "sm", "eda-info__close")} aria-label="Schließen" title="Schließen" onClick={close}>
						<Icon name="close" size={14} />
					</button>
				</div>
			)}
		</Popover>
	);
}

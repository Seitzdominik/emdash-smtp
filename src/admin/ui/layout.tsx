/**
 * Seitenlayout (UI-Leitfaden § 11.1, ab 0.5.0): Hauptteil und Seitenspalte im Verhältnis 3:1, und die Card mit
 * Aktionen in der Titelleiste.
 */
import * as React from "react";
import { InfoButton } from "./info";

/**
 * Hauptteil links (3/4), Seitenspalte rechts (1/4, mindestens 260 px, sticky unter der Kopfzeile). Ist das Plugin
 * schmaler als etwa 1100 px (Container `eda`), rutscht die Seitenspalte unter den Hauptteil.
 *
 * In die Seitenspalte gehört, was man im Blick behalten muss: „Zu erledigen“ im Dashboard, Eckdaten im Detail,
 * die Live-Zusammenfassung mit Speichern im Formular, die Vorschau im Mail-Editor.
 *
 * `asideWidth`: eigene Spaltenbreite (CSS-Wert im Raster), z. B. „minmax(340px,480px)“ für eine Mail-Vorschau.
 * `scroll`: Seitenspalte höchstens so hoch wie das Fenster und selbst scrollbar (bei langen Inhalten wie einer
 * Vorschau; Popover darin werden dann am Rand abgeschnitten).
 */
export function MainAside(props: { children: React.ReactNode; aside: React.ReactNode; asideLabel: string; asideWidth?: string; scroll?: boolean; className?: string }) {
	const style = props.asideWidth ? ({ "--eda-aside": props.asideWidth } as React.CSSProperties) : undefined;
	return (
		<div className={`eda-split${props.className ? ` ${props.className}` : ""}`} style={style}>
			<div className="eda-split__main">{props.children}</div>
			<aside className={`eda-split__aside${props.scroll ? " eda-split__aside--scroll" : ""}`} aria-label={props.asideLabel}>
				{props.aside}
			</aside>
		</div>
	);
}

type CardTag = "section" | "div" | "form";

/**
 * Card mit Titelleiste: links Titel (mit Info-Button für längere Erklärungen) und höchstens ein Satz darunter,
 * rechts die Aktionen der Card. `flush`: Inhalt ohne Innenabstand (z. B. Zeilen einer Liste).
 */
export function Card(
	props: {
		title?: React.ReactNode;
		intro?: React.ReactNode;
		/** Inhalt des Info-Buttons neben dem Titel */
		info?: React.ReactNode;
		/** Beschriftung des Info-Buttons, Standard „Mehr zu <Titel>“ */
		infoLabel?: string;
		actions?: React.ReactNode;
		flush?: boolean;
		as?: CardTag;
		children?: React.ReactNode;
		className?: string;
	} & Omit<React.HTMLAttributes<HTMLElement> & React.FormHTMLAttributes<HTMLFormElement>, "title" | "children" | "className">,
) {
	const { title, intro, info, infoLabel, actions, flush, as = "section", children, className, ...rest } = props;
	const id = React.useId();
	const Tag = as as "section";
	const hasHead = title !== undefined || actions !== undefined;
	return (
		<Tag className={`eda-card${flush ? " eda-card--flush" : ""}${className ? ` ${className}` : ""}`} aria-labelledby={title !== undefined && as !== "div" ? id : undefined} {...rest}>
			{hasHead && (
				<div className="eda-card__head">
					<div className="eda-card__titles">
						{title !== undefined && (
							<div className="eda-card__title">
								<h3 id={id}>{title}</h3>
								{info && (
									<InfoButton label={infoLabel ?? `Mehr zu ${typeof title === "string" ? title : "diesem Abschnitt"}`} title={typeof title === "string" ? title : undefined}>
										{info}
									</InfoButton>
								)}
							</div>
						)}
						{intro && <p className="eda-card__intro">{intro}</p>}
					</div>
					{actions && <div className="eda-card__actions">{actions}</div>}
				</div>
			)}
			{children}
		</Tag>
	);
}

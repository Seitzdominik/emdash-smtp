/**
 * Listen nach UI-Leitfaden §4 und § 11.5: Gruppe mit Überschrift, feiner Linie und Card; jede Zeile mit Icon für die
 * Art, ganz klickbar (Hover, Stift bzw. Pfeil am Ende), Badges nur für Abweichungen.
 *
 * Zeilen haben feste Maße (12 px oben/unten, 16 px seitlich, Mindesthöhe 56 px) und ein Spalten-Raster. Das Raster
 * gilt für alle Zeilen darunter, wenn es an der Gruppe (`columns`) bzw. mit <ListCard columns> gesetzt ist; die
 * Überschrift der Gruppe steht 16 px eingerückt, bündig zur ersten Spalte.
 */
import * as React from "react";
import { Button } from "./button";
import { Icon, type IconName } from "./icons";

/**
 * Spalten-Template einer Zeile (CSS grid-template-columns), z. B. „auto minmax(0,2fr) 110px 90px auto auto“.
 * Reihenfolge der Spalten: Icon (falls gesetzt), Titel, `cells`, Badges, Stift/Pfeil.
 */
export type RowColumns = string;

const colsStyle = (columns?: RowColumns) => (columns ? ({ "--eda-row-cols": columns } as React.CSSProperties) : undefined);

/**
 * Gruppe mit Überschrift. `anchor`: id des Abschnitts, damit man ihn ansteuern kann (scrollt mit Abstand zur
 * Kopfzeile). Mit `open`/`onToggle` zuklappbar: die Überschrift wird ein Button mit Pfeil, aria-expanded und
 * aria-controls. `plain`: Inhalt ohne Card (z. B. für Unterkategorien mit eigenen Cards).
 *
 * `variant="card"` (ab 0.5.4, z. B. für Detailseiten): Der ganze Abschnitt ist eine Card, die Überschrift steht darin
 * (normale Schreibweise), `summary` rechts in derselben Zeile. Zugeklappt bleibt nur die Kopfzeile. Die ganze
 * Kopfzeile ist der Button; die Zusammenfassung gehört zu seinem Namen („Positionen, 1 Position · 29,00 €“).
 * Inhalt: Zeilen (<ListRow>) ohne weitere Card, mit `plain` beliebiger Inhalt mit Innenabstand. Mehrere Card-Gruppen
 * untereinander in <ListGroupStack>, dann stehen sie 8 px auseinander.
 */
export function ListGroup(props: {
	title: string;
	count?: number;
	anchor?: string;
	open?: boolean;
	onToggle?: () => void;
	plain?: boolean;
	columns?: RowColumns;
	variant?: "default" | "card";
	summary?: React.ReactNode;
	children: React.ReactNode;
}) {
	const id = React.useId();
	const bodyId = `${id}-inhalt`;
	const collapsible = props.onToggle !== undefined;
	const open = !collapsible || props.open !== false;
	const card = props.variant === "card";
	const count = props.count !== undefined && (
		<span className="eda-group__count">
			<span className="eda-sr">: </span>
			{props.count}
		</span>
	);

	if (card) {
		const hasSummary = props.summary !== undefined && props.summary !== null && props.summary !== false && props.summary !== "";
		const inner = (
			<>
				{collapsible && <Icon name={open ? "chevronDown" : "chevronRight"} size={16} />}
				<span className="eda-group__name">
					{props.title}
					{count}
				</span>
				{hasSummary && (
					<span className="eda-group__summary">
						<span className="eda-sr">, </span>
						{props.summary}
					</span>
				)}
			</>
		);
		return (
			<section className="eda-group eda-group--card" aria-labelledby={id} id={props.anchor} tabIndex={props.anchor ? -1 : undefined} style={colsStyle(props.columns)}>
				<h3 id={id} className="eda-group__head">
					{collapsible ? (
						<button type="button" className="eda-group__headbtn" aria-expanded={open} aria-controls={bodyId} onClick={props.onToggle}>
							{inner}
						</button>
					) : (
						<span className="eda-group__headbtn">{inner}</span>
					)}
				</h3>
				<div id={bodyId} className="eda-group__cardbody" hidden={!open}>
					{props.plain ? <div className="eda-group__content">{props.children}</div> : <ul className="eda-rows">{props.children}</ul>}
				</div>
			</section>
		);
	}

	const label = (
		<>
			{props.title}
			{count}
		</>
	);
	return (
		<section className="eda-group" aria-labelledby={id} id={props.anchor} tabIndex={props.anchor ? -1 : undefined} style={colsStyle(props.columns)}>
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

/** Mehrere Card-Gruppen untereinander, 8 px Abstand (ab 0.5.4) */
export function ListGroupStack({ label, children }: { label?: string; children: React.ReactNode }) {
	return (
		<div className="eda-groupstack" role={label ? "group" : undefined} aria-label={label}>
			{children}
		</div>
	);
}

/** Unterkategorie innerhalb einer Gruppe: kleine Überschrift, darunter eine Card mit Zeilen */
export function ListSubgroup({ title, count, columns, children }: { title: string; count?: number; columns?: RowColumns; children: React.ReactNode }) {
	const id = React.useId();
	return (
		<div className="eda-subgroup" role="group" aria-labelledby={id} style={colsStyle(columns)}>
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

/** Card mit Zeilen ohne Gruppenüberschrift */
export function ListCard({ columns, label, children }: { columns?: RowColumns; label?: string; children: React.ReactNode }) {
	return (
		<ul className="eda-card eda-card--flush eda-rows" aria-label={label} style={colsStyle(columns)}>
			{children}
		</ul>
	);
}

/**
 * Hinweis unter dem Titel einer Zeile: Punkt in Gelb (`warn`), Rot (`error`), Grün (`ok`, z. B. „Bezahlt“) oder Grau
 * (`neutral`, z. B. „Verkauf aus“). Der Text sagt immer, worum es geht. Screenreader hören davor „Hinweis:“ bzw.
 * „Fehler:“, bei `ok` und `neutral` nur den Text.
 */
export interface RowHint {
	tone: "warn" | "error" | "ok" | "neutral";
	text: string;
}

const HINT_PREFIX = { warn: ", Hinweis: ", error: ", Fehler: ", ok: ", ", neutral: ", " } as const;

const filled = (n: React.ReactNode) => n !== undefined && n !== null && n !== false && n !== "";

/** Bild oder Symbol am Anfang der Zeile. Lädt das Bild nicht, steht dort das Symbol. */
function RowLead({ icon, image, label, size }: { icon?: IconName; image?: string; label?: string; size: "md" | "lg" }) {
	const [broken, setBroken] = React.useState<string | null>(null);
	const px = size === "lg" ? 48 : 32;
	const showImage = Boolean(image) && broken !== image;
	return (
		<span className={`eda-row__icon${size === "lg" ? " eda-row__icon--lg" : ""}`} title={label}>
			{showImage ? (
				<img className="eda-row__img" src={image} alt="" width={px} height={px} loading="lazy" decoding="async" onError={() => setBroken(image!)} />
			) : (
				icon && (size === "lg" ? <Icon name={icon} size={22} /> : <Icon name={icon} />)
			)}
			{label && <span className="eda-sr">{label}</span>}
		</span>
	);
}

/**
 * Zeile einer Liste. Die ganze Zeile ist ein Button (`onClick`) bzw. Link (`href`); am Ende Stift (`end="edit"`,
 * Standard) oder Pfeil (`end="open"`). `cells`: weitere Spalten nach dem Titel (z. B. Datum, Betrag), bündig nach
 * dem Raster der Gruppe. Ohne `onClick`/`href` ist die Zeile nicht klickbar und hat kein Zeichen am Ende.
 *
 * Der Text steht von oben nach unten: `eyebrow` (Art), `title`, `sub`, `hints`. Screenreader lesen ihn genauso, er
 * gehört ganz zum Namen des Links bzw. Buttons („Digital, Grundkurs, Hinweis: Leistungsart fehlt“).
 */
export function ListRow(props: {
	icon?: IconName;
	iconLabel?: string;
	/**
	 * Adresse eines Bilds statt des Symbols, am besten schon klein geladen (96 px für 48 px). `icon` trotzdem setzen: Es
	 * erscheint, wenn das Bild fehlt oder nicht lädt.
	 */
	image?: string;
	/**
	 * Größe von Bild bzw. Symbol: `md` 32 px (Standard), `lg` 48 px. In einer Liste für alle Zeilen gleich setzen, sonst
	 * stehen die Titel nicht bündig. Mit eigenem Spaltenkopf im Raster die feste Breite angeben, nicht `auto`.
	 */
	iconSize?: "md" | "lg";
	title: React.ReactNode;
	sub?: React.ReactNode;
	cells?: React.ReactNode[];
	badges?: React.ReactNode;
	onClick?: () => void;
	href?: string;
	/** Zusatz für Screenreader, z. B. „bearbeiten“ */
	actionLabel?: string;
	end?: "edit" | "open";
	/** Raster nur für diese Zeile (sonst von Gruppe bzw. Card) */
	columns?: RowColumns;
	/** Graue Schrift direkt über dem Titel, z. B. die Art („Digital“, „Ware · 7 %“). Nur Text, nichts Klickbares. */
	eyebrow?: React.ReactNode;
	/** Hinweise unter dem Titel, nebeneinander, jeder mit eigenem Punkt. Nur bei Bedarf; leer = keine Zeile. */
	hints?: RowHint[];
}) {
	const clickable = Boolean(props.onClick || props.href);
	const lead = Boolean(props.icon || props.image);
	const large = lead && props.iconSize === "lg";
	const inner = (
		<>
			{lead && <RowLead icon={props.icon} image={props.image} label={props.iconLabel} size={large ? "lg" : "md"} />}
			<span className="eda-row__text">
				{filled(props.eyebrow) && (
					<span className="eda-row__eyebrow">
						{props.eyebrow}
						<span className="eda-sr">, </span>
					</span>
				)}
				<strong>{props.title}</strong>
				{props.sub && <span className="eda-row__sub">{props.sub}</span>}
				{props.hints && props.hints.length > 0 && (
					<span className="eda-row__hints">
						{props.hints.map((hint, i) => (
							<span key={i} className={`eda-row__hint eda-row__hint--${hint.tone}`}>
								<span className="eda-sr">{HINT_PREFIX[hint.tone]}</span>
								{hint.text}
							</span>
						))}
					</span>
				)}
				{props.actionLabel && clickable && <span className="eda-sr">: {props.actionLabel}</span>}
			</span>
			{props.cells?.map((c, i) => (
				<span key={i} className="eda-row__cell">
					{c}
				</span>
			))}
			<span className="eda-row__badges">{props.badges}</span>
			<span className="eda-row__edit" aria-hidden="true">
				{clickable && <Icon name={props.end === "open" ? "chevronRight" : "pencil"} size={16} />}
			</span>
		</>
	);
	const style = colsStyle(props.columns);
	const cls = `eda-row${lead ? "" : " eda-row--noicon"}${large ? " eda-row--lg" : ""}`;
	return (
		<li>
			{props.href ? (
				<a className={cls} href={props.href} style={style}>
					{inner}
				</a>
			) : props.onClick ? (
				<button type="button" className={cls} onClick={props.onClick} style={style}>
					{inner}
				</button>
			) : (
				<div className={`${cls} eda-row--static`} style={style}>
					{inner}
				</div>
			)}
		</li>
	);
}

/** Leerer Zustand einer Liste: ein Satz und, wo es passt, ein Button (z. B. „Filter zurücksetzen“, „Neuer Vertrag“) */
export function ListEmpty({ text, action }: { text: React.ReactNode; action?: { label: string; onClick: () => void; icon?: IconName; primary?: boolean } }) {
	return (
		<div className="eda-empty" role="status">
			<p>{text}</p>
			{action && (
				<Button variant={action.primary ? "primary" : "secondary"} icon={action.icon} onClick={action.onClick}>
					{action.label}
				</Button>
			)}
		</div>
	);
}

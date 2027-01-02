/**
 * „Braucht Aktion“ als Klickzeile (UI-Leitfaden § 11.6, ab 0.5.0): Icon in Art und Farbe, ein Satz, eine graue
 * Meta-Zeile, Pfeil. Die ganze Zeile öffnet den Datensatz bzw. den Ort, an dem man es erledigt; in der Zeile gibt
 * es keine eigenen Buttons. Derselbe Baustein dient für „Zu erledigen“ im Dashboard und für Hinweise über Listen.
 */
import * as React from "react";
import { Icon, type IconName } from "./icons";

export type ActionTone = "error" | "warn" | "info" | "ok";

const TONE_ICON: Record<ActionTone, IconName> = { error: "alert", warn: "alert", info: "info", ok: "check" };
export const TONE_LABEL: Record<ActionTone, string> = { error: "Blockiert den Betrieb", warn: "Sollte erledigt werden", info: "Hinweis", ok: "In Ordnung" };

export interface ActionRowProps {
	tone: ActionTone;
	/** Art des Hinweises; Standard je Ton (Warndreieck, i, Haken) */
	icon?: IconName;
	/**
	 * Was Screenreader vor dem Titel vorlesen (auch Tooltip am Icon). Standard je Ton aus TONE_LABEL; bei `error` steht
	 * dort „Blockiert den Betrieb“, für kleinere Fehler also z. B. „Fehler“ setzen.
	 */
	toneLabel?: string;
	/** Der eine Satz, z. B. „W-2026-00002 · Jörg Müßig · Bestellung 2026-00004“ */
	title: React.ReactNode;
	/** Graue Zeile darunter, z. B. Datum und Stand */
	meta?: React.ReactNode;
	onClick?: () => void;
	href?: string;
	/** Zusatz für Screenreader, wohin die Zeile führt, z. B. „Bestellung öffnen“ */
	actionLabel?: string;
	/** `actionLabel` auch sichtbar vor dem Pfeil zeigen, z. B. „Ansehen“ */
	actionVisible?: boolean;
}

/** Sortierung „rot vor gelb“: Fehler, Warnung, Hinweis, in Ordnung (stabil innerhalb eines Tons) */
export function sortByTone<T extends { tone: ActionTone }>(items: T[]): T[] {
	const order: Record<ActionTone, number> = { error: 0, warn: 1, info: 2, ok: 3 };
	return items.map((it, i) => [it, i] as const).sort((a, b) => order[a[0].tone] - order[b[0].tone] || a[1] - b[1]).map(([it]) => it);
}

export function ActionRow(props: ActionRowProps) {
	const clickable = Boolean(props.onClick || props.href);
	const toneLabel = props.toneLabel ?? TONE_LABEL[props.tone];
	const inner = (
		<>
			<span className="eda-arow__icon" title={toneLabel}>
				<Icon name={props.icon ?? TONE_ICON[props.tone]} size={16} />
				<span className="eda-sr">{toneLabel}: </span>
			</span>
			<span className="eda-arow__text">
				<span className="eda-arow__title">{props.title}</span>
				{props.meta && <span className="eda-arow__meta">{props.meta}</span>}
				{props.actionLabel && clickable && !props.actionVisible && <span className="eda-sr"> – {props.actionLabel}</span>}
			</span>
			{clickable &&
				(props.actionVisible && props.actionLabel ? (
					<span className="eda-arow__cta">
						{props.actionLabel}
						<Icon name="chevronRight" size={16} className="eda-arow__go" />
					</span>
				) : (
					<Icon name="chevronRight" size={16} className="eda-arow__go" />
				))}
		</>
	);
	const cls = `eda-arow eda-arow--${props.tone}`;
	return (
		<li className="eda-arows__item">
			{props.href ? (
				<a className={cls} href={props.href}>
					{inner}
				</a>
			) : props.onClick ? (
				<button type="button" className={cls} onClick={props.onClick}>
					{inner}
				</button>
			) : (
				<div className={cls}>{inner}</div>
			)}
		</li>
	);
}

/**
 * Liste von Klickzeilen. `progress`: Fortschritt darüber, z. B. „Bereit für den Livebetrieb 9/16“. `empty`: Satz,
 * wenn nichts zu tun ist.
 */
export function ActionList(props: { items?: ActionRowProps[]; children?: React.ReactNode; progress?: { done: number; total: number; label: string }; empty?: React.ReactNode; label?: string }) {
	const rows = props.items?.map((it, i) => <ActionRow key={i} {...it} />);
	const hasRows = (rows && rows.length > 0) || React.Children.count(props.children) > 0;
	return (
		<div className="eda-alist">
			{props.progress && <Progress {...props.progress} />}
			{hasRows ? (
				<ul className="eda-arows" aria-label={props.label}>
					{rows}
					{props.children}
				</ul>
			) : (
				props.empty && <p className="eda-alist__empty">{props.empty}</p>
			)}
		</div>
	);
}

export function Progress({ done, total, label }: { done: number; total: number; label: string }) {
	const pct = total > 0 ? Math.round((Math.min(done, total) / total) * 100) : 0;
	return (
		<div className="eda-progress">
			<div className="eda-progress__label">
				<span>{label}</span>
				<span>
					{done}/{total}
				</span>
			</div>
			<div className="eda-progress__bar" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={total} aria-valuenow={Math.min(done, total)} aria-valuetext={`${done} von ${total}`}>
				<span style={{ width: `${pct}%` }} />
			</div>
		</div>
	);
}

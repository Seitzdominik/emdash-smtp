/**
 * Dashboard-Bausteine (UI-Leitfaden §3): Statusliste mit Weg zur Lösung, Kennzahlen, Balkendiagramm,
 * Abkürzungs-Cards. Ohne Abhängigkeit zum Plugin; das Diagramm ist reines SVG mit Tabelle für Screenreader.
 */
import * as React from "react";
import { Icon, type IconName } from "./icons";

export type Tone = "ok" | "warn" | "error";

export interface StatusItem {
	tone: Tone;
	title: string;
	text?: React.ReactNode;
	action?: { label: string; onClick?: () => void; href?: string };
}

const TONE_ICON: Record<Tone, IconName> = { ok: "check", warn: "alert", error: "alert" };
const TONE_LABEL: Record<Tone, string> = { ok: "In Ordnung", warn: "Sollte erledigt werden", error: "Blockiert den Betrieb" };

export function StatusList({ items }: { items: StatusItem[] }) {
	return (
		<ul className="eda-statuslist">
			{items.map((s, i) => (
				<li key={`${s.title}-${i}`} className={`eda-statuslist__item eda-statuslist__item--${s.tone}`}>
					<span className="eda-statuslist__icon" title={TONE_LABEL[s.tone]}>
						<Icon name={TONE_ICON[s.tone]} size={16} />
						<span className="eda-sr">{TONE_LABEL[s.tone]}:</span>
					</span>
					<span className="eda-statuslist__text">
						<strong>{s.title}</strong>
						{s.text && <span>{s.text}</span>}
					</span>
					{s.action &&
						(s.action.href ? (
							<a className="eda-btn eda-btn--sm" href={s.action.href}>
								{s.action.label}
								<Icon name="chevronRight" size={14} />
							</a>
						) : (
							<button type="button" className="eda-btn eda-btn--sm" onClick={s.action.onClick}>
								{s.action.label}
								<Icon name="chevronRight" size={14} />
							</button>
						))}
				</li>
			))}
		</ul>
	);
}

export interface Stat {
	label: string;
	value: string | number;
	sub?: string;
	tone?: Tone;
}

export function StatGrid({ stats }: { stats: Stat[] }) {
	return (
		<dl className="eda-stats">
			{stats.map((s) => (
				<div key={s.label} className={`eda-stat${s.tone ? ` eda-stat--${s.tone}` : ""}`}>
					<dt>{s.label}</dt>
					<dd>
						<strong>{s.value}</strong>
						{s.sub && <span>{s.sub}</span>}
					</dd>
				</div>
			))}
		</dl>
	);
}

export interface BarDatum {
	label: string;
	/** Kurzlabel unter dem Balken (z. B. Tag) */
	short: string;
	values: number[];
}

/**
 * Gestapelte Balken (z. B. versendet + fehlgeschlagen pro Tag). Farben über CSS-Klassen eda-bar--0/1.
 */
export function BarChart({ data, series, title, height = 140 }: { data: BarDatum[]; series: string[]; title: string; height?: number }) {
	const max = Math.max(1, ...data.map((d) => d.values.reduce((a, b) => a + b, 0)));
	const w = 100 / Math.max(1, data.length);
	const scale = (v: number) => (v / max) * (height - 18);
	return (
		<figure className="eda-chart">
			<svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" role="img" aria-label={title} className="eda-chart__svg" style={{ height }}>
				<line x1="0" x2="100" y1={height - 16} y2={height - 16} className="eda-chart__axis" vectorEffect="non-scaling-stroke" />
				{data.map((d, i) => {
					let y = height - 16;
					return (
						<g key={d.label}>
							<title>{`${d.label}: ${d.values.map((v, j) => `${v} ${series[j]}`).join(", ")}`}</title>
							{d.values.map((v, j) => {
								const h = scale(v);
								y -= h;
								return v > 0 ? <rect key={j} className={`eda-bar--${j}`} x={i * w + w * 0.18} width={w * 0.64} y={y} height={h} rx="0.6" /> : null;
							})}
						</g>
					);
				})}
			</svg>
			<div className="eda-chart__labels" aria-hidden="true">
				{data.map((d, i) => (
					<span key={d.label} style={{ visibility: i % 2 === data.length % 2 ? "hidden" : undefined }}>
						{d.short}
					</span>
				))}
			</div>
			<figcaption className="eda-chart__legend">
				{series.map((s, j) => (
					<span key={s}>
						<i className={`eda-bar--${j}`} />
						{s}
					</span>
				))}
			</figcaption>
			<table className="eda-sr">
				<caption>{title}</caption>
				<thead>
					<tr>
						<th>Tag</th>
						{series.map((s) => (
							<th key={s}>{s}</th>
						))}
					</tr>
				</thead>
				<tbody>
					{data.map((d) => (
						<tr key={d.label}>
							<td>{d.label}</td>
							{d.values.map((v, j) => (
								<td key={j}>{v}</td>
							))}
						</tr>
					))}
				</tbody>
			</table>
		</figure>
	);
}

export interface Shortcut {
	icon: IconName;
	title: string;
	text: string;
	onClick: () => void;
}

export function Shortcuts({ items }: { items: Shortcut[] }) {
	return (
		<div className="eda-shortcuts">
			{items.map((s) => (
				<button key={s.title} type="button" className="eda-shortcut" onClick={s.onClick}>
					<span className="eda-shortcut__icon">
						<Icon name={s.icon} />
					</span>
					<span className="eda-shortcut__text">
						<strong>{s.title}</strong>
						<span>{s.text}</span>
					</span>
					<Icon name="chevronRight" size={16} className="eda-shortcut__go" />
				</button>
			))}
		</div>
	);
}

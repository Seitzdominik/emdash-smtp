/**
 * Dashboard-Bausteine (UI-Leitfaden §3, § 11.6): Statusliste aus Klickzeilen, Kennzahlen, Balkendiagramm,
 * Abkürzungs-Cards. Ohne Abhängigkeit zum Plugin; das Diagramm ist reines SVG mit Tabelle für Screenreader.
 */
import * as React from "react";
import { ActionList, sortByTone } from "./actions";
import { Icon, type IconName } from "./icons";

export type Tone = "ok" | "warn" | "error";

export interface StatusItem {
	tone: Tone;
	/** Text für Screenreader statt des Standards je Ton, siehe ActionRow */
	toneLabel?: string;
	title: string;
	text?: React.ReactNode;
	/** Wohin die Zeile führt; die ganze Zeile ist dann klickbar (ab 0.5.0 ohne eigenen Button) */
	action?: { label: string; onClick?: () => void; href?: string; /** Beschriftung auch sichtbar zeigen */ visible?: boolean };
}

/** Statusliste, ab 0.5.0 aus Klickzeilen (ActionRow): rot vor gelb, die ganze Zeile führt zur Lösung */
export function StatusList({ items, progress, empty }: { items: StatusItem[]; progress?: { done: number; total: number; label: string }; empty?: React.ReactNode }) {
	return (
		<ActionList
			progress={progress}
			empty={empty}
			items={sortByTone(items).map((s) => ({ tone: s.tone, toneLabel: s.toneLabel, title: s.title, meta: s.text, onClick: s.action?.onClick, href: s.action?.href, actionLabel: s.action?.label, actionVisible: s.action?.visible }))}
		/>
	);
}

export interface Stat {
	label: string;
	value: string | number;
	sub?: string;
	tone?: Tone;
}

/**
 * Spalten der Kennzahlen: nie eine einzelne Kachel allein in der letzten Zeile. 1–4 Kacheln bekommen genau so
 * viele gleich breite Spalten; ist der Platz knapp, werden aus 4 zwei Spalten (2×2) und aus 3 bzw. 2 eine Spalte.
 * Ab 5 Kacheln füllt das Raster automatisch auf.
 */
export function statGridClass(count: number): string {
	return count >= 1 && count <= 4 ? `eda-stats eda-stats--${count}` : "eda-stats";
}

export function StatGrid({ stats }: { stats: Stat[] }) {
	return (
		<div className="eda-statwrap">
			<dl className={statGridClass(stats.length)}>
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
		</div>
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
			{/* Hülle nötig: Eine Tabelle selbst lässt sich nicht auf 1 px stauchen und macht die Seite sonst breiter */}
			<div className="eda-sr">
				<table>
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
			</div>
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

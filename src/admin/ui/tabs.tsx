/**
 * Tab-Leiste in einer Zeile (ab 0.5.9, zuerst in Commerce und Firmendaten). Wird es eng, scrollt sie waagerecht mit
 * Verlauf am Rand, der gewählte Tab bleibt sichtbar. Pfeiltasten, Pos1 und Ende wechseln den Tab.
 *
 * Der Inhalt gehört in ein Element mit `role="tabpanel"`, `id={tabPanelId(prefix)}` und
 * `aria-labelledby={tabId(prefix, active)}`.
 */
import * as React from "react";

export interface TabItem<T extends string = string> {
	id: T;
	label: string;
	/** Zähler hinter dem Namen, z. B. fehlende Angaben; 0 = keiner */
	badge?: number;
	/** Text des Zählers für Screenreader, z. B. „2 Angaben fehlen“ */
	badgeLabel?: string;
}

/** An welchen Seiten die Leiste abgeschnitten ist */
export function tabEdges(scrollLeft: number, barWidth: number, scrollWidth: number): { start: boolean; end: boolean } {
	return { start: scrollLeft > 1, end: scrollLeft + barWidth < scrollWidth - 1 };
}

/** Neue Scrollposition, damit der Tab mit etwas Rand ganz zu sehen ist */
export function tabScrollLeft(scrollLeft: number, barWidth: number, left: number, width: number, margin = 16): number {
	if (left - margin < scrollLeft) return Math.max(0, left - margin);
	if (left + width + margin > scrollLeft + barWidth) return left + width + margin - barWidth;
	return scrollLeft;
}

/** Ziel einer Taste in der Leiste, null für alle anderen Tasten */
export function tabKeyTarget(key: string, index: number, count: number): number | null {
	if (key === "ArrowRight") return (index + 1) % count;
	if (key === "ArrowLeft") return (index - 1 + count) % count;
	if (key === "Home") return 0;
	if (key === "End") return count - 1;
	return null;
}

export const tabId = (prefix: string, id: string) => `${prefix}-tab-${id}`;
export const tabPanelId = (prefix: string) => `${prefix}-panel`;

/** `prefix`: eindeutig auf der Seite, daraus entstehen die ids der Tabs und des Inhalts */
export function TabBar<T extends string>(props: { prefix: string; label: string; tabs: TabItem<T>[]; active: T; onChange: (id: T) => void }) {
	const { prefix, tabs, active, onChange } = props;
	const bar = React.useRef<HTMLDivElement>(null);
	const [edges, setEdges] = React.useState({ start: false, end: false });
	const measure = React.useCallback(() => {
		const el = bar.current;
		if (!el) return;
		const next = tabEdges(el.scrollLeft, el.clientWidth, el.scrollWidth);
		setEdges((prev) => (prev.start === next.start && prev.end === next.end ? prev : next));
	}, []);
	/** Gewählten Tab ins Bild holen; verschiebt nur die Leiste, nie die Seite. offsetLeft zählt ab der Leiste (relative). */
	const reveal = React.useCallback(() => {
		const el = bar.current;
		const tab = document.getElementById(tabId(prefix, active));
		if (el && tab) el.scrollLeft = tabScrollLeft(el.scrollLeft, el.clientWidth, tab.offsetLeft, tab.offsetWidth);
		measure();
	}, [active, prefix, measure]);
	React.useLayoutEffect(reveal, [reveal, tabs.length]);
	React.useEffect(() => {
		if (!bar.current || typeof ResizeObserver === "undefined") return;
		const seen = new ResizeObserver(reveal);
		seen.observe(bar.current);
		return () => seen.disconnect();
	}, [reveal]);
	const onKeyDown = (e: React.KeyboardEvent, i: number) => {
		const next = tabKeyTarget(e.key, i, tabs.length);
		if (next === null) return;
		e.preventDefault();
		onChange(tabs[next]!.id);
		document.getElementById(tabId(prefix, tabs[next]!.id))?.focus({ preventScroll: true });
	};
	return (
		<div ref={bar} className={`eda-tabs${edges.start ? " is-cut-start" : ""}${edges.end ? " is-cut-end" : ""}`} role="tablist" aria-label={props.label} onScroll={measure}>
			{tabs.map((t, i) => (
				<button key={t.id} type="button" role="tab" id={tabId(prefix, t.id)} aria-selected={t.id === active} aria-controls={tabPanelId(prefix)} tabIndex={t.id === active ? 0 : -1} className={t.id === active ? "is-active" : undefined} onClick={() => onChange(t.id)} onKeyDown={(e) => onKeyDown(e, i)}>
					{t.label}
					{t.badge ? (
						<span className="eda-badge">
							<span aria-hidden="true">{t.badge}</span>
							<span className="eda-sr">, {t.badgeLabel ?? t.badge}</span>
						</span>
					) : null}
				</button>
			))}
		</div>
	);
}

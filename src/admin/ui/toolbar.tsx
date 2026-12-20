/**
 * Werkzeugleiste über einer Liste (UI-Leitfaden § 11.5, ab 0.5.0): links die Suche, daneben Filter-Chips (anklicken
 * zum Wählen, × zum Entfernen), rechts die Sortierung. Dazu Helfer, die Suche, Filter und Sortierung im Hash halten,
 * damit Lesezeichen und Zurück funktionieren. Andere Teile des Hashs (z. B. der Bereich) bleiben dabei stehen.
 */
import * as React from "react";
import { Popover } from "./controls";
import { Icon } from "./icons";

export interface FilterOption {
	value: string;
	label: string;
}

/** Filter ohne `options` ist ein Umschalt-Chip (an = Wert „1“), mit `options` öffnet er ein Auswahlmenü */
export interface FilterDef {
	key: string;
	label: string;
	options?: FilterOption[];
}

export type FilterState = Record<string, string>;

export interface SortDef {
	value: string;
	options: FilterOption[];
	onChange: (v: string) => void;
	label?: string;
}

/** Text eines aktiven Filters, z. B. „Herkunft: Shop“ bzw. „angepasst“; null = Wert unbekannt */
export function filterChipText(def: FilterDef, value: string): string | null {
	if (!def.options) return value ? def.label : null;
	const o = def.options.find((x) => x.value === value);
	return o ? `${def.label}: ${o.label}` : null;
}

export function ListToolbar(props: {
	search?: { value: string; onChange: (v: string) => void; label: string; placeholder?: string };
	filters?: FilterDef[];
	active?: FilterState;
	onFilters?: (next: FilterState) => void;
	sort?: SortDef;
	/** z. B. „12 Mails“ */
	count?: React.ReactNode;
}) {
	const active = props.active ?? {};
	const set = (key: string, value: string | null) => {
		const next = { ...active };
		if (value) next[key] = value;
		else delete next[key];
		props.onFilters?.(next);
	};
	const sortId = React.useId();
	return (
		<div className="eda-ltb">
			{props.search && (
				<label className="eda-ltb__search">
					<Icon name="search" size={16} />
					<span className="eda-sr">{props.search.label}</span>
					<input type="search" value={props.search.value} placeholder={props.search.placeholder ?? props.search.label} onChange={(e) => props.search!.onChange(e.target.value)} />
				</label>
			)}
			{props.filters && props.filters.length > 0 && (
				<div className="eda-ltb__chips" role="group" aria-label="Filter">
					{props.filters.filter((f) => !f.options || f.options.length > 0 || active[f.key]).map((f) => {
						const value = active[f.key];
						const text = value ? filterChipText(f, value) : null;
						if (text)
							return (
								<span key={f.key} className="eda-fchip is-on">
									<span>{text}</span>
									<button type="button" className="eda-fchip__x" aria-label={`Filter „${text}“ entfernen`} title="Filter entfernen" onClick={() => set(f.key, null)}>
										<Icon name="close" size={13} />
									</button>
								</span>
							);
						if (!f.options)
							return (
								<button key={f.key} type="button" className="eda-fchip" aria-pressed="false" onClick={() => set(f.key, "1")}>
									<Icon name="plus" size={13} />
									{f.label}
								</button>
							);
						return (
							<Popover
								key={f.key}
								label={`Filter ${f.label}`}
								role="menu"
								trigger={(t) => (
									<button type="button" ref={t.ref} className="eda-fchip" aria-expanded={t["aria-expanded"]} aria-haspopup="menu" aria-controls={t["aria-controls"]} onClick={t.toggle}>
										<Icon name="plus" size={13} />
										{f.label}
										<Icon name="chevronDown" size={13} />
									</button>
								)}
							>
								{(close) => (
									<div className="eda-menu" onKeyDown={menuKeys}>
										{f.options!.map((o) => (
											<button
												key={o.value}
												type="button"
												role="menuitem"
												className="eda-menu__item"
												onClick={() => {
													close();
													set(f.key, o.value);
												}}
											>
												{o.label}
											</button>
										))}
									</div>
								)}
							</Popover>
						);
					})}
				</div>
			)}
			<div className="eda-ltb__end">
				{props.count !== undefined && (
					<span className="eda-ltb__count" role="status">
						{props.count}
					</span>
				)}
				{props.sort && (
					<span className="eda-ltb__sort">
						<label htmlFor={sortId}>{props.sort.label ?? "Sortieren"}</label>
						<select id={sortId} value={props.sort.value} onChange={(e) => props.sort!.onChange(e.target.value)}>
							{props.sort.options.map((o) => (
								<option key={o.value} value={o.value}>
									{o.label}
								</option>
							))}
						</select>
					</span>
				)}
			</div>
		</div>
	);
}

function menuKeys(e: React.KeyboardEvent<HTMLDivElement>) {
	if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
	e.preventDefault();
	const items = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
	const i = items.indexOf(document.activeElement as HTMLButtonElement);
	items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
}

// ------------------------------------------------------------------ Zustand im Hash

export interface ListState {
	q: string;
	filters: FilterState;
	/** "" = Standard-Sortierung */
	sort: string;
}

/**
 * Welche Teile die Liste im Hash hält. Parameter: `q` (Suche), `sort`, `f-<key>` je Filter; mit `prefix` z. B.
 * `bestellungen-q`, falls zwei Listen auf einer Seite stehen. Unbekannte Filter, Werte und Sortierungen werden
 * beim Lesen verworfen.
 */
export interface ListSpec {
	filters: FilterDef[];
	sorts?: string[];
	defaultSort?: string;
	prefix?: string;
}

const MAX_VALUE = 120;
const keyOf = (spec: ListSpec, k: string) => `${spec.prefix ? `${spec.prefix}-` : ""}${k}`;

function validFilter(def: FilterDef, v: string | null): v is string {
	if (!v || v.length > MAX_VALUE) return false;
	return def.options ? def.options.some((o) => o.value === v) : v === "1";
}

export function readListState(hash: string, spec: ListSpec): ListState {
	const p = new URLSearchParams(hash.replace(/^#/, ""));
	const filters: FilterState = {};
	for (const f of spec.filters) {
		const v = p.get(keyOf(spec, `f-${f.key}`));
		if (validFilter(f, v)) filters[f.key] = v;
	}
	const sort = p.get(keyOf(spec, "sort")) ?? "";
	return {
		q: (p.get(keyOf(spec, "q")) ?? "").slice(0, MAX_VALUE),
		filters,
		sort: spec.sorts?.includes(sort) && sort !== spec.defaultSort ? sort : "",
	};
}

/** Neuer Hash (ohne „#“): eigene Parameter ersetzt, alle übrigen unverändert und in ihrer Reihenfolge */
export function writeListState(hash: string, state: ListState, spec: ListSpec): string {
	const p = new URLSearchParams(hash.replace(/^#/, ""));
	const own = [keyOf(spec, "q"), keyOf(spec, "sort"), ...spec.filters.map((f) => keyOf(spec, `f-${f.key}`))];
	for (const k of own) p.delete(k);
	if (state.q.trim()) p.set(keyOf(spec, "q"), state.q.slice(0, MAX_VALUE));
	for (const f of spec.filters) {
		const v = state.filters[f.key];
		if (validFilter(f, v ?? null)) p.set(keyOf(spec, `f-${f.key}`), v!);
	}
	if (state.sort && state.sort !== spec.defaultSort && spec.sorts?.includes(state.sort)) p.set(keyOf(spec, "sort"), state.sort);
	return p.toString();
}

/**
 * Zustand der Liste, im Hash gespiegelt (history.replaceState, also ohne neuen Eintrag pro Tastendruck). Ein von
 * außen geänderter Hash (Zurück, Link) wird übernommen. `spec` sollte stabil sein (außerhalb der Komponente oder
 * mit useMemo), sonst wird bei jedem Rendern neu gelesen.
 */
export function useListHash(spec: ListSpec): [ListState, (next: ListState) => void] {
	const [state, setState] = React.useState<ListState>(() => (typeof window === "undefined" ? { q: "", filters: {}, sort: "" } : readListState(window.location.hash, spec)));
	React.useEffect(() => {
		setState(readListState(window.location.hash, spec));
		const h = () => setState(readListState(window.location.hash, spec));
		window.addEventListener("hashchange", h);
		return () => window.removeEventListener("hashchange", h);
	}, [spec]);
	const update = React.useCallback(
		(next: ListState) => {
			setState(next);
			const url = new URL(window.location.href);
			url.hash = writeListState(url.hash, next, spec);
			window.history.replaceState(window.history.state, "", url.href);
		},
		[spec],
	);
	return [state, update];
}

/** Platzhalter-Liste: Klick fügt an der Schreibmarke ein, der Kopier-Button legt „{name}“ in die Zwischenablage */
import * as React from "react";
import { CopyButton } from "../ui";
import type { Variable } from "./blocks";

export function PlaceholderRows({ vars, undt, onInsert, filter = "" }: { vars: Variable[]; undt: { name: string; beispiel: string }[]; onInsert: (name: string) => void; filter?: string }) {
	const match = (s: string) => !filter || s.toLowerCase().includes(filter.toLowerCase());
	const insertable = vars.filter((v) => v.kind !== "items" && v.kind !== "textlist" && match(`${v.name} ${v.beschreibung}`));
	const company = undt.filter((u) => match(u.name));
	const row = (name: string, sub: string, title: string) => (
		<div key={name} className="sm-ph-row">
			<button type="button" className="sm-ph-item" onMouseDown={(e) => e.preventDefault()} onClick={() => onInsert(name)} title={title}>
				<span className="sm-ph">{name}</span>
				<span className="sm-sub">{sub}</span>
			</button>
			<CopyButton text={`{${name}}`} label={`Platzhalter ${name} kopieren`} />
		</div>
	);
	return (
		<div className="sm-ph-list">
			{insertable.map((v) => row(v.name, `${v.beschreibung}${v.optional ? " (kann fehlen)" : ""}${v.secret ? " · nur als ganze Adresse eines Buttons oder Links" : ""}`, `Einfügen · Beispiel: ${String(v.beispiel ?? "")}`))}
			{company.length > 0 && (
				<p className="sm-sub" style={{ margin: "8px 6px 2px" }}>
					Firmendaten
				</p>
			)}
			{company.map((u) => row(u.name, u.beispiel, "Einfügen"))}
			{insertable.length === 0 && company.length === 0 && <p className="sm-sub">Kein Platzhalter passt.</p>}
		</div>
	);
}

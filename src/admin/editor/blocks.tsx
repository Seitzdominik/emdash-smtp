/**
 * Bausteine bearbeiten: kompakte Köpfe (Icon, Titel, Anzeige-Bedingung als Dropdown, hoch/runter, löschen),
 * Ziehen zum Sortieren (Griff), „Baustein hinzufügen“ als Popup mit Icons. Pflichtbausteine sind gesperrt:
 * verschieben ja, ändern und löschen nein. Wird auch im Produktfeld genutzt.
 */
import * as React from "react";
import type { Block, NoticeTone, Span } from "../../templates/types";
import { Icon, IconPicker, Popover, Segmented, type IconName, buttonClass } from "../ui";
import { PlainField, RichText } from "./richtext";
import { MediaPicker } from "./media";

export interface Variable {
	name: string;
	beschreibung: string;
	beispiel: unknown;
	optional: boolean;
	kind: "text" | "bool" | "textlist" | "items";
	/** Einmal-Link: nur als ganze Adresse eines Buttons oder Links (ab 0.5.6) */
	secret?: boolean;
}

export interface RequiredInfo {
	name: string;
	titel: string;
	beschreibung: string;
}

export interface BlockIssue {
	at: string;
	message: string;
}

type EditorType = "text" | "list" | "image" | "button" | "notice" | "steps" | "video" | "divider";

export const BLOCK_LABELS: Record<EditorType | "required" | "items", string> = {
	text: "Text",
	list: "Liste",
	image: "Bild",
	button: "Button",
	notice: "Hinweisbox",
	steps: "Schritte",
	video: "Video-Link",
	divider: "Trennlinie",
	required: "Pflichtbaustein",
	items: "Positionen",
};

export const BLOCK_ICONS: Record<EditorType | "required" | "items", IconName> = {
	text: "text",
	list: "list",
	image: "image",
	button: "button",
	notice: "notice",
	steps: "steps",
	video: "video",
	divider: "divider",
	required: "lock",
	items: "items",
};

const BLOCK_HINTS: Record<EditorType, string> = {
	text: "Absatz mit fett, kursiv und Links",
	list: "Aufzählung mit Punkten",
	image: "Bild aus der Mediathek oder per Adresse",
	button: "Auffälliger Link",
	notice: "Farbiger Kasten für Hinweise",
	steps: "Nummerierte Schritte",
	video: "Vorschaubild mit Link zum Video",
	divider: "Feine Linie zwischen Abschnitten",
};

export function newBlock(type: EditorType): Block {
	switch (type) {
		case "text":
			return { type, content: [{ text: "" }] };
		case "list":
			return { type, items: [[{ text: "" }]] };
		case "image":
			return { type, src: "", alt: "" };
		case "button":
			return { type, label: "", url: "https://" };
		case "notice":
			return { type, tone: "info", content: [{ text: "" }] };
		case "steps":
			return { type, items: [{ title: "", content: [{ text: "" }] }] };
		case "video":
			return { type, url: "https://", thumbnail: "", title: "" };
		case "divider":
			return { type };
	}
}

/** Bedingungen: Gruppen, die fehlen dürfen, und Ja/Nein- und Text-Variablen */
function conditionOptions(vars: Variable[]): { value: string; label: string }[] {
	const out: { value: string; label: string }[] = [];
	const seen = new Set<string>();
	for (const v of vars) {
		if (v.name.startsWith("seite.")) continue;
		const group = v.name.split(".")[0]!;
		if (v.optional && !seen.has(group)) {
			seen.add(group);
			out.push({ value: group, label: `${group} (vorhanden)` });
		}
		if (v.kind !== "items" && !seen.has(v.name)) {
			seen.add(v.name);
			out.push({ value: v.name, label: `${v.beschreibung} (${v.name})` });
		}
	}
	return out;
}

/** Kurztext der Bedingung für den Button im Kopf */
function conditionLabel(when: string | undefined, options: { value: string; label: string }[]): string {
	if (!when) return "immer";
	const negated = when.startsWith("!");
	const name = negated ? when.slice(1) : when;
	const label = options.find((o) => o.value === name)?.label.replace(/ \([^)]*\)$/, "") ?? name;
	return negated ? `wenn ${label} fehlt` : `wenn ${label}`;
}

function Condition({ block, vars, onChange }: { block: Block; vars: Variable[]; onChange: (b: Block) => void }) {
	const options = React.useMemo(() => conditionOptions(vars), [vars]);
	const id = React.useId();
	const when = block.when ?? "";
	const negated = when.startsWith("!");
	const name = negated ? when.slice(1) : when;
	const set = (n: string, neg: boolean) => {
		const next = { ...block } as Block;
		if (!n) delete next.when;
		else next.when = neg ? `!${n}` : n;
		onChange(next);
	};
	const mode = name ? (negated ? "not" : "if") : "always";
	return (
		<Popover
			label="Anzeigen"
			align="end"
			wrapClassName="sm-cond-wrap"
			trigger={(t) => (
				<button type="button" ref={t.ref} aria-expanded={t["aria-expanded"]} aria-haspopup="dialog" className={buttonClass("secondary", "sm", `sm-cond-btn${when ? " is-on" : ""}`)} onClick={t.toggle} aria-label={`Anzeigen: ${conditionLabel(block.when, options)}`} title={`Anzeigen: ${conditionLabel(block.when, options)}`}>
					<Icon name="eye" size={14} />
					<span className="sm-cond-text">{conditionLabel(block.when, options)}</span>
					<Icon name="chevronDown" size={14} />
				</button>
			)}
		>
			{() => (
				<div className="sm-cond-pop">
					<p className="eda-picker__title">Anzeigen</p>
					<Segmented<"always" | "if" | "not">
						size="sm"
						label="Wann anzeigen"
						value={mode}
						options={[
							{ value: "always", label: "immer" },
							{ value: "if", label: "wenn gesetzt" },
							{ value: "not", label: "wenn leer" },
						]}
						onChange={(v) => (v === "always" ? set("", false) : set(name || options[0]?.value || "", v === "not"))}
					/>
					{name && (
						<div className="eda-field">
							<label className="eda-label" htmlFor={id}>
								Angabe
							</label>
							<select id={id} className="sm-input sm-input--sm" value={name} onChange={(e) => set(e.target.value, negated)}>
								{!options.some((o) => o.value === name) && <option value={name}>{name}</option>}
								{options.map((o) => (
									<option key={o.value} value={o.value}>
										{o.label}
									</option>
								))}
							</select>
						</div>
					)}
				</div>
			)}
		</Popover>
	);
}

function issuesFor(issues: BlockIssue[], prefix: string): BlockIssue[] {
	return issues.filter((i) => i.at === prefix || i.at.startsWith(`${prefix}.`) || i.at.startsWith(`${prefix}[`));
}

function Field({ label, children, issues }: { label: string; children: React.ReactNode; issues?: BlockIssue[] }) {
	return (
		<label className="sm-field">
			<span className="sm-field-label">{label}</span>
			{children}
			{issues?.map((i, n) => (
				<small key={n} className="sm-err">
					{i.message}
				</small>
			))}
		</label>
	);
}

function SpanList({ items, onChange, label }: { items: Span[][]; onChange: (v: Span[][]) => void; label: string }) {
	return (
		<div className="sm-stack">
			{items.map((it, i) => (
				<div key={i} className="sm-row" style={{ alignItems: "flex-start", flexWrap: "nowrap" }}>
					<span className="sm-sub" style={{ paddingTop: 34 }}>
						•
					</span>
					<div style={{ flex: 1, minWidth: 0 }}>
						<RichText singleLine ariaLabel={`${label} ${i + 1}`} value={it} onChange={(v) => onChange(items.map((x, j) => (j === i ? v : x)))} />
					</div>
					<button type="button" className={buttonClass("icon", "sm")} style={{ marginTop: 34 }} title="Punkt entfernen" aria-label={`${label} ${i + 1} entfernen`} disabled={items.length < 2} onClick={() => onChange(items.filter((_, j) => j !== i))}>
						<Icon name="trash" size={16} />
					</button>
				</div>
			))}
			<button type="button" className={buttonClass("secondary", "sm")} style={{ alignSelf: "flex-start" }} onClick={() => onChange([...items, [{ text: "" }]])}>
				<Icon name="plus" size={14} />
				Punkt
			</button>
		</div>
	);
}

function BlockFields({ block, onChange, issues, prefix, vars }: { block: Block; onChange: (b: Block) => void; issues: BlockIssue[]; prefix: string; vars: Variable[] }) {
	const at = (f: string) => issuesFor(issues, `${prefix}.${f}`);
	switch (block.type) {
		case "text":
			return <RichText ariaLabel="Text" value={block.content} invalid={at("content").length > 0} onChange={(content) => onChange({ ...block, content })} />;
		case "notice":
			return (
				<>
					<Segmented<NoticeTone>
						size="sm"
						label="Farbe des Hinweises"
						value={block.tone}
						options={(["info", "success", "warning"] as NoticeTone[]).map((t) => ({ value: t, label: t === "info" ? "Info" : t === "success" ? "Erfolg" : "Warnung" }))}
						onChange={(tone) => onChange({ ...block, tone })}
					/>
					<RichText ariaLabel="Hinweis" value={block.content} invalid={at("content").length > 0} onChange={(content) => onChange({ ...block, content })} />
				</>
			);
		case "list":
			if (block.from) {
				const lists = vars.filter((v) => v.kind === "textlist");
				return (
					<Field label="Liste aus Daten">
						<select className="sm-input" value={block.from} onChange={(e) => onChange({ ...block, from: e.target.value })}>
							{lists.map((v) => (
								<option key={v.name} value={v.name}>
									{v.beschreibung} ({v.name})
								</option>
							))}
						</select>
					</Field>
				);
			}
			return <SpanList label="Punkt" items={block.items ?? [[{ text: "" }]]} onChange={(items) => onChange({ ...block, items })} />;
		case "image":
			return (
				<div className="sm-grid">
					<Field label="Bildadresse (https)" issues={at("src")}>
						<div className="sm-row" style={{ flexWrap: "nowrap" }}>
							<PlainField value={block.src} invalid={at("src").length > 0} onChange={(src) => onChange({ ...block, src })} placeholder="https://…" />
							<MediaPicker onPick={(m) => onChange({ ...block, src: m.url, alt: block.alt || m.alt || "", width: block.width ?? (m.width ? Math.min(m.width, 536) : undefined) })} />
						</div>
					</Field>
					<Field label="Alternativtext (Pflicht)" issues={at("alt")}>
						<PlainField value={block.alt} invalid={at("alt").length > 0} onChange={(alt) => onChange({ ...block, alt })} placeholder="Was zeigt das Bild?" />
					</Field>
					<Field label="Link (optional)" issues={at("link")}>
						<PlainField value={block.link ?? ""} invalid={at("link").length > 0} onChange={(link) => onChange(link ? { ...block, link } : (({ link: _, ...rest }) => rest)(block))} placeholder="https://…" />
					</Field>
					<Field label="Breite in Pixel (höchstens 536)" issues={at("width")}>
						<input className="sm-input" type="number" min={40} max={536} value={block.width ?? ""} onChange={(e) => onChange(e.target.value ? { ...block, width: Number(e.target.value) } : (({ width: _, ...rest }) => rest)(block))} />
					</Field>
				</div>
			);
		case "button":
			return (
				<div className="sm-grid">
					<Field label="Beschriftung" issues={at("label")}>
						<PlainField value={block.label} invalid={at("label").length > 0} onChange={(label) => onChange({ ...block, label })} />
					</Field>
					<Field label="Link" issues={at("url")}>
						<PlainField value={block.url} invalid={at("url").length > 0} onChange={(url) => onChange({ ...block, url })} placeholder="https://… oder {platzhalter}" />
					</Field>
				</div>
			);
		case "steps":
			return (
				<div className="sm-stack">
					{block.items.map((s, i) => (
						<div key={i} className="sm-step">
							<span className="sm-step-n">{i + 1}</span>
							<div className="sm-stack" style={{ flex: 1, minWidth: 0 }}>
								<PlainField ariaLabel={`Schritt ${i + 1}: Titel`} value={s.title} placeholder="Titel" invalid={at(`items[${i}].title`).length > 0} onChange={(title) => onChange({ ...block, items: block.items.map((x, j) => (j === i ? { ...x, title } : x)) })} />
								<RichText ariaLabel={`Schritt ${i + 1}: Text`} value={s.content} onChange={(content) => onChange({ ...block, items: block.items.map((x, j) => (j === i ? { ...x, content } : x)) })} />
							</div>
							<button type="button" className={buttonClass("icon", "sm")} title="Schritt entfernen" aria-label={`Schritt ${i + 1} entfernen`} disabled={block.items.length < 2} onClick={() => onChange({ ...block, items: block.items.filter((_, j) => j !== i) })}>
								<Icon name="trash" size={16} />
							</button>
						</div>
					))}
					<button type="button" className={buttonClass("secondary", "sm")} style={{ alignSelf: "flex-start" }} onClick={() => onChange({ ...block, items: [...block.items, { title: "", content: [{ text: "" }] }] })}>
						<Icon name="plus" size={14} />
						Schritt
					</button>
				</div>
			);
		case "video":
			return (
				<div className="sm-grid">
					<Field label="Titel" issues={at("title")}>
						<PlainField value={block.title} invalid={at("title").length > 0} onChange={(title) => onChange({ ...block, title })} />
					</Field>
					<Field label="Link zum Video" issues={at("url")}>
						<PlainField value={block.url} invalid={at("url").length > 0} onChange={(url) => onChange({ ...block, url })} placeholder="https://…" />
					</Field>
					<Field label="Vorschaubild (https)" issues={at("thumbnail")}>
						<div className="sm-row" style={{ flexWrap: "nowrap" }}>
							<PlainField value={block.thumbnail} invalid={at("thumbnail").length > 0} onChange={(thumbnail) => onChange({ ...block, thumbnail })} placeholder="https://…" />
							<MediaPicker onPick={(m) => onChange({ ...block, thumbnail: m.url })} />
						</div>
					</Field>
					<p className="sm-sub">Mailprogramme spielen keine Videos ab. Die Mail zeigt das Vorschaubild mit Link.</p>
				</div>
			);
		case "divider":
			return <p className="sm-sub">Trennlinie</p>;
		default:
			return null;
	}
}

/** Diese Fehler zeigt das jeweilige Feld selbst */
const FIELD_SUFFIXES = ["src", "alt", "link", "width", "label", "url", "title", "thumbnail"];

export function BlockList(props: {
	blocks: Block[];
	onChange: (b: Block[]) => void;
	issues: BlockIssue[];
	vars: Variable[];
	required: RequiredInfo[];
	types: EditorType[];
}) {
	const { blocks, onChange } = props;
	const [drag, setDrag] = React.useState<number | null>(null);
	const [over, setOver] = React.useState<number | null>(null);

	const move = (from: number, to: number) => {
		if (to < 0 || to >= blocks.length || from === to) return;
		const next = [...blocks];
		const [b] = next.splice(from, 1);
		next.splice(to, 0, b!);
		onChange(next);
	};
	const update = (i: number, b: Block) => onChange(blocks.map((x, j) => (j === i ? b : x)));
	const title = (b: Block) => (b.type === "required" ? (props.required.find((r) => r.name === b.id)?.titel ?? BLOCK_LABELS.required) : BLOCK_LABELS[b.type]);
	const remove = (i: number) => onChange(blocks.filter((_, j) => j !== i));
	const insert = (i: number, t: EditorType) => {
		const next = [...blocks];
		next.splice(i, 0, newBlock(t));
		onChange(next);
	};

	const items = props.types.map((t) => ({ id: t, label: BLOCK_LABELS[t], icon: BLOCK_ICONS[t], hint: BLOCK_HINTS[t] }));
	// Als Funktion aufrufen, nicht als <Komponente/>: sonst baut React die Buttons bei jeder Eingabe neu auf
	const addMenu = (at: number) => (
		<div className="sm-add-wrap">
			<IconPicker<EditorType>
				label="Baustein hinzufügen"
				items={items}
				onPick={(t) => insert(at, t)}
				trigger={(t) => (
					<button type="button" ref={t.ref} aria-expanded={t["aria-expanded"]} aria-haspopup="dialog" className="sm-add" onClick={t.toggle} aria-label={at === blocks.length ? "Baustein am Ende hinzufügen" : `Baustein vor Nr. ${at + 1} hinzufügen`}>
						<Icon name="plus" size={14} />
						<span>Baustein</span>
					</button>
				)}
			/>
		</div>
	);

	return (
		<div className="sm-blocks">
			{addMenu(0)}
			{blocks.map((b, i) => {
				const prefix = `bloecke[${i}]`;
				const own = issuesFor(props.issues, prefix);
				const locked = b.type === "required" || b.type === "items";
				const req = b.type === "required" ? props.required.find((r) => r.name === b.id) : null;
				return (
					<React.Fragment key={i}>
						<div
							className="sm-block"
							data-locked={locked || undefined}
							data-over={over === i && drag !== null && drag !== i ? (drag < i ? "after" : "before") : undefined}
							data-invalid={own.length > 0 || undefined}
							onDragOver={(e) => {
								if (drag === null) return;
								e.preventDefault();
								setOver(i);
							}}
							onDrop={(e) => {
								e.preventDefault();
								if (drag !== null) move(drag, i);
								setDrag(null);
								setOver(null);
							}}
						>
							<div className="sm-block-head">
								<span
									className="sm-grip"
									draggable
									title="Ziehen zum Verschieben"
									aria-hidden="true"
									onDragStart={(e) => {
										setDrag(i);
										e.dataTransfer.effectAllowed = "move";
										e.dataTransfer.setData("text/plain", String(i));
									}}
									onDragEnd={() => {
										setDrag(null);
										setOver(null);
									}}
								>
									<Icon name="grip" size={16} />
								</span>
								<span className="sm-block-icon">
									<Icon name={BLOCK_ICONS[b.type]} size={16} />
								</span>
								<strong className={`sm-block-title${req ? " sm-block-title--long" : ""}`} title={req ? req.titel : undefined}>
									{req ? req.titel : BLOCK_LABELS[b.type]}
								</strong>
								{locked && <span className="eda-chip eda-chip--mini">gesperrt</span>}
								<span style={{ flex: 1 }} />
								{!locked && <Condition block={b} vars={props.vars} onChange={(x) => update(i, x)} />}
								<button type="button" className={buttonClass("icon", "sm")} title="Nach oben" aria-label={`${title(b)} nach oben`} disabled={i === 0} onClick={() => move(i, i - 1)}>
									<Icon name="arrowUp" size={16} />
								</button>
								<button type="button" className={buttonClass("icon", "sm")} title="Nach unten" aria-label={`${title(b)} nach unten`} disabled={i === blocks.length - 1} onClick={() => move(i, i + 1)}>
									<Icon name="arrowDown" size={16} />
								</button>
								{!locked && (
									<button type="button" className={buttonClass("icon", "sm", "sm-danger")} title="Baustein löschen" aria-label={`${title(b)} löschen`} onClick={() => remove(i)}>
										<Icon name="trash" size={16} />
									</button>
								)}
							</div>
							{req ? <p className="sm-sub">{req.beschreibung} Der Inhalt kommt beim Versand aus den Daten und lässt sich nicht ändern.</p> : locked ? <p className="sm-sub">Inhalt aus den Daten.</p> : <BlockFields block={b} prefix={prefix} issues={props.issues} vars={props.vars} onChange={(x) => update(i, x)} />}
							{own
								.filter((x) => !FIELD_SUFFIXES.some((f) => x.at === `${prefix}.${f}`))
								.map((x, n) => (
									<small key={n} className="sm-err">
										{x.message}
									</small>
								))}
						</div>
						{addMenu(i + 1)}
					</React.Fragment>
				);
			})}
		</div>
	);
}

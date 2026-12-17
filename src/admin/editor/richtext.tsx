/**
 * Kleiner Texteditor für Text-Spans ({ text, bold?, link? }): fett, Link, Platzhalter als Chips.
 * Kein HTML im Ergebnis: Das DOM wird bei jeder Eingabe in Spans zurückgelesen; nur <strong>, <a> und Chips zählen.
 */
import * as React from "react";
import type { Span } from "../../templates/types";

const PH_RE = /\{(\.?[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)*)\}/g;

function esc(s: string): string {
	return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function chipHtml(name: string): string {
	return `<span class="sm-ph" contenteditable="false" data-ph="${esc(name)}">${esc(name)}</span>`;
}

function textHtml(text: string): string {
	let out = "";
	let last = 0;
	for (const m of text.matchAll(PH_RE)) {
		out += esc(text.slice(last, m.index)).replace(/\n/g, "<br>");
		out += chipHtml(m[1]!);
		last = m.index! + m[0].length;
	}
	return out + esc(text.slice(last)).replace(/\n/g, "<br>");
}

export function spansToHtml(spans: Span[]): string {
	const html = spans
		.map((s) => {
			let h = textHtml(s.text);
			if (s.bold) h = `<strong>${h}</strong>`;
			if (s.link) h = `<a href="${esc(s.link)}">${h}</a>`;
			return h;
		})
		.join("");
	// Abschließender Umbruch braucht ein zweites <br>, sonst zeigt der Browser ihn nicht
	return /<br>$/.test(html) ? `${html}<br>` : html;
}

export function domToSpans(root: HTMLElement): Span[] {
	const out: Span[] = [];
	const push = (text: string, bold: boolean, link: string | null) => {
		if (!text) return;
		const prev = out[out.length - 1];
		if (prev && Boolean(prev.bold) === bold && (prev.link ?? null) === link) prev.text += text;
		else out.push({ text, ...(bold ? { bold: true } : {}), ...(link ? { link } : {}) });
	};
	const walk = (node: Node, bold: boolean, link: string | null) => {
		if (node.nodeType === Node.TEXT_NODE) {
			push((node.textContent ?? "").replace(/ /g, " ").replace(/​/g, ""), bold, link);
			return;
		}
		if (!(node instanceof HTMLElement)) return;
		if (node.dataset.ph) {
			push(`{${node.dataset.ph}}`, bold, link);
			return;
		}
		const tag = node.tagName;
		if (tag === "BR") {
			push("\n", bold, link);
			return;
		}
		const b = bold || tag === "B" || tag === "STRONG" || /^(bold|[6-9]00)$/.test(node.style.fontWeight);
		const l = tag === "A" ? node.getAttribute("href") || link : link;
		const block = tag === "DIV" || tag === "P";
		if (block && out.length && !out[out.length - 1]!.text.endsWith("\n")) push("\n", bold, link);
		node.childNodes.forEach((c) => walk(c, b, l));
	};
	root.childNodes.forEach((c) => walk(c, false, null));
	// Abschließende Umbrüche (Artefakt von contentEditable) entfernen
	while (out.length && out[out.length - 1]!.text.endsWith("\n")) {
		const last = out[out.length - 1]!;
		last.text = last.text.replace(/\n+$/, "");
		if (!last.text) out.pop();
	}
	return out.length ? out : [{ text: "" }];
}

// ------------------------------------------------------------------ Platzhalter einfügen

export interface InsertTarget {
	insert(name: string): void;
}

/** Zuletzt fokussiertes Feld; der Platzhalter-Knopf fügt dort an der Schreibmarke ein */
export const TargetContext = React.createContext<{ set(t: InsertTarget | null): void; current(): InsertTarget | null }>({ set: () => {}, current: () => null });

/** Einzeiliges Eingabefeld, das Platzhalter an der Schreibmarke annimmt */
export function PlainField(props: { id?: string; value: string; onChange: (v: string) => void; placeholder?: string; invalid?: boolean; multiline?: boolean; ariaLabel?: string }) {
	const targets = React.useContext(TargetContext);
	const ref = React.useRef<HTMLInputElement & HTMLTextAreaElement>(null);
	const pos = React.useRef<[number, number] | null>(null);
	const target = React.useMemo<InsertTarget>(
		() => ({
			insert(name) {
				const el = ref.current;
				if (!el) return;
				const [a, b] = pos.current ?? [el.value.length, el.value.length];
				const next = `${el.value.slice(0, a)}{${name}}${el.value.slice(b)}`;
				props.onChange(next);
				const caret = a + name.length + 2;
				pos.current = [caret, caret];
				requestAnimationFrame(() => {
					el.focus();
					el.setSelectionRange(caret, caret);
				});
			},
		}),
		[props.onChange],
	);
	const common = {
		id: props.id,
		ref,
		className: "sm-input",
		value: props.value,
		placeholder: props.placeholder,
		"aria-invalid": props.invalid || undefined,
		"aria-label": props.ariaLabel,
		onFocus: () => targets.set(target),
		onSelect: (e: React.SyntheticEvent<HTMLInputElement | HTMLTextAreaElement>) => {
			const el = e.currentTarget;
			pos.current = [el.selectionStart ?? el.value.length, el.selectionEnd ?? el.value.length];
		},
		onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
			// Caret auch bei Eingabe ohne Tastenereignis merken (Diktat, Autokorrektur, Einfügen per Menü)
			const el = e.target;
			pos.current = [el.selectionStart ?? el.value.length, el.selectionEnd ?? el.value.length];
			props.onChange(el.value);
		},
	};
	return props.multiline ? <textarea {...common} rows={2} /> : <input {...common} type="text" />;
}

// ------------------------------------------------------------------ Rich Text

export function RichText(props: { value: Span[]; onChange: (v: Span[]) => void; invalid?: boolean; ariaLabel: string; singleLine?: boolean }) {
	const targets = React.useContext(TargetContext);
	const ref = React.useRef<HTMLDivElement>(null);
	const lastEmitted = React.useRef<string>("");
	const range = React.useRef<Range | null>(null);
	const [linkOpen, setLinkOpen] = React.useState(false);
	const [linkValue, setLinkValue] = React.useState("");

	// Nur neu setzen, wenn der Wert von außen kommt (sonst springt die Schreibmarke)
	React.useEffect(() => {
		const key = JSON.stringify(props.value);
		if (!ref.current || key === lastEmitted.current) return;
		ref.current.innerHTML = spansToHtml(props.value);
		lastEmitted.current = key;
	}, [props.value]);

	const emit = React.useCallback(() => {
		if (!ref.current) return;
		const spans = domToSpans(ref.current);
		lastEmitted.current = JSON.stringify(spans);
		props.onChange(spans);
	}, [props.onChange]);

	const saveRange = () => {
		const sel = window.getSelection();
		if (sel && sel.rangeCount && ref.current?.contains(sel.anchorNode)) range.current = sel.getRangeAt(0).cloneRange();
	};
	const restoreRange = () => {
		const sel = window.getSelection();
		ref.current?.focus();
		if (sel && range.current) {
			sel.removeAllRanges();
			sel.addRange(range.current);
		}
	};

	const target = React.useMemo<InsertTarget>(
		() => ({
			insert(name) {
				restoreRange();
				const sel = window.getSelection();
				if (!sel || !sel.rangeCount || !ref.current) return;
				const r = sel.getRangeAt(0);
				if (!ref.current.contains(r.commonAncestorContainer)) {
					r.selectNodeContents(ref.current);
					r.collapse(false);
				}
				r.deleteContents();
				const tpl = document.createElement("template");
				tpl.innerHTML = chipHtml(name);
				const chip = tpl.content.firstChild!;
				r.insertNode(chip);
				const space = document.createTextNode("​");
				chip.parentNode!.insertBefore(space, chip.nextSibling);
				r.setStartAfter(space);
				r.collapse(true);
				sel.removeAllRanges();
				sel.addRange(r);
				range.current = r.cloneRange();
				emit();
			},
		}),
		[emit],
	);

	const command = (cmd: "bold") => {
		restoreRange();
		document.execCommand(cmd);
		emit();
	};

	const applyLink = (url: string | null) => {
		restoreRange();
		if (url) {
			const sel = window.getSelection();
			if (sel && sel.isCollapsed) document.execCommand("insertText", false, url.replace(/^mailto:/, ""));
			if (sel && sel.isCollapsed && sel.anchorNode) {
				// eingefügten Text markieren
				const r = sel.getRangeAt(0);
				r.setStart(r.startContainer, Math.max(0, r.startOffset - url.replace(/^mailto:/, "").length));
				sel.removeAllRanges();
				sel.addRange(r);
			}
			document.execCommand("createLink", false, url);
		} else document.execCommand("unlink");
		setLinkOpen(false);
		emit();
	};

	const onKeyDown = (e: React.KeyboardEvent) => {
		if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "b") {
			e.preventDefault();
			command("bold");
		} else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
			e.preventDefault();
			saveRange();
			setLinkValue("https://");
			setLinkOpen(true);
		} else if (e.key === "Enter" && props.singleLine) {
			e.preventDefault();
		} else if (e.key === "Enter") {
			e.preventDefault();
			document.execCommand("insertLineBreak");
			emit();
		}
	};

	const onPaste = (e: React.ClipboardEvent) => {
		e.preventDefault();
		const text = e.clipboardData.getData("text/plain");
		document.execCommand("insertText", false, props.singleLine ? text.replace(/\s*\n\s*/g, " ") : text);
		emit();
	};

	return (
		<div className="sm-rt" data-invalid={props.invalid || undefined}>
			<div className="sm-rt-bar" role="toolbar" aria-label={`${props.ariaLabel}: Format`}>
				<button type="button" className="sm-icon-btn" title="Fett (Strg/Cmd+B)" onMouseDown={(e) => e.preventDefault()} onClick={() => command("bold")}>
					<strong>F</strong>
				</button>
				<button
					type="button"
					className="sm-icon-btn"
					title="Link (Strg/Cmd+K)"
					onMouseDown={(e) => {
						e.preventDefault();
						saveRange();
					}}
					onClick={() => {
						setLinkValue("https://");
						setLinkOpen(true);
					}}
				>
					Link
				</button>
			</div>
			<div
				ref={ref}
				className="sm-rt-area"
				contentEditable
				suppressContentEditableWarning
				role="textbox"
				aria-multiline={!props.singleLine}
				aria-label={props.ariaLabel}
				onInput={() => {
					saveRange();
					emit();
				}}
				onBlur={saveRange}
				onKeyUp={saveRange}
				onMouseUp={saveRange}
				onFocus={() => targets.set(target)}
				onKeyDown={onKeyDown}
				onPaste={onPaste}
			/>
			{linkOpen && (
				<div className="sm-row sm-rt-link">
					<input className="sm-input" style={{ flex: "1 1 220px" }} value={linkValue} aria-label="Linkadresse" onChange={(e) => setLinkValue(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), applyLink(linkValue.trim() || null))} autoFocus />
					<button type="button" className="sm-btn sm-btn--sm" onClick={() => applyLink(linkValue.trim() || null)}>
						Übernehmen
					</button>
					<button type="button" className="sm-btn sm-btn--sm" onClick={() => applyLink(null)}>
						Link entfernen
					</button>
					<button type="button" className="sm-btn sm-btn--sm" onClick={() => setLinkOpen(false)}>
						Abbrechen
					</button>
				</div>
			)}
		</div>
	);
}

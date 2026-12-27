/**
 * Kleine Bedienelemente für alle EmDash-Plugins: Speicherstatus, Umschalter, Popover/Menü, Kopier-Button,
 * Baustein-Auswahl mit Icons, Format-Leiste, Feld mit Button. Ohne Abhängigkeit zum Plugin.
 */
import * as React from "react";
import { buttonClass, type ButtonVariant } from "./button";
import { Icon, type IconName } from "./icons";
// info.tsx nutzt Popover von hier; der Kreis-Import ist unkritisch, beide werden erst beim Rendern gebraucht
import { InfoButton } from "./info";

// ------------------------------------------------------------------ Speicherstatus

export function SaveStatus({ dirty }: { dirty: boolean }) {
	return (
		<span className={`eda-status${dirty ? " eda-status--dirty" : ""}`} role="status">
			{dirty ? "Ungespeicherte Änderungen" : "Alles gespeichert"}
		</span>
	);
}

// ------------------------------------------------------------------ Umschalter (Segmente)

export function Segmented<T extends string>(props: { label: string; value: T; options: { value: T; label: string; badge?: string; disabled?: boolean }[]; onChange: (v: T) => void; size?: "sm" }) {
	const refs = React.useRef<(HTMLButtonElement | null)[]>([]);
	const enabled = props.options.filter((o) => !o.disabled);
	const onKey = (e: React.KeyboardEvent, i: number) => {
		if (!["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"].includes(e.key)) return;
		e.preventDefault();
		const dir = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : -1;
		const cur = enabled.findIndex((o) => o.value === props.options[i]!.value);
		const next = enabled[(cur + dir + enabled.length) % enabled.length]!;
		props.onChange(next.value);
		refs.current[props.options.indexOf(next)]?.focus();
	};
	return (
		<div className={`eda-seg${props.size === "sm" ? " eda-seg--sm" : ""}`} role="radiogroup" aria-label={props.label}>
			{props.options.map((o, i) => (
				<button
					key={o.value}
					ref={(el) => void (refs.current[i] = el)}
					type="button"
					role="radio"
					aria-checked={o.value === props.value}
					tabIndex={o.value === props.value ? 0 : -1}
					disabled={o.disabled}
					className={o.value === props.value ? "is-active" : undefined}
					onClick={() => props.onChange(o.value)}
					onKeyDown={(e) => onKey(e, i)}
				>
					{o.label}
					{o.badge && <span className="eda-chip eda-chip--mini">{o.badge}</span>}
				</button>
			))}
		</div>
	);
}

// ------------------------------------------------------------------ Schalter

/**
 * Schalter für an/aus (ab 0.5.9), wirkt sofort oder mit „Speichern“. Name über `label`; steht der Text schon als
 * <label htmlFor> daneben, stattdessen `id` setzen.
 */
export function Switch(props: { checked: boolean; onChange: (v: boolean) => void; label?: string; id?: string; describedBy?: string; disabled?: boolean }) {
	return <input type="checkbox" role="switch" className="eda-switch" id={props.id} aria-label={props.label} aria-describedby={props.describedBy} checked={props.checked} disabled={props.disabled} onChange={(e) => props.onChange(e.target.checked)} />;
}

// ------------------------------------------------------------------ Popover

/** Um wie viele Pixel ein Fenster zur Seite rücken muss, damit es im Bereich liegt; zu breit = links bündig */
export function popShift(left: number, right: number, areaLeft: number, areaRight: number): number {
	const overRight = Math.max(0, right - areaRight);
	return Math.round(Math.max(areaLeft - left, -overRight)) || 0;
}

/**
 * Kleines Popover an einem Button: Escape und Klick daneben schließen, der Fokus springt ins Popover und danach
 * zurück zum Button.
 */
export function Popover(props: {
	trigger: (p: { open: boolean; toggle: () => void; ref: React.Ref<HTMLButtonElement>; "aria-expanded": boolean; "aria-haspopup": "dialog" | "menu"; "aria-controls": string | undefined }) => React.ReactNode;
	children: (close: () => void) => React.ReactNode;
	label: string;
	role?: "dialog" | "menu";
	align?: "start" | "end";
	/** Klasse des Fensters */
	className?: string;
	/** Klasse der Hülle um Auslöser und Fenster (z. B. damit sie in einer Flex-Zeile schrumpfen darf) */
	wrapClassName?: string;
	/** Fokus beim Öffnen: erstes Bedienelement (Standard) oder das Fenster selbst (reiner Text, Screenreader liest vor) */
	initialFocus?: "first" | "box";
	/** Auslöser gesperrt: ein offenes Fenster schließt sich und geht danach nicht von selbst wieder auf */
	disabled?: boolean;
}) {
	const [opened, setOpen] = React.useState(false);
	const open = opened && !props.disabled;
	React.useEffect(() => {
		if (props.disabled) setOpen(false);
	}, [props.disabled]);
	const btn = React.useRef<HTMLButtonElement>(null);
	const box = React.useRef<HTMLDivElement>(null);
	const boxId = `${React.useId()}-pop`;
	const close = React.useCallback(() => {
		// Sofort zurück zum Auslöser: Öffnet ein Menüeintrag einen Dialog, merkt der sich dieses Element für danach.
		// Der gerade geklickte Eintrag verschwindet gleich
		btn.current?.focus();
		setOpen(false);
		requestAnimationFrame(() => btn.current?.focus());
	}, []);
	React.useEffect(() => {
		if (!open) return;
		// Erstes Bedienelement; ohne eines (reiner Text, z. B. Info-Button) das Fenster selbst, damit Screenreader es vorlesen
		const first = props.initialFocus === "box" ? null : box.current?.querySelector<HTMLElement>("button:not(:disabled),select,input,a[href],[tabindex='0']");
		(first ?? box.current)?.focus();
		const onDown = (e: MouseEvent) => {
			if (!box.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false);
		};
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") {
				e.stopPropagation();
				close();
			}
		};
		document.addEventListener("mousedown", onDown);
		document.addEventListener("keydown", onKey);
		return () => {
			document.removeEventListener("mousedown", onDown);
			document.removeEventListener("keydown", onKey);
		};
	}, [open, close, props.initialFocus]);
	// Das Fenster geht an der gewünschten Kante auf und rückt so weit, dass es in der Plugin-Seite (schmal oder in der
	// Seitenspalte) bleibt. Gemessen wird rechtsbündig: Stünde es auch nur dabei rechts über, würden Handy-Browser die
	// Seite verbreitern und nicht mehr zurücknehmen (behoben in 0.6.0).
	React.useLayoutEffect(() => {
		if (!open) return;
		const fit = () => {
			const el = box.current;
			const wrap = el?.parentElement;
			if (!el || !wrap) return;
			el.style.left = "auto";
			el.style.right = "0";
			el.style.maxWidth = "";
			const area = (el.closest(".eda-split__aside--scroll,dialog,.eda") ?? document.documentElement).getBoundingClientRect();
			if (el.offsetWidth > area.width) el.style.maxWidth = `${area.width}px`;
			const w = wrap.getBoundingClientRect();
			const left = props.align === "end" ? w.right - el.offsetWidth : w.left;
			el.style.left = `${left - w.left + popShift(left, left + el.offsetWidth, area.left, area.right)}px`;
			el.style.right = "auto";
		};
		fit();
		window.addEventListener("resize", fit);
		return () => window.removeEventListener("resize", fit);
	}, [open, props.align]);
	const role = props.role ?? "dialog";
	return (
		<span className={`eda-pop-wrap${props.wrapClassName ? ` ${props.wrapClassName}` : ""}`}>
			{props.trigger({ open, toggle: () => setOpen((o) => !o), ref: btn, "aria-expanded": open, "aria-haspopup": role, "aria-controls": open ? boxId : undefined })}
			{open && (
				<div ref={box} id={boxId} tabIndex={-1} className={`eda-pop eda-pop--${props.align ?? "start"}${props.className ? ` ${props.className}` : ""}`} role={role} aria-label={props.label}>
					{props.children(close)}
				</div>
			)}
		</span>
	);
}

export interface MenuItem {
	label: string;
	icon?: IconName;
	onSelect: () => void;
	danger?: boolean;
	disabled?: boolean;
}

/**
 * Menü hinter einem Button (z. B. „…“ mit weiteren Aktionen); Pfeiltasten wandern durch die Einträge.
 * `variant` und `className` nur für besondere Formen wie den Pfeil am Hauptbutton (shell.tsx).
 */
export function MenuButton(props: { label: string; icon?: IconName; text?: string; items: MenuItem[]; align?: "start" | "end"; size?: "sm"; variant?: ButtonVariant; className?: string; disabled?: boolean; title?: string }) {
	const onKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
		if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
		e.preventDefault();
		const items = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
		const i = items.indexOf(document.activeElement as HTMLButtonElement);
		items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
	};
	return (
		<Popover
			label={props.label}
			role="menu"
			align={props.align ?? "end"}
			disabled={props.disabled}
			trigger={(t) => (
				<button type="button" ref={t.ref} aria-expanded={t["aria-expanded"]} aria-haspopup="menu" aria-controls={t["aria-controls"]} className={buttonClass(props.variant ?? (props.text ? "secondary" : "icon"), props.size, props.className)} aria-label={props.text ? undefined : props.label} title={props.title ?? props.label} disabled={props.disabled} onClick={t.toggle}>
					<Icon name={props.icon ?? "more"} />
					{props.text}
				</button>
			)}
		>
			{(close) => (
				<div className="eda-menu" onKeyDown={onKey}>
					{props.items.map((it) => (
						<button
							key={it.label}
							type="button"
							role="menuitem"
							className={`eda-menu__item${it.danger ? " eda-menu__item--danger" : ""}`}
							disabled={it.disabled}
							onClick={() => {
								close();
								it.onSelect();
							}}
						>
							{it.icon && <Icon name={it.icon} size={16} />}
							{it.label}
						</button>
					))}
				</div>
			)}
		</Popover>
	);
}

// ------------------------------------------------------------------ Kopier-Button

/**
 * Text in die Zwischenablage legen (ab 0.5.12). `true` nur, wenn der Browser das Kopieren bestätigt hat; bei `false`
 * den Text zum Markieren zeigen (macht `CopyButton` selbst). Nur nach einem Klick oder Tastendruck aufrufen.
 */
export async function copyText(text: string): Promise<boolean> {
	try {
		await navigator.clipboard.writeText(text);
		return true;
	} catch {
		// Ohne Clipboard-API (z. B. ohne https) oder gesperrt: über ein verstecktes Feld
		return copyViaField(text);
	}
}

function copyViaField(text: string): boolean {
	const active = document.activeElement as HTMLElement | null;
	const sel = document.getSelection();
	const ranges = sel ? Array.from({ length: sel.rangeCount }, (_, i) => sel.getRangeAt(i)) : [];
	const ta = document.createElement("textarea");
	ta.value = text;
	ta.readOnly = true;
	ta.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:16px";
	// Hinter einem modalen Dialog ist die Seite gesperrt, dort lässt sich nichts markieren
	([...document.querySelectorAll("dialog[open]")].pop() ?? document.body).appendChild(ta);
	try {
		ta.focus({ preventScroll: true });
		ta.select();
		// Ohne Fokus würde execCommand eine fremde Markierung kopieren
		return document.activeElement === ta && document.execCommand("copy");
	} catch {
		return false;
	} finally {
		ta.remove();
		active?.focus({ preventScroll: true });
		if (sel && ranges.length) {
			sel.removeAllRanges();
			for (const r of ranges) sel.addRange(r);
		}
	}
}

/** Platz für ein Fenster am Button: darunter, sonst darüber, immer im sichtbaren Bereich */
export function popPlace(btn: { left: number; top: number; bottom: number }, box: { width: number; height: number }, view: { width: number; height: number }): { left: number; top: number } {
	const gap = 6;
	const edge = 8;
	const below = btn.bottom + gap;
	const top = below + box.height > view.height - edge ? btn.top - gap - box.height : below;
	return { left: Math.round(Math.max(edge, Math.min(btn.left, view.width - edge - box.width))), top: Math.round(Math.max(edge, top)) };
}

/**
 * Kopier-Button. „Kopiert“ erscheint nur, wenn wirklich kopiert wurde. Sonst öffnet sich ein kleines Fenster mit dem
 * markierten Text; es liegt über der Seite und verschiebt nichts (ab 0.5.12).
 */
export function CopyButton({ text, label }: { text: string; label: string }) {
	const [done, setDone] = React.useState(false);
	const [failed, setFailed] = React.useState(false);
	const btn = React.useRef<HTMLButtonElement>(null);
	const busy = React.useRef(false);
	const boxId = `${React.useId()}-copy`;
	React.useEffect(() => {
		if (!done) return;
		const t = setTimeout(() => setDone(false), 1500);
		return () => clearTimeout(t);
	}, [done]);
	const copy = async () => {
		if (busy.current) return;
		busy.current = true;
		const ok = await copyText(text);
		busy.current = false;
		setDone(ok);
		setFailed(!ok);
	};
	const close = React.useCallback((refocus: boolean) => {
		setFailed(false);
		if (refocus) btn.current?.focus({ preventScroll: true });
	}, []);
	return (
		<>
			<button
				type="button"
				ref={btn}
				className={buttonClass("icon", "sm", `eda-copy${done ? " is-done" : ""}`)}
				aria-label={label}
				title={label}
				aria-expanded={failed || undefined}
				aria-controls={failed ? boxId : undefined}
				onMouseDown={(e) => e.preventDefault()}
				onClick={() => (failed ? close(true) : void copy())}
			>
				<Icon name={done ? "check" : "copy"} size={16} />
				<span className="eda-copy__done" aria-live="polite">
					{done ? "Kopiert" : ""}
				</span>
			</button>
			{failed && <CopyFallback id={boxId} text={text} btn={btn} close={close} />}
		</>
	);
}

function CopyFallback({ id, text, btn, close }: { id: string; text: string; btn: React.RefObject<HTMLButtonElement | null>; close: (refocus: boolean) => void }) {
	const box = React.useRef<HTMLDivElement>(null);
	const field = React.useRef<HTMLTextAreaElement>(null);
	React.useLayoutEffect(() => {
		const el = box.current;
		if (!el) return;
		// Oberste Ebene des Browsers: nichts schneidet das Fenster ab (scrollende Listen, Dialoge). Ältere Browser: fixed
		if (typeof el.showPopover === "function") {
			el.setAttribute("popover", "manual");
			el.showPopover();
		}
		const place = () => {
			if (!btn.current) return;
			const p = popPlace(btn.current.getBoundingClientRect(), { width: el.offsetWidth, height: el.offsetHeight }, { width: document.documentElement.clientWidth, height: window.innerHeight });
			el.style.left = `${p.left}px`;
			el.style.top = `${p.top}px`;
		};
		place();
		field.current?.focus({ preventScroll: true });
		field.current?.select();
		const onDown = (e: MouseEvent) => {
			if (!el.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) close(false);
		};
		document.addEventListener("mousedown", onDown);
		window.addEventListener("resize", place);
		window.addEventListener("scroll", place, true);
		return () => {
			document.removeEventListener("mousedown", onDown);
			window.removeEventListener("resize", place);
			window.removeEventListener("scroll", place, true);
		};
	}, [btn, close]);
	return (
		<div
			ref={box}
			id={id}
			role="dialog"
			aria-label="Bitte selbst kopieren"
			aria-describedby={`${id}-text`}
			className="eda-copy__pop"
			onClick={(e) => e.stopPropagation()}
			onKeyDown={(e) => {
				if (e.key !== "Escape") return;
				// Nur dieses Fenster schließen, nicht das Popover oder den Dialog darunter
				e.preventDefault();
				e.stopPropagation();
				close(true);
			}}
		>
			<p id={`${id}-text`} className="eda-copy__hint">
				Der Browser lässt das Kopieren hier nicht zu. Der Text ist markiert, bitte selbst kopieren.
			</p>
			<textarea ref={field} className="eda-copy__text" aria-label="Text zum Kopieren" readOnly rows={Math.min(6, Math.max(2, text.split("\n").length))} value={text} onFocus={(e) => e.currentTarget.select()} />
			<button type="button" className={buttonClass("icon", "sm", "eda-copy__close")} aria-label="Schließen" title="Schließen" onClick={() => close(true)}>
				<Icon name="close" size={14} />
			</button>
		</div>
	);
}

// ------------------------------------------------------------------ Auswahl mit Icons (z. B. Baustein hinzufügen)

export interface PickItem<T extends string> {
	id: T;
	label: string;
	icon: IconName;
	hint?: string;
}

/** Popup mit zwei Spalten und Icons. `trigger` bekommt die Props für den auslösenden Button. */
export function IconPicker<T extends string>(props: { label: string; items: PickItem<T>[]; onPick: (id: T) => void; trigger: Parameters<typeof Popover>[0]["trigger"]; align?: "start" | "end" }) {
	const onKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
		const items = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("button")];
		const i = items.indexOf(document.activeElement as HTMLButtonElement);
		const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : e.key === "ArrowDown" ? 2 : e.key === "ArrowUp" ? -2 : 0;
		if (!step || i < 0) return;
		e.preventDefault();
		items[Math.min(items.length - 1, Math.max(0, i + step))]?.focus();
	};
	return (
		<Popover label={props.label} align={props.align} trigger={props.trigger}>
			{(close) => (
				<div className="eda-picker" onKeyDown={onKey}>
					<p className="eda-picker__title">{props.label}</p>
					<div className="eda-picker__grid">
						{props.items.map((it) => (
							<button
								key={it.id}
								type="button"
								className="eda-picker__item"
								title={it.hint}
								onClick={() => {
									close();
									props.onPick(it.id);
								}}
							>
								<Icon name={it.icon} />
								<span>{it.label}</span>
							</button>
						))}
					</div>
				</div>
			)}
		</Popover>
	);
}

// ------------------------------------------------------------------ Format-Leiste

export interface ToolbarButton {
	icon: IconName;
	label: string;
	shortcut?: string;
	pressed?: boolean;
	onClick: () => void;
	/** Fokus im Editor behalten (Auswahl nicht verlieren) */
	keepFocus?: boolean;
	onMouseDown?: () => void;
}

export function Toolbar({ label, buttons }: { label: string; buttons: ToolbarButton[] }) {
	return (
		<div className="eda-toolbar" role="toolbar" aria-label={label}>
			{buttons.map((b) => (
				<button
					key={b.label}
					type="button"
					className={`eda-toolbar__btn${b.pressed ? " is-on" : ""}`}
					aria-label={b.label}
					aria-pressed={b.pressed}
					title={b.shortcut ? `${b.label} (${b.shortcut})` : b.label}
					onMouseDown={(e) => {
						if (b.keepFocus !== false) e.preventDefault();
						b.onMouseDown?.();
					}}
					onClick={b.onClick}
				>
					<Icon name={b.icon} size={16} />
				</button>
			))}
		</div>
	);
}

// ------------------------------------------------------------------ Feld mit Beschriftung und Button daneben

/**
 * Feld mit Beschriftung. `info` (ab 0.5.4): Info-Button (i) direkt hinter der Beschriftung, eigener Button mit Namen
 * „Mehr zu <Beschriftung>“; er gehört nicht zum Namen des Felds.
 */
export function LabeledField(props: { label: string; hint?: string; error?: string | null; info?: React.ReactNode; children: (id: string, describedBy: string | undefined) => React.ReactNode; actions?: React.ReactNode }) {
	const id = React.useId();
	const hintId = props.hint || props.error ? `${id}-hint` : undefined;
	const label = (
		<label className="eda-label" htmlFor={id}>
			{props.label}
		</label>
	);
	return (
		<div className={`eda-field${props.error ? " eda-field--error" : ""}`}>
			{props.info ? (
				<div className="eda-label-row">
					{label}
					<InfoButton label={`Mehr zu ${props.label}`}>{props.info}</InfoButton>
				</div>
			) : (
				label
			)}
			<div className="eda-field__row">
				{props.children(id, hintId)}
				{props.actions}
			</div>
			{props.error ? (
				<p id={hintId} className="eda-error">
					{props.error}
				</p>
			) : props.hint ? (
				<p id={hintId} className="eda-help">
					{props.hint}
				</p>
			) : null}
		</div>
	);
}

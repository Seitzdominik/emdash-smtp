/**
 * Bestätigungsdialog für alle EmDash-Plugins (ab 0.4.1), statt window.confirm.
 *
 * - Natives <dialog> mit showModal(): liegt über allem, der Rest der Seite ist gesperrt. Dazu role, aria-modal und
 *   aria-labelledby, der Fokus bleibt im Dialog (Tab läuft im Kreis).
 * - Beim Öffnen springt der Fokus ins Eingabefeld (mit `confirmWord`) bzw. auf „Abbrechen“; Escape und „Abbrechen“
 *   schließen, danach kehrt der Fokus zum Auslöser zurück.
 * - Mit `confirmWord` ist der Button erst aktiv, wenn die Eingabe genau passt (Leerzeichen am Rand egal, Groß- und
 *   Kleinschreibung zählt).
 * - Während `onConfirm` läuft, ist der Button gesperrt (kein doppeltes Auslösen); ein Fehler erscheint im Dialog, der
 *   dann offen bleibt. Schließen nach Erfolg ist Sache des Aufrufers (oder `useConfirm`).
 */
import * as React from "react";
import { buttonClass } from "./button";

export interface ConfirmOptions {
	title: string;
	text?: React.ReactNode;
	confirmLabel: string;
	cancelLabel?: string;
	tone?: "normal" | "danger";
	/** Muss eingetippt werden, z. B. eine Rechnungsnummer */
	confirmWord?: string;
}

export interface ConfirmDialogProps extends ConfirmOptions {
	open: boolean;
	onConfirm: () => void | Promise<void>;
	onCancel: () => void;
	/** Von außen gesperrt (zusätzlich zur Sperre, während onConfirm läuft) */
	busy?: boolean;
	/** Fehlertext von außen; ein Fehler aus onConfirm erscheint auch ohne */
	error?: string | null;
}

/** Eingabe passt zum Bestätigungswort (ohne Wort: immer) */
export function confirmWordMatches(input: string, word: string | undefined): boolean {
	return word === undefined || input.trim() === word;
}

/**
 * Führt onConfirm höchstens einmal gleichzeitig aus: true = erfolgreich, false = lief schon oder Fehler (dann
 * steht der Text in setError).
 */
export function confirmRunner(onConfirm: () => unknown, cb: { setBusy(b: boolean): void; setError(e: string | null): void }) {
	let running = false;
	return async (): Promise<boolean> => {
		if (running) return false;
		running = true;
		cb.setBusy(true);
		cb.setError(null);
		try {
			await onConfirm();
			return true;
		} catch (e) {
			cb.setError(e instanceof Error && e.message ? e.message : "Das hat nicht geklappt. Bitte noch einmal versuchen.");
			return false;
		} finally {
			running = false;
			cb.setBusy(false);
		}
	};
}

const FOCUSABLE = "button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href],[tabindex]:not([tabindex='-1'])";

export function ConfirmDialog(props: ConfirmDialogProps) {
	const ref = React.useRef<HTMLDialogElement>(null);
	const input = React.useRef<HTMLInputElement>(null);
	const cancel = React.useRef<HTMLButtonElement>(null);
	const opener = React.useRef<HTMLElement | null>(null);
	const id = React.useId();
	const [word, setWord] = React.useState("");
	const [pending, setPending] = React.useState(false);
	const [ownError, setOwnError] = React.useState<string | null>(null);
	const latest = React.useRef(props.onConfirm);
	latest.current = props.onConfirm;
	const run = React.useMemo(() => confirmRunner(() => latest.current(), { setBusy: setPending, setError: setOwnError }), []);

	const locked = pending || Boolean(props.busy);
	const ready = confirmWordMatches(word, props.confirmWord) && !locked;

	React.useEffect(() => {
		const d = ref.current;
		if (!d) return;
		if (props.open && !d.open) {
			opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
			setWord("");
			setOwnError(null);
			if (typeof d.showModal === "function") d.showModal();
			else d.setAttribute("open", "");
			requestAnimationFrame(() => (props.confirmWord !== undefined ? input.current : cancel.current)?.focus());
		} else if (!props.open && d.open) {
			if (typeof d.close === "function") d.close();
			else d.removeAttribute("open");
			const back = opener.current;
			opener.current = null;
			requestAnimationFrame(() => back?.isConnected && back.focus());
		}
	}, [props.open, props.confirmWord]);

	const onKeyDown = (e: React.KeyboardEvent<HTMLDialogElement>) => {
		if (e.key !== "Tab") return;
		const list = [...(ref.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
		if (!list.length) return;
		const first = list[0]!;
		const last = list[list.length - 1]!;
		if (e.shiftKey && document.activeElement === first) {
			e.preventDefault();
			last.focus();
		} else if (!e.shiftKey && document.activeElement === last) {
			e.preventDefault();
			first.focus();
		}
	};

	const error = props.error ?? ownError;
	return (
		<dialog
			ref={ref}
			className={`eda-confirm${props.tone === "danger" ? " eda-confirm--danger" : ""}`}
			role="dialog"
			aria-modal="true"
			aria-labelledby={`${id}-titel`}
			aria-describedby={props.text ? `${id}-text` : undefined}
			onKeyDown={onKeyDown}
			onCancel={(e) => {
				// Escape: Zustand bleibt beim Aufrufer; während einer laufenden Aktion nicht schließen
				e.preventDefault();
				if (!locked) props.onCancel();
			}}
		>
			<form
				method="dialog"
				onSubmit={(e) => {
					e.preventDefault();
					if (ready) void run();
				}}
			>
				<h2 id={`${id}-titel`} className="eda-confirm__title">
					{props.title}
				</h2>
				{props.text && (
					<div id={`${id}-text`} className="eda-confirm__text">
						{props.text}
					</div>
				)}
				{props.confirmWord !== undefined && (
					<label className="eda-confirm__word">
						<span>
							Zur Bestätigung <strong>{props.confirmWord}</strong> eingeben
						</span>
						<input ref={input} value={word} onChange={(e) => setWord(e.target.value)} autoComplete="off" spellCheck={false} disabled={locked} />
					</label>
				)}
				{error && (
					<p className="eda-confirm__error" role="alert">
						{error}
					</p>
				)}
				<div className="eda-confirm__actions">
					<button ref={cancel} type="button" className={buttonClass("secondary")} disabled={locked} onClick={props.onCancel}>
						{props.cancelLabel ?? "Abbrechen"}
					</button>
					<button type="submit" className={buttonClass(props.tone === "danger" ? "danger" : "primary")} disabled={!ready} aria-busy={locked || undefined}>
						{locked ? `${props.confirmLabel} …` : props.confirmLabel}
					</button>
				</div>
			</form>
		</dialog>
	);
}

/**
 * Für einfache Nachfragen: `const [dialog, ask] = useConfirm();` – `dialog` einmal rendern, dann
 * `if (!(await ask({ title, confirmLabel }))) return;`. Mit `action` läuft die Aktion im Dialog (gesperrt, Fehler im
 * Dialog), ask liefert true erst nach Erfolg.
 */
export function useConfirm(): [React.ReactNode, (o: ConfirmOptions & { action?: () => void | Promise<void> }) => Promise<boolean>] {
	const [opts, setOpts] = React.useState<(ConfirmOptions & { action?: () => void | Promise<void> }) | null>(null);
	const resolver = React.useRef<((v: boolean) => void) | null>(null);
	const last = React.useRef<ConfirmOptions>({ title: "", confirmLabel: "" });
	if (opts) last.current = opts;
	const finish = React.useCallback((v: boolean) => {
		resolver.current?.(v);
		resolver.current = null;
		setOpts(null);
	}, []);
	const ask = React.useCallback(
		(o: ConfirmOptions & { action?: () => void | Promise<void> }) =>
			new Promise<boolean>((res) => {
				resolver.current?.(false);
				resolver.current = res;
				setOpts(o);
			}),
		[],
	);
	React.useEffect(() => () => resolver.current?.(false), []);
	const { title, text, confirmLabel, cancelLabel, tone, confirmWord } = last.current;
	const dialog = (
		<ConfirmDialog
			open={opts !== null}
			title={title}
			text={text}
			confirmLabel={confirmLabel}
			cancelLabel={cancelLabel}
			tone={tone}
			confirmWord={confirmWord}
			onConfirm={async () => {
				await opts?.action?.();
				finish(true);
			}}
			onCancel={() => finish(false)}
		/>
	);
	return [dialog, ask];
}

/**
 * Seitenrahmen für alle EmDash-Plugins (UI-Leitfaden §2): Kopfzeile über die ganze Breite, linke Navigation mit
 * Icons (Dashboard zuerst, Trennlinie, Einstellungen ganz unten), Inhalt rechts.
 *
 * Der jeweilige Bereich füllt die Kopfzeile selbst mit <PageHeader> (Breadcrumb, Titel, Status, Speicherstatus,
 * Aktionen). Ungespeicherte Änderungen meldet er mit `dirty`; der Rahmen fragt dann vor dem Wechsel nach.
 */
import * as React from "react";
import { createPortal } from "react-dom";
import { useConfirm } from "./confirm";
import { SaveStatus } from "./controls";
import { Icon, type IconName } from "./icons";

export interface NavItem<T extends string = string> {
	id: T;
	label: string;
	icon: IconName;
	/** Zahl am Eintrag, z. B. fehlgeschlagene Mails */
	badge?: number;
	/** Unter der Trennlinie (selten gebraucht) */
	bottom?: boolean;
}

interface ShellCtx {
	left: HTMLElement | null;
	right: HTMLElement | null;
	setDirty(d: boolean): void;
	/** Wechsel mit Nachfrage (Dialog) bei ungespeicherten Änderungen */
	guard(go: () => void): void;
}

const Ctx = React.createContext<ShellCtx>({ left: null, right: null, setDirty: () => {}, guard: (go) => go() });

export const DISCARD_QUESTION = "Ungespeicherte Änderungen verwerfen?";

/** Nachfrage vor dem Verlassen eines Bereichs mit ungespeicherten Änderungen */
export function useGuard() {
	return React.useContext(Ctx).guard;
}

export function AdminShell<T extends string>(props: { items: NavItem<T>[]; active: T; onNavigate: (id: T) => void; navLabel: string; children: React.ReactNode }) {
	const [left, setLeft] = React.useState<HTMLElement | null>(null);
	const [right, setRight] = React.useState<HTMLElement | null>(null);
	const dirty = React.useRef(false);
	const [dialog, ask] = useConfirm();

	React.useEffect(() => {
		const h = (e: BeforeUnloadEvent) => {
			if (!dirty.current) return;
			e.preventDefault();
			e.returnValue = "";
		};
		window.addEventListener("beforeunload", h);
		return () => window.removeEventListener("beforeunload", h);
	}, []);

	const ctx = React.useMemo<ShellCtx>(
		() => ({
			left,
			right,
			setDirty: (d) => void (dirty.current = d),
			guard: (go) => {
				const leave = () => {
					dirty.current = false;
					go();
				};
				if (!dirty.current) return leave();
				void ask({ title: DISCARD_QUESTION, text: "Die Änderungen auf dieser Seite sind noch nicht gespeichert.", confirmLabel: "Verwerfen", cancelLabel: "Weiter bearbeiten", tone: "danger" }).then((ok) => ok && leave());
			},
		}),
		[left, right, ask],
	);

	const navButton = (t: NavItem<T>) => (
		<button key={t.id} type="button" aria-current={props.active === t.id ? "page" : undefined} onClick={() => props.active !== t.id && ctx.guard(() => props.onNavigate(t.id))}>
			<Icon name={t.icon} />
			<span>{t.label}</span>
			{t.badge ? (
				<span className="eda-badge" aria-label={`${t.badge} offen`}>
					{t.badge}
				</span>
			) : null}
		</button>
	);
	const top = props.items.filter((t) => !t.bottom);
	const bottom = props.items.filter((t) => t.bottom);

	return (
		<Ctx.Provider value={ctx}>
			<header className="eda-head">
				<div className="eda-head__left" ref={setLeft} />
				<div className="eda-head__right" ref={setRight} />
			</header>
			<div className="eda-shell">
				<nav className="eda-nav" aria-label={props.navLabel}>
					{top.map(navButton)}
					{bottom.length > 0 && <div className="eda-nav__sep" role="separator" />}
					{bottom.map(navButton)}
				</nav>
				<main className="eda-main">{props.children}</main>
			</div>
			{dialog}
		</Ctx.Provider>
	);
}

export interface Crumb {
	label: string;
	onClick?: () => void;
}

/**
 * Kopfzeile des aktuellen Bereichs. `dirty` undefined = Bereich speichert nichts (kein Speicherstatus).
 */
export function PageHeader(props: { crumbs: Crumb[]; title: string; status?: React.ReactNode; dirty?: boolean; actions?: React.ReactNode }) {
	const ctx = React.useContext(Ctx);
	const { setDirty } = ctx;
	React.useEffect(() => {
		setDirty(Boolean(props.dirty));
		return () => setDirty(false);
	}, [props.dirty, setDirty]);
	return (
		<>
			{ctx.left &&
				createPortal(
					<>
						<nav className="eda-crumbs" aria-label="Pfad">
							<ol>
								{props.crumbs.map((c, i) => (
									<li key={`${c.label}-${i}`}>
										{c.onClick && i < props.crumbs.length - 1 ? (
											<button type="button" onClick={() => ctx.guard(c.onClick!)}>
												{c.label}
											</button>
										) : (
											<span aria-current={i === props.crumbs.length - 1 ? "page" : undefined}>{c.label}</span>
										)}
									</li>
								))}
							</ol>
						</nav>
						<div className="eda-head__title">
							<h2>{props.title}</h2>
							{props.status}
						</div>
					</>,
					ctx.left,
				)}
			{ctx.right &&
				createPortal(
					<>
						{props.dirty !== undefined && <SaveStatus dirty={props.dirty} />}
						{props.actions}
					</>,
					ctx.right,
				)}
		</>
	);
}

/** Überschrift des Bereichs mit einem Satz Erklärung */
export function SectionHead({ title, intro, children }: { title: string; intro?: React.ReactNode; children?: React.ReactNode }) {
	return (
		<div className="eda-pagehead">
			<div>
				<h2>{title}</h2>
				{intro && <p>{intro}</p>}
			</div>
			{children}
		</div>
	);
}

/** Status-Marke in der Kopfzeile oder in Listen */
export function Chip({ tone = "neutral", children }: { tone?: "neutral" | "ok" | "warn" | "error" | "info"; children: React.ReactNode }) {
	return <span className={`eda-chip eda-chip--${tone}`}>{children}</span>;
}

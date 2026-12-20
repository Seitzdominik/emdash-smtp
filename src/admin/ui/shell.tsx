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
import { Button, type ButtonVariant } from "./button";
import { MenuButton, SaveStatus, type MenuItem } from "./controls";
import { Icon, type IconName } from "./icons";
import { InfoButton } from "./info";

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

/** Aktion in der Kopfzeile (§ 11.2). `type`/`form`: Submit eines Formulars auf der Seite. */
export interface HeaderAction {
	label: string;
	onClick?: () => void;
	href?: string;
	icon?: IconName;
	/** Nur bei der primären Aktion: rot gefüllt (Erstatten, Löschen) */
	tone?: "danger";
	disabled?: boolean;
	busy?: boolean;
	/** Text während `busy`, z. B. „Speichert …“ */
	busyText?: string;
	/** Tooltip, z. B. warum die Aktion gesperrt ist */
	title?: string;
	type?: "button" | "submit";
	form?: string;
}

/** Höchstens zwei sekundäre Aktionen stehen sichtbar; weitere wandern an den Anfang des „…“-Menüs */
export function splitHeaderActions(secondary: HeaderAction[] = [], menu: MenuItem[] = []): { visible: HeaderAction[]; menu: MenuItem[] } {
	const extra = secondary.slice(2).map<MenuItem>((a) => ({ label: a.label, icon: a.icon, disabled: a.disabled || a.busy, onSelect: () => (a.href ? window.location.assign(a.href) : a.onClick?.()) }));
	return { visible: secondary.slice(0, 2), menu: [...extra, ...menu] };
}

function ActionButton({ a, variant }: { a: HeaderAction; variant: ButtonVariant }) {
	if (a.href)
		return (
			<Button variant={variant} icon={a.icon} href={a.href} title={a.title}>
				{a.label}
			</Button>
		);
	return (
		<Button variant={variant} icon={a.icon} type={a.type ?? "button"} form={a.form} disabled={a.disabled} busy={a.busy} busyText={a.busyText} title={a.title} onClick={a.onClick}>
			{a.label}
		</Button>
	);
}

/**
 * Kopfzeile des aktuellen Bereichs (§ 2, § 11.2). Links Breadcrumb (im Detail mit Nummer bzw. Name, nie „Detail“),
 * Titel und Status (z. B. ein klickbarer <Chip>). Rechts Speicherstatus, `extra` (z. B. Schalter Test | Live), bis
 * zu zwei sekundäre Aktionen, höchstens eine primäre und das „…“-Menü.
 * `dirty` undefined = Bereich speichert nichts (kein Speicherstatus).
 */
export function PageHeader(props: { crumbs: Crumb[]; title: string; status?: React.ReactNode; dirty?: boolean; primary?: HeaderAction; secondary?: HeaderAction[]; menu?: MenuItem[]; menuLabel?: string; extra?: React.ReactNode }) {
	const ctx = React.useContext(Ctx);
	const { setDirty } = ctx;
	React.useEffect(() => {
		setDirty(Boolean(props.dirty));
		return () => setDirty(false);
	}, [props.dirty, setDirty]);
	const { visible, menu } = splitHeaderActions(props.secondary, props.menu);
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
						{props.extra}
						{visible.map((a) => (
							<ActionButton key={a.label} a={a} variant="secondary" />
						))}
						{props.primary && <ActionButton a={props.primary} variant={props.primary.tone === "danger" ? "danger" : "primary"} />}
						{menu.length > 0 && <MenuButton label={props.menuLabel ?? "Weitere Aktionen"} items={menu} />}
					</>,
					ctx.right,
				)}
		</>
	);
}

/** Überschrift des Bereichs mit höchstens einem Satz Erklärung; längere Erklärungen über `info` (Info-Knopf) */
export function SectionHead({ title, intro, info, children }: { title: string; intro?: React.ReactNode; info?: React.ReactNode; children?: React.ReactNode }) {
	return (
		<div className="eda-pagehead">
			<div>
				<div className="eda-pagehead__title">
					<h2>{title}</h2>
					{info && (
						<InfoButton label={`Mehr zu ${title}`} title={title}>
							{info}
						</InfoButton>
					)}
				</div>
				{intro && <p>{intro}</p>}
			</div>
			{children}
		</div>
	);
}

export type ChipTone = "neutral" | "ok" | "warn" | "error" | "info";

/**
 * Status-Marke (Badge) in der Kopfzeile oder in Listen. Mit `onClick` bzw. `href` klickbar (§ 11.2), wenn es einen
 * Ort gibt, an dem man den Zustand ändert, z. B. „Versand aktiv“ → Versand. `label` sagt dann, wohin es geht
 * (Tooltip und Screenreader), z. B. „Zum Versand“.
 */
export function Chip({ tone = "neutral", children, onClick, href, label }: { tone?: ChipTone; children: React.ReactNode; onClick?: () => void; href?: string; label?: string }) {
	const cls = `eda-chip eda-chip--${tone}`;
	if (!onClick && !href) return <span className={cls}>{children}</span>;
	const inner = (
		<>
			{children}
			{label && <span className="eda-sr"> – {label}</span>}
			<Icon name="chevronRight" size={12} />
		</>
	);
	return href ? (
		<a className={`${cls} eda-chip--link`} href={href} title={label}>
			{inner}
		</a>
	) : (
		<button type="button" className={`${cls} eda-chip--link`} title={label} onClick={onClick}>
			{inner}
		</button>
	);
}

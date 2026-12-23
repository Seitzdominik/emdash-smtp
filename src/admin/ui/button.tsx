/**
 * Button-Stufen (UI-Leitfaden § 11.3, ab 0.5.0). Es gibt genau diese Varianten:
 *
 * - primary: gefüllt in der Akzentfarbe, eine je Seite bzw. Card (Speichern, Senden)
 * - danger: gefüllt rot (Löschen, Erstatten, Beenden; auch der Bestätigungs-Button im Dialog)
 * - secondary: Outline ohne Füllung, für alle übrigen Aktionen (Standard)
 * - link: nur für Verweise auf andere Seiten, nie für Aktionen
 * - icon: Outline, nur Icon; `label` ist Pflicht und wird zu aria-label und Tooltip
 *
 * Reine Text-Buttons ohne Rahmen gibt es nicht. Mit `href` entsteht ein Link (<a>) im Aussehen des Buttons.
 */
import * as React from "react";
import { Icon, type IconName } from "./icons";

export const BUTTON_VARIANTS = ["primary", "danger", "secondary", "link", "icon"] as const;
export type ButtonVariant = (typeof BUTTON_VARIANTS)[number];

/** CSS-Klassen einer Stufe (auch für Elemente, die selbst kein <Button> sind, z. B. ein Submit im Formular) */
export function buttonClass(variant: ButtonVariant = "secondary", size?: "sm", extra?: string): string {
	return ["eda-btn", `eda-btn--${variant}`, size === "sm" ? "eda-btn--sm" : "", extra ?? ""].filter(Boolean).join(" ");
}

interface Own {
	variant?: ButtonVariant;
	size?: "sm";
	/** Icon vor dem Text (bei variant="icon" das einzige Zeichen) */
	icon?: IconName;
	/** Beschriftung für Screenreader und Tooltip; bei variant="icon" Pflicht */
	label?: string;
	/** Läuft gerade: gesperrt, aria-busy; `busyText` ersetzt dann den Text */
	busy?: boolean;
	busyText?: string;
	children?: React.ReactNode;
}

export type ButtonProps = Own & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children"> & { href?: undefined; ref?: React.Ref<HTMLButtonElement> };
export type LinkButtonProps = Own & Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "children"> & { href: string; ref?: React.Ref<HTMLAnchorElement> };

export function Button(props: ButtonProps | LinkButtonProps) {
	const { variant = "secondary", size, icon, label, busy, busyText, children, className, ...rest } = props;
	const iconOnly = variant === "icon";
	const cls = buttonClass(variant, size, className);
	const iconSize = iconOnly ? (size === "sm" ? 15 : 16) : size === "sm" ? 14 : 16;
	const content = (
		<>
			{(icon || iconOnly) && <Icon name={icon ?? "more"} size={iconSize} />}
			{!iconOnly && (busy && busyText ? busyText : children)}
		</>
	);
	const a11y = iconOnly ? { "aria-label": label, title: rest.title ?? label } : label ? { "aria-label": label } : {};
	if (typeof rest.href === "string") {
		const { ref, ...anchor } = rest as Omit<LinkButtonProps, keyof Own | "className">;
		return (
			<a ref={ref} className={cls} {...anchor} {...a11y}>
				{content}
			</a>
		);
	}
	const { ref, type, disabled, ...button } = rest as Omit<ButtonProps, keyof Own | "className">;
	return (
		<button ref={ref} type={type ?? "button"} className={cls} disabled={disabled || busy} aria-busy={busy || undefined} {...button} {...a11y}>
			{content}
		</button>
	);
}

/**
 * Feste Icons für alle EmDash-Plugins (UI-Leitfaden §7). Linien-Icons im 24er-Raster, Farbe über currentColor.
 * Ohne Abhängigkeit zum Plugin, damit sich der Ordner ui/ später herauslösen lässt.
 */
import * as React from "react";

const P = {
	// Navigation und Aktionen
	dashboard: "M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z",
	mail: "M3 6.5A1.5 1.5 0 0 1 4.5 5h15A1.5 1.5 0 0 1 21 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5zM3.5 6.5 12 13l8.5-6.5",
	clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3 2",
	send: "M21 3 10 14M21 3l-7 18-4-7-7-4z",
	log: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
	settings:
		"M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z",
	pencil: "M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4",
	trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
	copy: "M9 9h11v11H9zM5 15H4V4h11v1",
	link: "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7",
	plus: "M12 5v14M5 12h14",
	check: "M5 12.5 10 17 19 7",
	close: "M6 6l12 12M18 6 6 18",
	chevronDown: "M6 9l6 6 6-6",
	chevronRight: "M9 6l6 6-6 6",
	arrowUp: "M12 19V5M6 11l6-6 6 6",
	arrowDown: "M12 5v14M6 13l6 6 6-6",
	more: "M5 12h.01M12 12h.01M19 12h.01",
	refresh: "M20 11a8 8 0 0 0-14.7-4.3L4 8M4 4v4h4M4 13a8 8 0 0 0 14.7 4.3L20 16M20 20v-4h-4",
	eye: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
	alert: "M12 3 2 20h20zM12 10v4M12 17h.01",
	info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 11v5M12 8h.01",
	grip: "M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01",
	// Textformat
	bold: "M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z",
	italic: "M14 5h-4M14 19h-4M14 5l-4 14",
	underline: "M7 4v7a5 5 0 0 0 10 0V4M5 20h14",
	// Arten von Mails
	bestaetigung: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM8 12.5l2.5 2.5L16 9.5",
	rechnung: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3",
	erinnerung: "M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 21h4",
	zugang: "M15 7a4 4 0 1 1-3.9 4.9L4 19v2h3v-2h2v-2h2l1.1-1.1A4 4 0 0 1 15 7ZM16 10h.01",
	werbung: "M4 10v4h3l6 4V6L7 10zM17 9a4 4 0 0 1 0 6",
	konto: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21a8 8 0 0 1 16 0",
	hinweis: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 11v5M12 8h.01",
	// Bausteine
	text: "M4 6h16M4 10h16M4 14h10M4 18h12",
	list: "M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01",
	image: "M4 5h16v14H4zM4 15l4.5-4.5 4 4L15 12l5 5M15.5 9h.01",
	button: "M3 8.5A2.5 2.5 0 0 1 5.5 6h13A2.5 2.5 0 0 1 21 8.5v7a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 15.5zM8 12h8",
	notice: "M4 4h16v16H4zM12 8v5M12 16h.01",
	steps: "M10 6h10M10 12h10M10 18h10M4 5l1.5-1V9M4 14.5a1.5 1.5 0 1 1 2.6 1L4 19h3",
	video: "M4 5h16v14H4zM10 9l5 3-5 3z",
	divider: "M3 12h18",
	lock: "M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3",
	items: "M3 5h18v14H3zM3 10h18M9 10v9",
	chart: "M4 20V10M10 20V4M16 20v-7M22 20H2",
	// Shop und Daten (ab 0.4.1)
	cart: "M3 4h2l2.4 11h10.2L20 8H6.2M9 21a1 1 0 1 0 0-2 1 1 0 0 0 0 2ZM17 21a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z",
	package: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9M8 5.25l8 4.5",
	repeat: "M17 2l3 3-3 3M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3M20 13v2a4 4 0 0 1-4 4H4",
	users: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM2 21a7 7 0 0 1 14 0M16 3.5a4 4 0 0 1 0 7.5M18 14.5a7 7 0 0 1 4 6.5",
	table: "M3 5h18v14H3zM3 10h18M3 15h18M9 5v14",
	truck: "M14 17V6H2v11h2M8 17h8M20 17h2v-4l-4-4h-4M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM18 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
	// Listen und Hinweise (ab 0.5.0)
	search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4",
	arrowRight: "M5 12h14M13 6l6 6-6 6",
	// Formulare (ab 0.5.2): Blatt mit zwei beschrifteten Eingabefeldern
	form: "M5 3h14v18H5zM8 6.5h4M8 9h8v2.5H8zM8 14h4M8 16.5h8V19H8z",
	// Firma und Geld (ab 0.5.9)
	building: "M5 21V4h9v17M14 9h5v12M3 21h18M8 8h3M8 12h3M8 16h3",
	euro: "M18.5 6.5a7 7 0 1 0 0 11M4 10.5h9M4 13.5h9",
} as const;

export type IconName = keyof typeof P;

/** Dekorativ (aria-hidden). Bedeutung trägt der Button mit aria-label oder sichtbarem Text. */
export function Icon({ name, size = 18, className }: { name: IconName; size?: number; className?: string }) {
	return (
		<svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
			<path d={P[name]} />
		</svg>
	);
}

export function isIconName(v: unknown): v is IconName {
	return typeof v === "string" && Object.hasOwn(P, v);
}

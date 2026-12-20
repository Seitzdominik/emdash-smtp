/**
 * Bereiche der Admin-Seite „E-Mails“ und ihre Adresse im Hash (ab 0.4.0). Reine Funktionen, damit testbar.
 *
 *   #bereich=geplant            Bereich
 *   #mail=<id>&anrede=du|sie    Mail-Editor (Format wie bis 0.3, alte Links bleiben gültig)
 */
import type { IconName } from "./ui/icons";

export type Anrede = "du" | "sie";

export const SECTIONS = ["dashboard", "mails", "geplant", "versand", "protokoll", "einstellungen"] as const;
export type Section = (typeof SECTIONS)[number];

export interface Route {
	section: Section;
	mail?: { id: string; anrede: Anrede };
}

/** Reihenfolge nach UI-Leitfaden §2: Dashboard zuerst, Trennlinie, Einstellungen ganz unten */
export const NAV: { id: Section; label: string; intro: string; icon: IconName; bottom?: true; adminOnly?: true }[] = [
	{ id: "dashboard", label: "Dashboard", intro: "Was gerade läuft, was noch fehlt, und wie viele Mails rausgehen.", icon: "dashboard" },
	{ id: "mails", label: "E-Mails", intro: "Texte der Mails, die diese Website verschickt. Eine Zeile anklicken, um sie zu bearbeiten.", icon: "mail" },
	{ id: "geplant", label: "Geplant", intro: "Eigene Mails der Produkte: wann sie rausgehen und was mit ihnen passiert ist.", icon: "clock" },
	{ id: "versand", label: "Versand", intro: "Über welchen Server die Mails rausgehen. Mit Testmail.", icon: "send", bottom: true, adminOnly: true },
	{ id: "protokoll", label: "Protokoll", intro: "Wer wann etwas geändert hat. Ohne Passwörter und Empfängeradressen.", icon: "log", bottom: true, adminOnly: true },
	{ id: "einstellungen", label: "Einstellungen", intro: "Anrede und Aussehen aller Mails.", icon: "settings", bottom: true, adminOnly: true },
];

export function isSection(v: unknown): v is Section {
	return typeof v === "string" && (SECTIONS as readonly string[]).includes(v);
}

/** Welche Bereiche jemand sieht. Der Server prüft die Rechte zusätzlich selbst. */
export function visibleSections(isAdmin: boolean): Section[] {
	return NAV.filter((n) => isAdmin || !n.adminOnly).map((n) => n.id);
}

/** Alte Seiten /mails und /geplant öffnen den passenden Bereich */
export function sectionForPath(path: string): Section {
	return path === "/mails" ? "mails" : path === "/geplant" ? "geplant" : "dashboard";
}

const MAIL_ID = /^[a-z0-9][a-z0-9.-]{0,120}$/;

export function parseHash(hash: string, fallback: Section): Route {
	const params = new URLSearchParams(hash.replace(/^#/, ""));
	const mail = params.get("mail");
	if (mail && MAIL_ID.test(mail)) {
		const anrede = params.get("anrede") === "sie" ? "sie" : "du";
		return { section: "mails", mail: { id: mail, anrede } };
	}
	const b = params.get("bereich");
	return { section: isSection(b) ? b : fallback };
}

export function buildHash(r: Route): string {
	if (r.mail) return `mail=${r.mail.id}&anrede=${r.mail.anrede}`;
	return r.section === "dashboard" ? "" : `bereich=${r.section}`;
}

/** Route auf das beschränken, was jemand sehen darf */
export function allowedRoute(r: Route, isAdmin: boolean): Route {
	return visibleSections(isAdmin).includes(r.section) ? r : { section: "dashboard" };
}

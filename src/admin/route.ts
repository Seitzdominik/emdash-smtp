/**
 * Bereiche der Admin-Seite „E-Mails“ und ihre Adresse im Hash (ab 0.4.0). Reine Funktionen, damit testbar.
 *
 *   #bereich=geplant            Bereich
 *   #bereich=mails&gruppe=commerce   Liste, zur Gruppe gescrollt (Pfad im Editor)
 *   #mail=<id>&anrede=du|sie    Mail-Editor (Format wie bis 0.3, alte Links bleiben gültig)
 */
import type { IconName } from "./ui/icons";

export type Anrede = "du" | "sie";

export const SECTIONS = ["dashboard", "mails", "geplant", "versand", "protokoll", "einstellungen"] as const;
export type Section = (typeof SECTIONS)[number];

export interface Route {
	section: Section;
	mail?: { id: string; anrede: Anrede };
	/** Gruppe der Mail-Liste (Herkunft), nur bei `mails` ohne `mail` */
	gruppe?: string;
}

/** Reihenfolge nach UI-Leitfaden §2: Dashboard zuerst; unter der Trennlinie höchstens zwei Punkte, Einstellungen ganz unten */
export const NAV: { id: Section; label: string; intro: string; icon: IconName; bottom?: true; adminOnly?: true }[] = [
	{ id: "dashboard", label: "Dashboard", intro: "Was gerade läuft, was noch fehlt, und wie viele Mails rausgehen.", icon: "dashboard" },
	{ id: "mails", label: "Vorlagen", intro: "Texte der Mails, die diese Website verschickt.", icon: "mail" },
	{ id: "geplant", label: "Geplant", intro: "Eigene Mails der Produkte: wann sie rausgehen und was mit ihnen passiert ist.", icon: "clock" },
	{ id: "versand", label: "Versand", intro: "Über welchen Server die Mails rausgehen, mit Testmail.", icon: "send", adminOnly: true },
	{ id: "protokoll", label: "Protokoll", intro: "Wer wann etwas geändert hat, ohne Passwörter und Empfängeradressen.", icon: "log", bottom: true, adminOnly: true },
	{ id: "einstellungen", label: "Einstellungen", intro: "Anrede und Aussehen aller Mails, dazu der KI-Zugriff.", icon: "settings", bottom: true, adminOnly: true },
];

export function isSection(v: unknown): v is Section {
	return typeof v === "string" && (SECTIONS as readonly string[]).includes(v);
}

/** Welche Bereiche jemand sieht. Der Server prüft die Rechte zusätzlich selbst. */
export function visibleSections(isAdmin: boolean): Section[] {
	return NAV.filter((n) => isAdmin || !n.adminOnly).map((n) => n.id);
}

/**
 * Alte Seiten /mails und /geplant: Adresse der Startseite mit Bereich im Hash, damit EmDash den Titel „E-Mails“
 * zeigt (den Tab-Titel nimmt EmDash nur aus `adminPages`). Ein Editor-Link (`#mail=…`) bleibt erhalten.
 * `null`, wenn der Pfad nicht passt.
 */
export function canonicalUrl(pathname: string, search: string, hash: string): string | null {
	const m = /^(.*\/)(mails|geplant)\/?$/.exec(pathname);
	if (!m) return null;
	const section = sectionForPath(`/${m[2]}`);
	const route = parseHash(hash, section);
	return `${m[1]}${search}#${buildHash(route.section === "dashboard" ? { section } : route)}`;
}

/** Alte Seiten /mails und /geplant öffnen den passenden Bereich */
export function sectionForPath(path: string): Section {
	return path === "/mails" ? "mails" : path === "/geplant" ? "geplant" : "dashboard";
}

const MAIL_ID = /^[a-z0-9][a-z0-9.-]{0,120}$/;
const GRUPPE = /^[a-z0-9][a-z0-9-]{0,40}$/;

export function parseHash(hash: string, fallback: Section): Route {
	const params = new URLSearchParams(hash.replace(/^#/, ""));
	const mail = params.get("mail");
	if (mail && MAIL_ID.test(mail)) {
		const anrede = params.get("anrede") === "sie" ? "sie" : "du";
		return { section: "mails", mail: { id: mail, anrede } };
	}
	const b = params.get("bereich");
	const section = isSection(b) ? b : fallback;
	const gruppe = params.get("gruppe");
	return section === "mails" && gruppe && GRUPPE.test(gruppe) ? { section, gruppe } : { section };
}

export function buildHash(r: Route): string {
	if (r.mail) return `mail=${r.mail.id}&anrede=${r.mail.anrede}`;
	if (r.section === "mails" && r.gruppe && GRUPPE.test(r.gruppe)) return `bereich=mails&gruppe=${r.gruppe}`;
	return r.section === "dashboard" ? "" : `bereich=${r.section}`;
}

/**
 * Steht die Seite schon auf der Übersicht des Bereichs, also ohne offene Mail, Gruppe, Suche und Filter? Suche und
 * Filter der Listen stehen nur im Hash (ui/toolbar.tsx), nicht in der Route.
 */
export function isOverview(r: Route, hash: string): boolean {
	if (buildHash(r) !== buildHash({ section: r.section })) return false;
	return [...new URLSearchParams(hash.replace(/^#/, "")).keys()].every((k) => k === "bereich");
}

/** Route auf das beschränken, was jemand sehen darf */
export function allowedRoute(r: Route, isAdmin: boolean): Route {
	return visibleSections(isAdmin).includes(r.section) ? r : { section: "dashboard" };
}

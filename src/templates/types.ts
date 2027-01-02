/**
 * Formate der Mail-Vorlagen (emdash-smtp 0.2). Alles reine, JSON-fähige Daten: Manifeste kommen über die
 * `options` aus astro.config ins Plugin (EmDash serialisiert sie als JSON), Inhalte liegen später im Speicher.
 *
 * Feldnamen der Manifeste wie in emdash-commerce (`titel`, `variablen`, `bausteine`), damit Commerce sein
 * vorhandenes Manifest nur ergänzen muss.
 */

// ------------------------------------------------------------------ Inhalt

/** Textstück. `text` darf Platzhalter `{gruppe.feld}` und Zeilenumbrüche enthalten. */
export interface Span {
	text: string;
	bold?: boolean;
	/** Kursiv (ab 0.4.0). Texte ohne das Feld rendern unverändert. */
	italic?: boolean;
	/** Link-Ziel: https:, http:, mailto: oder ein Platzhalter, der dazu wird */
	link?: string;
}

/**
 * Bedingung an einem Baustein: Variable oder Gruppe (`anmeldung`, `kunde.vorname`), mit `!` davor verneint.
 * Gesetzt heißt: nicht leer ("" ), nicht false, keine leere Liste, nicht null.
 */
export type Condition = string;

interface BlockBase {
	when?: Condition;
}

export interface TextBlock extends BlockBase {
	type: "text";
	content: Span[];
}

/** Liste mit festen Einträgen oder aus einer Textliste (`from`, z. B. `bestellung.steuer`). */
export interface ListBlock extends BlockBase {
	type: "list";
	items?: Span[][];
	from?: string;
}

export interface ImageBlock extends BlockBase {
	type: "image";
	/** Absolute https-Adresse (Medienbibliothek liefert sie) oder Platzhalter */
	src: string;
	alt: string;
	link?: string;
	/** Anzeigebreite in px, höchstens 536 (Inhaltsbreite) */
	width?: number;
}

export interface ButtonBlock extends BlockBase {
	type: "button";
	label: string;
	url: string;
}

export type NoticeTone = "info" | "success" | "warning";

export interface NoticeBlock extends BlockBase {
	type: "notice";
	tone: NoticeTone;
	content: Span[];
}

export interface StepsBlock extends BlockBase {
	type: "steps";
	items: { title: string; content: Span[] }[];
}

/** Video als Vorschaubild mit Play-Symbol und Link (kein Mailprogramm spielt eingebettete Videos ab). */
export interface VideoBlock extends BlockBase {
	type: "video";
	url: string;
	thumbnail: string;
	title: string;
}

export interface DividerBlock extends BlockBase {
	type: "divider";
}

/**
 * Positionen aus einer Liste von Einträgen (z. B. `bestellung.positionen`). Nur im Inhalt eines
 * Pflichtbausteins erlaubt. In `label`, `detail`, `amount` stehen Felder des Eintrags als `{.feld}`.
 */
export interface ItemsBlock extends BlockBase {
	type: "items";
	from: string;
	label: string;
	detail?: string;
	amount?: string;
	/** Zeilen unter den Positionen (Gesamt, Steuer), Platzhalter wie im Text */
	totals?: { label: string; value: string; strong?: boolean }[];
}

/** Platz eines Pflichtbausteins in der Vorlage. Inhalt kommt aus dem Manifest, gesperrt. */
export interface RequiredBlock extends BlockBase {
	type: "required";
	id: string;
}

export type Block =
	| TextBlock
	| ListBlock
	| ImageBlock
	| ButtonBlock
	| NoticeBlock
	| StepsBlock
	| VideoBlock
	| DividerBlock
	| ItemsBlock
	| RequiredBlock;

export type BlockType = Block["type"];

/** Bausteine, die man im Editor frei setzen darf. `items` nur in Pflichtbausteinen, `required` nur als Verweis. */
export const EDITOR_BLOCK_TYPES = ["text", "list", "image", "button", "notice", "steps", "video", "divider"] as const satisfies readonly BlockType[];

export interface MailContent {
	betreff: string;
	/** Vorschautext (Preheader), erscheint in der Postfachliste hinter dem Betreff */
	vorschau: string;
	bloecke: Block[];
}

export type Anrede = "du" | "sie";

// ------------------------------------------------------------------ Manifest

export type MailExample = string | boolean | string[];

export interface MailVariable {
	/** Pfad in `vars`, z. B. `bestellung.nummer` */
	name: string;
	beschreibung: string;
	beispiel?: MailExample;
	/** Liste von Einträgen: Felder je Eintrag (Pfad relativ zum Eintrag) */
	felder?: readonly MailVariable[];
	/** Die Gruppe (erster Teil des Pfads) darf null sein */
	optional?: true;
	/**
	 * Wert trägt ein Token oder einen Einmal-Link (Anmelde-, Einladungs-, Vertrags-, Zahl-, Download-Link), ab 0.5.6.
	 * Solche Platzhalter stehen nur als ganze Adresse eines Buttons oder Links (genau `{name}`), nie im Text, nie mit
	 * Text davor oder dahinter und nie in Bildadressen. Fehlt das Feld, gilt die Variable als nicht geheim.
	 */
	secret?: boolean;
}

export interface MailRequiredBlock {
	/** Kennung, meist der Variablenpfad (`bestellung.positionen`, `anmeldung`) */
	name: string;
	titel: string;
	beschreibung: string;
	/** Gesperrter Inhalt; `sie` fehlt → wie `du` */
	inhalt: { du: Block[]; sie?: Block[] };
}

export type MailRecipient = "kunde" | "shop" | "buchhaltung" | (string & {});

/** Lesbare Empfänger für die Admin-Liste und den Editor (ab 0.5.2 an einer Stelle) */
export const MAIL_RECIPIENT_LABELS: Readonly<Record<string, string>> = {
	kunde: "an Kund:innen",
	admin: "an das Team",
	shop: "an den Shop",
	nutzer: "an Nutzer:innen",
	buchhaltung: "an die Buchhaltung",
	betreiber: "an die Betreiber:in",
};

/**
 * Empfänger einer Mail als Text. Unbekannte Schlüssel werden lesbar gemacht statt roh gezeigt:
 * "projekt_team" → "an Projekt Team". Leer bleibt leer.
 */
export function recipientLabel(key: string | null | undefined): string {
	const k = (key ?? "").trim();
	if (!k) return "";
	const known = Object.prototype.hasOwnProperty.call(MAIL_RECIPIENT_LABELS, k) ? MAIL_RECIPIENT_LABELS[k] : undefined;
	if (known) return known;
	const words = k.replace(/[_\-.]+/g, " ").replace(/([a-zäöü])([A-ZÄÖÜ])/g, "$1 $2").trim().split(/\s+/).filter(Boolean);
	if (!words.length) return "";
	return `an ${words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ")}`;
}

/**
 * Art einer Mail (ab 0.4.0) für Icon und Gruppierung im Admin. Gleiche Arten in allen Plugins, damit die Icons überall
 * gleich sind. Das Plugin gibt nur die Art an, nie ein Icon.
 */
export const MAIL_ARTEN = {
	bestaetigung: "Bestätigung",
	rechnung: "Rechnung & Beleg",
	erinnerung: "Erinnerung",
	zugang: "Zugang",
	werbung: "Werbung",
	konto: "Konto & Anmeldung",
	hinweis: "Hinweis",
} as const;
export type MailArt = keyof typeof MAIL_ARTEN;

export function isMailArt(v: unknown): v is MailArt {
	return typeof v === "string" && Object.hasOwn(MAIL_ARTEN, v);
}

export interface MailManifest {
	/** `<plugin>.<name>`, nie umbenennen */
	id: string;
	/** Plugin-ID des Absenders (für die Gruppierung im Admin) */
	plugin: string;
	/** Stand der Standardtexte, z. B. `commerce-0.6.1`. Steigt, wenn sich Standardtext oder Variablen ändern. */
	version: string;
	titel: string;
	beschreibung: string;
	/** Art der Mail (ab 0.4.0, optional). Fehlt sie, ordnet emdash-smtp sie über die ID zu. */
	art?: MailArt;
	/** Unterkategorie in der Mail-Liste (ab 0.4.0, optional, kurzer Text, z. B. „Abos & Raten“). Fehlt sie, ordnet
	 * emdash-smtp sie über die ID zu. */
	gruppe?: string;
	empfaenger: MailRecipient;
	/** Dateien im Anhang (vom Versand, nicht aus der Vorlage) */
	anhaenge?: readonly string[];
	variablen: readonly MailVariable[];
	bausteine: readonly MailRequiredBlock[];
	/** Standardtexte. `sie` ist Pflicht für Mails an Kund:innen, sonst gilt `du` für beide. */
	standard: { du: MailContent; sie?: MailContent };
}

/**
 * Auslöser für eigene Produktmails (ab 0.3.0), angemeldet vom Plugin, das das Ereignis kennt, z. B.
 * `{ id: "commerce.purchase", plugin: "commerce", titel: "Nach dem Kauf", variablen: [...] }`.
 * `variablen` sind die Werte, die das Plugin beim Einplanen mitgibt (ohne `produkt.*`, `seite.*`, `undt.*`).
 */
export interface MailTrigger {
	/** `<plugin>.<name>`, nie umbenennen */
	id: string;
	plugin: string;
	titel: string;
	beschreibung?: string;
	/** Kleinste Verzögerung in Tagen (ab 0.8.1, 0 bis 365), für Ereignisse, bei denen „sofort“ nicht geht. Gilt für die
	 * Eingabe im Produkt. Bei Mails von früher kann `tage` kleiner sein, das auslösende Plugin rechnet dann selbst mit dem
	 * Mindestwert. */
	minTage?: number;
	variablen: readonly MailVariable[];
}

// ------------------------------------------------------------------ Layout

export type LogoPosition = "left" | "center";
export type Background = "light" | "tinted";

export interface TemplateSettings {
	v: 1;
	anrede: Anrede;
	logo: LogoPosition;
	background: Background;
	/** EmDash-eigene Mails (Anmeldelink, Einladung, Registrierung) im Layout verschicken (ab 0.2.2) */
	systemMails: boolean;
	updatedAt: string | null;
	updatedBy: string | null;
}

export const DEFAULT_TEMPLATE_SETTINGS: TemplateSettings = { v: 1, anrede: "du", logo: "left", background: "light", systemMails: true, updatedAt: null, updatedBy: null };

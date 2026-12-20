/**
 * Vorlagen für verbreitete Anbieter: Server und Port vorbelegt, Hinweis zur Anmeldung.
 * Stand der Angaben: Dezember 2026.
 */

export type Port = 465 | 587;
export const PORTS: readonly Port[] = [465, 587];
export const PORT_LABELS: Record<Port, string> = { 465: "465 (SSL/TLS, empfohlen)", 587: "587 (STARTTLS)" };

export interface Preset {
	id: string;
	label: string;
	host: string;
	port: Port;
	/** Was als Benutzer und Passwort einzutragen ist */
	hint: string;
}

export const PRESETS: readonly Preset[] = [
	{
		id: "proton",
		label: "Proton Mail",
		host: "smtp.protonmail.ch",
		port: 587,
		hint:
			"Geht nur mit einem bezahlten Proton-Tarif und einer eigenen Domain. In Proton unter Einstellungen › IMAP/SMTP › SMTP-Tokens " +
			"einen Token für die Absenderadresse erzeugen. Benutzer = diese Adresse, Passwort = der Token (nicht das Proton-Passwort).",
	},
	{
		id: "ionos",
		label: "IONOS",
		host: "smtp.ionos.de",
		port: 465,
		hint: "Benutzer = vollständige E-Mail-Adresse, Passwort = Passwort dieses Postfachs. Absender = dieselbe Adresse.",
	},
	{
		id: "strato",
		label: "Strato",
		host: "smtp.strato.de",
		port: 465,
		hint: "Benutzer = vollständige E-Mail-Adresse, Passwort = Passwort dieses Postfachs. Absender = dieselbe Adresse.",
	},
	{
		id: "gmail",
		label: "Gmail / Google Workspace",
		host: "smtp.gmail.com",
		port: 465,
		hint:
			"Geht nur mit App-Passwort: Bestätigung in zwei Schritten einschalten, dann unter myaccount.google.com › Sicherheit › App-Passwörter " +
			"eines erzeugen. Benutzer = Gmail-Adresse, Passwort = das App-Passwort. Absender = diese Adresse oder ein in Gmail eingerichteter Alias.",
	},
];

/**
 * Microsoft 365: Microsoft schaltet die einfache Anmeldung (Basic Auth) für SMTP AUTH ab Ende Dezember 2026
 * standardmäßig ab und entfernt sie danach ganz (Termin kündigt Microsoft 2027 an). Darum keine Vorlage.
 */
export const MICROSOFT_365_NOTE =
	"Microsoft 365 / Outlook: keine Vorlage. Microsoft schaltet die Anmeldung mit Passwort für SMTP ab Ende Dezember 2026 ab " +
	"und lässt nur noch OAuth zu. Für Postfächer bei Microsoft einen SMTP-Dienst mit eigenem Zugang nutzen (z. B. den des Webhosters).";

export function presetById(id: string): Preset | undefined {
	return PRESETS.find((p) => p.id === id);
}

/** Vorlage, die zu Server und Port passt (für die Anzeige „Vorlage: …“). */
export function presetFor(host: string, port: number): Preset | undefined {
	const h = host.trim().toLowerCase();
	return PRESETS.find((p) => p.host === h && p.port === port);
}

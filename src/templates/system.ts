/**
 * EmDash-eigene Mails (Anmeldelink, Einladung, Registrierung) im Layout der Website (0.2.2).
 *
 * EmDash schickt sie mit source "system" direkt an `email:deliver` (ohne beforeSend/afterSend, weil sie Tokens
 * enthalten). Hier wird die Art am Linkpfad erkannt und die Mail aus einer eigenen Vorlage neu gebaut; der Link
 * bleibt ein gesperrter Pflichtbaustein. Unbekannte Systemmails werden ins Layout eingebettet. Klappt beides nicht,
 * geht die Mail von EmDash unverändert raus. Der Link (Token) wird nie gespeichert oder geloggt.
 *
 * Die Pfade prüft ein Canary-Test gegen den EmDash-Quelltext (src/__tests__/system.test.ts).
 */
import type { Block, MailContent, MailManifest, MailVariable } from "./types";

export const SYSTEM_SOURCE = "system";
export const SYSTEM_PLUGIN = "emdash";
const VERSION = "emdash-1.7";

/** Linkpfade der EmDash-Systemmails (geprüft mit EmDash 1.7.0 und 1.8.0, @emdash-cms/auth) */
export const SYSTEM_LINKS = [
	{ id: "emdash.login-link", path: "/_emdash/api/auth/magic-link/verify" },
	{ id: "emdash.invite", path: "/admin/invite/accept" },
	{ id: "emdash.signup", path: "/admin/signup" },
] as const;

const URL_RE = /https?:\/\/[^\s<>"']+/g;

const linkVar = (beispiel: string): MailVariable[] => [{ name: "link.url", beschreibung: "Link aus der Mail von EmDash (mit Einmal-Token, nur 15 Minuten gültig)", beispiel, secret: true }];

function button(label: string): MailManifest["bausteine"][number] {
	return {
		name: "link",
		titel: "Link",
		beschreibung: "Button mit dem Einmal-Link von EmDash.",
		inhalt: { du: [{ type: "button", label, url: "{link.url}" }] },
	};
}

const hint = (text: string): Block => ({ type: "text", content: [{ text }] });
const small = (text: string): Block => ({ type: "notice", tone: "info", content: [{ text }] });

export const SYSTEM_MANIFESTS: MailManifest[] = [
	{
		id: "emdash.login-link",
		plugin: SYSTEM_PLUGIN,
		version: VERSION,
		titel: "Anmeldelink",
		beschreibung: "Link zum Anmelden ohne Passwort, auch zum Wiederherstellen des Zugangs",
		empfaenger: "nutzer",
		variablen: linkVar("https://www.example.com/_emdash/api/auth/magic-link/verify?token=BEISPIEL"),
		bausteine: [button("Anmelden")],
		standard: {
			du: {
				betreff: "Dein Anmeldelink für {seite.name}",
				vorschau: "Der Link gilt 15 Minuten.",
				bloecke: [hint("Hallo,"), hint("mit diesem Link meldest du dich bei {seite.name} an:"), { type: "required", id: "link" }, small("Der Link gilt 15 Minuten und lässt sich nur einmal nutzen. Hast du ihn nicht angefordert, kannst du diese Mail ignorieren.")],
			},
			sie: {
				betreff: "Ihr Anmeldelink für {seite.name}",
				vorschau: "Der Link gilt 15 Minuten.",
				bloecke: [hint("Guten Tag,"), hint("mit diesem Link melden Sie sich bei {seite.name} an:"), { type: "required", id: "link" }, small("Der Link gilt 15 Minuten und lässt sich nur einmal nutzen. Haben Sie ihn nicht angefordert, können Sie diese Mail ignorieren.")],
			},
		},
	},
	{
		id: "emdash.invite",
		plugin: SYSTEM_PLUGIN,
		version: VERSION,
		titel: "Einladung",
		beschreibung: "Einladung in den Admin der Website",
		empfaenger: "nutzer",
		variablen: linkVar("https://www.example.com/_emdash/admin/invite/accept?token=BEISPIEL"),
		bausteine: [button("Einladung annehmen")],
		standard: {
			du: {
				betreff: "Einladung zu {seite.name}",
				vorschau: "Lege jetzt dein Konto an.",
				bloecke: [hint("Hallo,"), hint("du wurdest eingeladen, bei {seite.name} mitzuarbeiten. Mit diesem Link legst du dein Konto an:"), { type: "required", id: "link" }, small("Der Link gilt nur für kurze Zeit. Erwartest du keine Einladung, kannst du diese Mail ignorieren.")],
			},
			sie: {
				betreff: "Einladung zu {seite.name}",
				vorschau: "Legen Sie jetzt Ihr Konto an.",
				bloecke: [hint("Guten Tag,"), hint("Sie wurden eingeladen, bei {seite.name} mitzuarbeiten. Mit diesem Link legen Sie Ihr Konto an:"), { type: "required", id: "link" }, small("Der Link gilt nur für kurze Zeit. Erwarten Sie keine Einladung, können Sie diese Mail ignorieren.")],
			},
		},
	},
	{
		id: "emdash.signup",
		plugin: SYSTEM_PLUGIN,
		version: VERSION,
		titel: "Registrierung bestätigen",
		beschreibung: "Bestätigung der Adresse bei der Selbst-Registrierung",
		empfaenger: "nutzer",
		variablen: linkVar("https://www.example.com/_emdash/admin/signup?token=BEISPIEL"),
		bausteine: [button("Adresse bestätigen")],
		standard: {
			du: {
				betreff: "Bitte bestätige deine Adresse für {seite.name}",
				vorschau: "Ein Klick, dann ist dein Konto da.",
				bloecke: [hint("Hallo,"), hint("bitte bestätige deine E-Mail-Adresse. Danach legst du dein Konto bei {seite.name} an:"), { type: "required", id: "link" }, small("Der Link gilt 15 Minuten. Hast du dich nicht registriert, kannst du diese Mail ignorieren.")],
			},
			sie: {
				betreff: "Bitte bestätigen Sie Ihre Adresse für {seite.name}",
				vorschau: "Ein Klick, dann ist Ihr Konto da.",
				bloecke: [hint("Guten Tag,"), hint("bitte bestätigen Sie Ihre E-Mail-Adresse. Danach legen Sie Ihr Konto bei {seite.name} an:"), { type: "required", id: "link" }, small("Der Link gilt 15 Minuten. Haben Sie sich nicht registriert, können Sie diese Mail ignorieren.")],
			},
		},
	},
];

/** Art der Systemmail am Linkpfad erkennen. Genau ein passender Link, sonst null. */
export function detectSystemMail(text: string): { id: string; url: string } | null {
	const urls = [...new Set(text.match(URL_RE) ?? [])];
	const hits: { id: string; url: string }[] = [];
	for (const raw of urls) {
		let path: string;
		try {
			path = new URL(raw).pathname;
		} catch {
			continue;
		}
		const kind = SYSTEM_LINKS.find((l) => path.endsWith(l.path));
		if (kind) hits.push({ id: kind.id, url: raw });
	}
	return hits.length === 1 ? hits[0]! : null;
}

/** Manifest zum Einbetten unbekannter Systemmails (nicht registriert, nicht bearbeitbar) */
export const EMBED_ID = "emdash.system";

/**
 * Text einer unbekannten Systemmail als Bausteine. Werte stehen in `vars.mail.*`, damit geschweifte Klammern im
 * Text nicht als Platzhalter gelten. Absätze werden Text, ein Absatz nur aus einem Link wird Button.
 */
export function embedSystemMail(subject: string, text: string): { manifest: MailManifest; content: MailContent; vars: Record<string, unknown> } {
	const paragraphs = text
		.replace(/\r\n/g, "\n")
		.split(/\n\s*\n/)
		.map((p) => p.trim())
		.filter(Boolean)
		.slice(0, 30);
	const mail: Record<string, string> = { betreff: subject };
	const variablen: MailVariable[] = [{ name: "mail.betreff", beschreibung: "Betreff", beispiel: subject }];
	const bloecke: Block[] = [];
	paragraphs.forEach((p, i) => {
		const key = `p${i}`;
		mail[key] = p;
		const link = /^https?:\/\/\S+$/.test(p);
		// Ein Absatz nur aus einem Link trägt meist ein Token: nur als ganze Button-Adresse
		variablen.push({ name: `mail.${key}`, beschreibung: `Absatz ${i + 1}`, beispiel: p, ...(link ? { secret: true } : {}) });
		if (link) bloecke.push({ type: "button", label: "Link öffnen", url: `{mail.${key}}` });
		else bloecke.push({ type: "text", content: [{ text: `{mail.${key}}` }] });
	});
	const content: MailContent = { betreff: "{mail.betreff}", vorschau: "", bloecke };
	const manifest: MailManifest = { id: EMBED_ID, plugin: SYSTEM_PLUGIN, version: VERSION, titel: "Systemmail", beschreibung: "Eingebettete Mail von EmDash", empfaenger: "nutzer", variablen, bausteine: [], standard: { du: content } };
	return { manifest, content, vars: { mail } };
}

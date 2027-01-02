/**
 * Statusregeln des Dashboards (rein, testbar). Rot = blockiert den Betrieb, Gelb = sollte erledigt werden.
 * Jeder Punkt nennt, wo er behoben wird.
 */
import type { MailsList } from "../../mails";
import type { DashboardState } from "../../plugin";

export interface StatusRule {
	tone: "ok" | "warn" | "error";
	title: string;
	text?: string;
	/** Bereich, in dem es behoben wird; "settings-email" = EmDash-Einstellungen */
	target?: "versand" | "geplant" | "einstellungen" | "settings-email";
}

const RECENT_MS = 7 * 24 * 60 * 60 * 1000;

export function dashboardStatus(dash: Pick<DashboardState, "isAdmin" | "setup" | "queue" | "stats" | "werbung" | "lastTest">, opts: { provider?: string | null; pluginId: string; now?: Date }): StatusRule[] {
	const out: StatusRule[] = [];
	const { setup } = dash;
	const admin = dash.isAdmin;
	if (!setup.ready) {
		if (setup.problem === "no_encryption_key") out.push({ tone: "error", title: "Es geht keine Mail raus", text: "EMDASH_ENCRYPTION_KEY fehlt; das gespeicherte Passwort lässt sich ohne ihn nicht lesen. Secret wieder setzen (siehe EINBAU.md).", target: "versand" });
		else if (setup.problem === "password_unreadable") out.push({ tone: "error", title: "Es geht keine Mail raus", text: "Das gespeicherte Passwort lässt sich nicht mehr lesen. Bitte unter Versand neu eintragen.", target: "versand" });
		else out.push({ tone: "error", title: "Versand nicht eingerichtet", text: admin ? "Zugangsdaten unter Versand eintragen oder die Secrets SMTP_* setzen." : "Ein Admin muss den Versand einrichten.", target: admin ? "versand" : undefined });
	}
	if (admin && opts.provider !== undefined && opts.provider !== opts.pluginId) {
		out.push({ tone: "warn", title: "In EmDash ist ein anderer Versand gewählt", text: `Unter Einstellungen › E-Mail ist ${opts.provider ? `„${opts.provider}“` : "kein Anbieter"} gewählt. Bitte „${opts.pluginId}“ wählen, sonst gehen Mails von EmDash nicht über diese Zugangsdaten.`, target: "settings-email" });
	}
	// Schlüsselliste EMDASH_ENCRYPTION_KEY (ab 0.5.7), nur Admins
	const key = admin ? setup.key : null;
	if (key?.state === "invalid") out.push({ tone: "error", title: "EMDASH_ENCRYPTION_KEY ist ungültig", text: `${key.message ?? ""} Gespeicherte Passwörter und Abmeldelinks funktionieren erst wieder, wenn die Liste stimmt.`.trim(), target: "versand" });
	else if (key?.state === "short") out.push({ tone: "warn", title: "Schlüssel zu kurz, bitte rotieren", text: key.message ?? undefined, target: "versand" });
	else if (key?.state === "ok" && key.freeFormat) out.push({ tone: "warn", title: "Schlüssel nicht im EmDash-Format", text: key.message ?? undefined });
	if (admin && setup.passwordOldKey) out.push({ tone: "warn", title: "SMTP-Passwort mit altem Schlüssel verschlüsselt", text: "Unter Versand das Passwort neu eintragen. Danach kann der alte Schlüssel aus EMDASH_ENCRYPTION_KEY entfernt werden (Abmeldelinks in alten Werbemails beachten).", target: "versand" });
	if (dash.werbung?.ohneUrl) {
		out.push({ tone: "error", title: "Werbe-Mails werden nicht verschickt", text: `${dash.werbung.freigegeben === 1 ? "Eine Produktmail ist" : `${dash.werbung.freigegeben} Produktmails sind`} als Werbung freigegeben, aber die Website hat keine Adresse (EmDash › Einstellungen › Website-URL). Ohne sie gibt es keinen Abmeldelink.` });
	}
	if (dash.queue.fehlgeschlagen) out.push({ tone: "warn", title: `${dash.queue.fehlgeschlagen} geplante ${dash.queue.fehlgeschlagen === 1 ? "Mail ist" : "Mails sind"} fehlgeschlagen`, text: "Unter Geplant steht der Grund; bei Fehlern in der Einrichtung lässt sich die Mail erneut versuchen.", target: "geplant" });
	if (dash.queue.pruefen) out.push({ tone: "warn", title: `${dash.queue.pruefen} ${dash.queue.pruefen === 1 ? "Mail" : "Mails"} prüfen`, text: "Der Versand wurde nicht bestätigt. Bitte prüfen, ob die Mail ankam.", target: "geplant" });
	const now = (opts.now ?? new Date()).getTime();
	const err = dash.stats?.lastError;
	if (err && now - new Date(err.at).getTime() < RECENT_MS) out.push({ tone: "warn", title: `Letzter Fehler: ${err.titel}`, text: err.message ?? `Fehlerart: ${err.kind}`, target: admin ? "versand" : undefined });
	if (admin && dash.lastTest && !dash.lastTest.ok) out.push({ tone: "warn", title: "Letzte Testmail ist fehlgeschlagen", text: dash.lastTest.message, target: "versand" });
	if (!out.some((s) => s.tone === "error") && setup.ready) {
		out.unshift({ tone: "ok", title: "Versand läuft", text: admin ? `${setup.source === "secrets" ? "Über die Secrets SMTP_*" : "Über die Zugangsdaten im Admin"}${dash.lastTest?.ok ? ` · letzte Testmail erfolgreich` : ""}` : undefined });
	}
	return out;
}

/** Vorschläge der KI, die auf einen Menschen warten, mit Mail, Anrede und Grund (ab 0.8.4) */
export function proposalRules(vorschlaege: DashboardState["vorschlaege"]): { title: string; text: string; mail: { id: string; anrede: "du" | "sie" } }[] {
	return vorschlaege.map((v) => ({ title: "KI-Vorschlag wartet", text: `${v.titel} (${v.anrede === "sie" ? "Sie" : "Du"}) · ${v.grund || "geänderter Inhalt"}`, mail: { id: v.id, anrede: v.anrede } }));
}

/** Eigene Fassung, die die Prüfung nicht (mehr) besteht: beim Versand geht der Standardtext raus (ab 0.5.6) */
export interface TemplateProblem {
	id: string;
	titel: string;
	anrede: "du" | "sie";
	/** Fassung im Titel nennen, wenn die Mail beide Anreden hat */
	form: string | null;
}

export function templateProblems(list: Pick<MailsList, "mails"> | null): TemplateProblem[] {
	const out: TemplateProblem[] = [];
	for (const m of list?.mails ?? []) {
		const both = Boolean(m.status.sie);
		if (m.status.du.problem) out.push({ id: m.id, titel: m.titel, anrede: "du", form: both ? "Du-Fassung" : null });
		if (m.status.sie?.problem) out.push({ id: m.id, titel: m.titel, anrede: "sie", form: "Sie-Fassung" });
	}
	return out;
}

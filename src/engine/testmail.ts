/** Testmail aus dem Admin: Text und Begrenzung. */
import type { Source } from "./config";
import type { MailMessage } from "./transport";

/** Höchstens so viele Testmails je Stunde und Seite (Schutz, falls ein Admin-Konto missbraucht wird). */
export const TEST_LIMIT_PER_HOUR = 10;
export const TEST_RATE_KEY = "testmail:recent";

export function testMail(input: { to: string; siteName: string; source: Source; host: string; at: Date }): MailMessage {
	const when = input.at.toLocaleString("de-DE", { timeZone: "Europe/Berlin", dateStyle: "medium", timeStyle: "short" });
	const quelle = input.source === "admin" ? "Eingabe im Admin" : "Secrets (SMTP_*)";
	const text = [
		"Hallo,",
		"",
		`das ist eine Testmail von ${input.siteName}. Wenn du sie liest, funktioniert der Mailversand.`,
		"",
		`Gesendet: ${when}`,
		`Server: ${input.host}`,
		`Zugangsdaten: ${quelle}`,
		"",
		"Du musst nichts weiter tun.",
	].join("\n");
	return { to: input.to, subject: `Testmail von ${input.siteName}`, text };
}

/**
 * Begrenzung: Zeitpunkte der letzten Stunde. Gibt die neue Liste zurück oder null, wenn das Limit erreicht ist.
 */
export function takeSlot(previous: unknown, now: Date, limit = TEST_LIMIT_PER_HOUR): number[] | null {
	const hourAgo = now.getTime() - 3600_000;
	const recent = (Array.isArray(previous) ? previous : []).filter((t): t is number => typeof t === "number" && t > hourAgo);
	if (recent.length >= limit) return null;
	return [...recent, now.getTime()];
}

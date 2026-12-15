# SMTP-Versand in ein EmDash-Projekt einbauen

Gilt für EmDash ab 1.7 auf Cloudflare (auch `emdash-starter`). Das Paket ersetzt die lokale Kopie
`src/plugins/smtp-mailer`. Die Plugin-ID bleibt `smtp-mailer`, die Auswahl unter Einstellungen → E-Mail bleibt
erhalten.

## 1. Paket installieren

```bash
npm install github:Seitzdominik/emdash-smtp#v0.1.0
```

`package.json` und `package-lock.json` committen. `worker-mailer` und `emdash-secrets` kommen als Abhängigkeiten
des Pakets mit; braucht das Projekt `worker-mailer` sonst nicht mehr, kann der Eintrag in der eigenen
`package.json` weg (emdash-commerce bringt es bei Bedarf selbst mit).

## 2. Plugin registrieren

`astro.config.mjs`:

```js
import { smtpMailer } from "emdash-smtp";

emdash({
	plugins: [/* … */, smtpMailer()],
}),
```

Umstieg von der lokalen Kopie: den Import `./src/plugins/smtp-mailer/descriptor.ts` durch den obigen ersetzen und
den Ordner `src/plugins/smtp-mailer` löschen. Sonst ändert sich nichts: Secrets und Auswahl bleiben.

## 3. Anbieter wählen

Admin → Einstellungen → E-Mail → Anbieter **smtp-mailer**. EmDash zeigt dort auch einen eingebauten Eintrag
„SMTP“ mit eigenem Formular und eigenen Umgebungsvariablen (`EMAIL_SMTP_*`). Den **nicht** einrichten: Er kann
keine Anhänge und ist für andere Plugins nicht nutzbar. Die Seite „SMTP-Versand“ warnt, wenn ein anderer
Anbieter gewählt ist.

## 4. Zugangsdaten

Zwei Wege, die Seite „SMTP-Versand“ zeigt, welcher gerade gilt:

**a) Im Admin** (Seite „SMTP-Versand“, nur Administrator:innen): Server, Port (465 oder 587), Benutzer,
Passwort, Absender, Anzeigename, Antwort-Adresse. Vorlagen für Proton, IONOS, Strato und Gmail füllen Server und
Port und sagen, welches Passwort gemeint ist (Proton: SMTP-Token, nur mit bezahltem Tarif und eigener Domain;
Gmail: App-Passwort). Microsoft 365 hat keine Vorlage, weil Microsoft die Anmeldung mit Passwort für SMTP
abschaltet.

Das Passwort wird mit `emdash-secrets` verschlüsselt gespeichert und nie wieder angezeigt (nur „gesetzt“,
„nicht gesetzt“ oder „nicht lesbar“). Dafür muss das Secret **`EMDASH_ENCRYPTION_KEY`** gesetzt sein:

```bash
npx emdash secrets generate        # Wert erzeugen, im Passwortmanager sichern
npx wrangler secret put EMDASH_ENCRYPTION_KEY
```

Nie wechseln. Ein neuer Schlüssel macht das gespeicherte Passwort unlesbar: Dann geht keine Mail raus, bis das
Passwort neu eingetragen ist (kein stilles Ausweichen auf die Secrets).

**b) Als Secrets** (wie bisher), gelten nur, wenn im Admin nichts eingetragen ist:

| Secret | Inhalt |
|---|---|
| `SMTP_HOST` | z. B. `smtp.ionos.de` |
| `SMTP_PORT` | `465` (SSL/TLS) oder `587` (STARTTLS); Port 25 ist auf Workers gesperrt |
| `SMTP_USER` | Benutzer, meist die E-Mail-Adresse |
| `SMTP_PASS` | Passwort, App-Passwort oder Token |
| `SMTP_FROM` | Absenderadresse (ohne Angabe `SMTP_USER`) |
| `SMTP_FROM_NAME` | optional, Anzeigename |

```bash
npx wrangler secret put SMTP_PASS
```

Lokal stehen die Werte in `.dev.vars` (nicht committen).

Admin und Secrets werden nie gemischt: Ist im Admin etwas gespeichert, gilt nur das.

## 5. Prüfen

Seite „SMTP-Versand“ → **Testmail senden** an eine beliebige Adresse. Die Antwort sagt, wie lange Verbindung und
Versand gedauert haben, oder was nicht stimmt:

- **Anmeldung fehlgeschlagen**: Benutzer oder Passwort falsch, oft fehlt ein App-Passwort bzw. SMTP-Token.
- **Keine Verbindung**: Server oder Port falsch, Server nicht erreichbar.
- **Absender nicht erlaubt**: Absenderadresse gehört nicht zum Postfach (Alias im Postfach freigeben).
- **Empfänger abgelehnt**, **Mail abgelehnt**: Antwort des Servers wird mit angezeigt (ohne Adressen).

Danach einmal ein Formular abschicken und einen Anmeldelink anfordern.

Höchstens 10 Testmails pro Stunde. Jede Änderung der Zugangsdaten und jede Testmail steht im Protokoll auf
derselben Seite (wer, wann, welche Felder; nie das Passwort, nie der Empfänger).

## 6. Versand aus anderen Plugins (mit Anhängen)

```ts
import { sendMail, withSmtpSession, smtpStatus, SmtpError } from "emdash-smtp/server";

await sendMail({
	to: "kundin@example.com",
	replyTo: "info@example.com",          // optional, sonst die aus den Einstellungen
	subject: "Deine Rechnung",
	text: "…",
	html: "…",
	attachments: [{ filename: "Rechnung.pdf", content: pdfBytes, mimeType: "application/pdf" }],
}, { log: ctx.log });

// Mehrere Mails über eine Verbindung (spart Verbindungsaufbau und Anmeldung, je Mail etwa 0,5 s)
await withSmtpSession(async (smtp) => {
	await smtp.send(bestaetigung);
	await smtp.send(beleg);
}, { log: ctx.log });

const status = await smtpStatus(); // { ready, source: "admin" | "secrets" | null, problem }
```

- Gleiche Zugangsdaten wie der Anbieter unter Einstellungen → E-Mail, auch wenn dort ein anderer gewählt ist.
- `content`: `Uint8Array`, `ArrayBuffer` oder Base64-String. Zusammen höchstens 25 MB.
- Fehler sind `SmtpError` mit `kind` (`auth`, `connection`, `sender`, `recipient`, `message`, `config`,
  `unknown`), deutscher `message` und `detail` (Server-Antwort ohne Adressen).
- Ins Log kommen `connectMs`, `sendMs`, `reused`, Zahl der Empfänger und Anhänge; nie Adressen oder Inhalte.
  Live prüfbar mit `npx wrangler tail`.
- Läuft auch ohne Anfrage (Cron): Die Zugangsdaten kommen über `getPluginSetting()` aus der Datenbank des Workers.

## Datenschutz

In die Datenschutzerklärung gehört der Mail-Anbieter (SMTP-Server) als Empfänger der Daten, die per Mail
verschickt werden (Formulare, Anmeldelinks, Bestellungen). AVV mit dem Anbieter abschließen.

## Sicherheit

- Routen nur für Administrator:innen, keine öffentlichen Routen, keine MCP-Tools.
- Das Passwort steht in keiner Antwort, auch nicht verschlüsselt. EmDash gibt die Plugin-Einstellung weder über
  die Einstellungs-API noch über MCP, Sicherungen oder den Site-Export aus. Ein Test im Paket prüft das an der
  installierten EmDash-Version.
- Das Passwort ist an Server und Benutzer gebunden: Wer nur den Server in der Datenbank ändert, bekommt kein
  lesbares Passwort, das an einen fremden Server ginge.

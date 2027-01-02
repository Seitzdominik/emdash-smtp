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
keine Anhänge und ist für andere Plugins nicht nutzbar. Der Bereich **E-Mails › Versand** warnt, wenn ein anderer
Anbieter gewählt ist.

## 4. Zugangsdaten

Zwei Wege, **E-Mails › Versand** zeigt, welcher gerade gilt:

**a) Im Admin** (E-Mails › Versand, nur Administrator:innen): Server, Port (465 empfohlen oder 587), Benutzer,
Passwort, Absender, Anzeigename, Antwort-Adresse. Vorlagen für Proton, IONOS, Strato und Gmail füllen Server und
Port und sagen, welches Passwort gemeint ist (Proton: SMTP-Token, nur mit bezahltem Tarif und eigener Domain;
Gmail: App-Passwort). Microsoft 365 hat keine Vorlage, weil Microsoft die Anmeldung mit Passwort für SMTP
abschaltet.

**Port:** 465 (SSL/TLS von Anfang an) ist der empfohlene Standard. Auf 587 verlangt das Plugin seit 0.5.6
STARTTLS: Bietet der Server es nicht an, bricht der Versand ab, bevor Benutzer oder Passwort gesendet werden.

Das Passwort wird mit `emdash-secrets` verschlüsselt gespeichert und nie wieder angezeigt (nur „gesetzt“,
„nicht gesetzt“ oder „nicht lesbar“). Dafür muss das Secret **`EMDASH_ENCRYPTION_KEY`** gesetzt sein:

```bash
npx emdash secrets generate        # Wert erzeugen (emdash_enc_v1_…), im Passwortmanager sichern
npx wrangler secret put EMDASH_ENCRYPTION_KEY
```

Nie einfach ersetzen: Ein anderer Schlüssel macht das gespeicherte Passwort unlesbar. Dann geht keine Mail raus, bis
das Passwort neu eingetragen ist (kein stilles Ausweichen auf die Secrets), und Abmeldelinks in schon verschickten
Werbemails werden ungültig.

**Schlüsselwechsel (ab 0.5.7)** wie in EmDash, als Komma-Liste:

> **Nicht rotieren, bevor alle eingebauten Plugins (Commerce, Forms) emdash-secrets ≥ 0.2.0 nutzen. Sonst werden
> deren Schlüssel unlesbar.** Ältere Fassungen lesen die Liste als einen einzigen Schlüssel. Prüfen: In jedem
> Plugin zeigt `package.json` bzw. `package-lock.json` emdash-secrets 0.2.0 oder neuer.

1. Neuen Schlüssel erzeugen und **vorne** eintragen, den alten dahinter lassen:
   `EMDASH_ENCRYPTION_KEY=emdash_enc_v1_NEU…,emdash_enc_v1_ALT…`. Neue Werte und Abmeldelinks nutzen den ersten,
   alle Schlüssel der Liste lesen bzw. prüfen.
2. Unter **E-Mails › Versand** das SMTP-Passwort neu eintragen. Das Dashboard zeigt „SMTP-Passwort mit altem
   Schlüssel verschlüsselt“, solange das fehlt; beim Lesen wird nie automatisch neu verschlüsselt. Andere Plugins
   mit emdash-secrets ≥ 0.2.0 (z. B. Commerce, Mollie-Schlüssel) ebenso neu speichern.
3. Den alten Schlüssel erst entfernen, wenn alle Geheimnisse neu gespeichert sind **und** Abmeldelinks in alten
   Werbemails nicht mehr gebraucht werden (§ 7 UWG, Art. 21 DSGVO: Abmeldungen müssen funktionieren). Im Zweifel
   den alten Schlüssel dauerhaft hinten in der Liste lassen.

Eine Liste mit einem ungültigen Eintrag (unter 16 Zeichen) scheitert laut: Das Dashboard zeigt einen roten Punkt,
es wird nichts mit einem falschen Schlüssel verschlüsselt. Ein einzelner Schlüssel ohne Komma gilt wie bisher.
Schlüssel nicht im Format `emdash_enc_v1_…` funktionieren, das Dashboard empfiehlt dann das Rotieren.

**b) Als Secrets** (wie bisher), gelten nur, wenn im Admin nichts eingetragen ist:

| Secret | Inhalt |
|---|---|
| `SMTP_HOST` | z. B. `smtp.ionos.de` |
| `SMTP_PORT` | `465` (SSL/TLS, empfohlen) oder `587` (STARTTLS, Pflicht); Port 25 ist auf Workers gesperrt |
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

E-Mails › Versand → **Testmail senden** (Kopfzeile) an eine beliebige Adresse. Die Antwort sagt, wie lange Verbindung und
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
  `unknown`), deutscher `message` und `detail` (Server-Antwort ohne Adressen, nur Admins zeigen).
- Wer selbst wiederholt (ab 0.6.5): nur bei `error.handover === "before"`. Dann hat der Mailserver die Mail
  sicher nicht angenommen, ab 0.6.6 auch bei einer vorübergehenden Absage (4xx) nach dem Inhalt. Bei `"refused"` hat er
  sie endgültig abgelehnt (5xx), bei `"unclear"` kann sie angekommen sein, eine Wiederholung schickt sie doppelt.
- Ins Log kommen `connectMs`, `sendMs`, `reused`, Zahl der Empfänger und Anhänge; nie Adressen oder Inhalte.
  Live prüfbar mit `npx wrangler tail`.
- Läuft auch ohne Anfrage (Cron): Die Zugangsdaten kommen über `getPluginSetting()` aus der Datenbank des Workers.

## 7. Mails aus Vorlagen (ab 0.2)

Plugins beschreiben ihre Mails als **Manifest** (reine Daten) und geben sie in `astro.config.mjs` mit:

```js
import { smtpMailer } from "emdash-smtp";
import { commerceEmails } from "emdash-commerce/emails";

plugins: [smtpMailer({ templates: [...commerceEmails] }), designSystem(), firmendaten(), commerce()],
```

Versand aus dem Plugin:

```ts
import { sendTemplate } from "emdash-smtp/server";

const sent = await sendTemplate("commerce.order-confirmation", {
	to: kunde.email,
	vars: { kunde: { vorname: "Kim" }, bestellung: { nummer: "2026-00042", positionen: [...] } },
	attachments: [rechnungPdf],
	fallback: { subject, text, html }, // optional: geht raus, wenn Vorlage und Daten nicht passen
}, { log: ctx.log, manifest: commerceEmails[0] /* optional, falls nicht registriert */ });

// Im eigenen Mail-Log speichern, mit welcher Fassung die Mail ging:
sent.templateId, sent.templateVersion, sent.manifestVersion, sent.layoutVersion, sent.anrede, sent.usedFallback
```

Manifest (Auszug, Typen in `emdash-smtp/server`: `MailManifest`, `Block`):

```ts
{
	id: "commerce.order-confirmation",   // <plugin>.<name>, fest
	plugin: "emdash-commerce", version: "commerce-0.6.1",
	titel: "Bestellbestätigung", beschreibung: "Nach der Zahlung", empfaenger: "kunde",
	variablen: [{ name: "kunde.vorname", beschreibung: "Vorname", beispiel: "Kim", optional: true }, …],
	bausteine: [{ name: "bestellung.positionen", titel: "Bestellübersicht", beschreibung: "…",
		inhalt: { du: [{ type: "items", from: "bestellung.positionen", label: "{.titel}", amount: "{.betrag}" }] } }],
	standard: {
		du:  { betreff: "Deine Bestellung {bestellung.nummer}", vorschau: "…", bloecke: [
			{ type: "text", when: "kunde.vorname", content: [{ text: "Hallo {kunde.vorname}," }] },
			{ type: "required", id: "bestellung.positionen" }, … ] },
		sie: { … },                         // Pflicht bei Mails an Kund:innen
	},
}
```

`empfaenger` wird im Admin lesbar gezeigt: `kunde`, `admin`, `shop`, `nutzer`, `buchhaltung`, `betreiber` haben feste
Texte, andere Schlüssel werden aus dem Wort gebildet („projekt_team“ → „an Projekt Team“). Ein `items`-Baustein ohne
`amount` erscheint in der Textfassung als „Label: Wert“ (z. B. Frage und Antwort), mit `amount` als
„Label (Detail): Betrag“.

- Platzhalter `{gruppe.feld}`; `{undt.*}` aus den Firmendaten, `{seite.name}` und `{seite.url}` immer da.
  Werte bleiben neutral (keine Du/Sie-Sätze in Variablen); die Anrede steckt in den Texten.
- `when: "anmeldung"` zeigt einen Baustein nur, wenn der Wert gesetzt ist, `"!anmeldung"` nur, wenn nicht.
- **Adressen** (ab 0.5.6, damit kein Einmal-Link an einen fremden Server geht):
  - Bild- und Medienadressen (`image.src`, `video.thumbnail`) ohne Platzhalter, nur feste `https://`-Adressen.
  - Link-Adressen (`button.url`, `video.url`, `image.link`, Span-`link`) sind entweder genau ein Platzhalter
    (`{anmeldung.url}`), ohne Platzhalter (`https://…`, `mailto:…`) oder beginnen mit der eigenen Website
    (`{seite.url}/konto/{bestellung.nummer}`). `https://shop.example/{x}` wird abgelehnt.
  - **`secret: true`** an einer Variable kennzeichnet Werte mit Token oder Einmal-Link (Anmelde-, Einladungs-,
    Vertrags-, Zahl-, Download-Links). Sie stehen nur als ganze Adresse eines Buttons oder Links (genau
    `{name}`), nie im Text, Betreff oder hinter einer anderen Adresse. Bitte alle solchen Variablen kennzeichnen.
    Manifeste ohne das Feld bleiben gültig; ältere emdash-smtp-Versionen ignorieren es.
    `{ name: "anmeldung.url", beschreibung: "Einmaliger Anmeldelink", beispiel: "https://…", optional: true, secret: true }`
  - Die Regeln gelten für Standardtexte, eigene Fassungen, Produktzusätze und MCP gleich.
- Text als Spans: `{ text, bold?, italic?, link? }` (kursiv ab 0.4.0; ältere emdash-smtp-Versionen ignorieren
  `italic` und zeigen den Text normal, ebenso das Feld `art`).
- **`art`** (optional, ab 0.4.0) bestimmt das Icon in der Liste:

  | Wert | Bedeutung |
  | --- | --- |
  | `bestaetigung` | Bestätigung (Bestellung, Zahlung, Kündigung …) |
  | `rechnung` | Rechnung & Beleg |
  | `erinnerung` | Erinnerung (Zahlung offen, Vorankündigung, inaktiv) |
  | `zugang` | Zugang (freigeschaltet, beendet) |
  | `werbung` | Werbung |
  | `konto` | Konto & Anmeldung |
  | `hinweis` | Hinweis |

  Ohne Feld: feste Zuordnung für die bekannten Mails von Commerce und EmDash (`src/templates/arten.ts`),
  dann ein Muster in der ID (z. B. `invoice` → Rechnung), sonst ein neutrales Icon. Ein unbekannter Wert gilt
  als nicht gesetzt; die Mail wird deshalb nicht abgelehnt. Neue Mails sollten `art` setzen.
- **`gruppe`** (optional, ab 0.4.0, kurzer Text bis 40 Zeichen, z. B. `"Abos & Raten"`): Unterkategorie innerhalb
  der Herkunft in der Liste. Ohne Feld gilt `src/templates/mail-groups.ts` (Commerce), sonst „Weitere“. Bekannte
  Unterkategorien stehen in fester Reihenfolge, eigene danach. Ein ungültiger Wert wird ignoriert.
- Die Prüfung läuft beim Laden des Manifests und bei jedem Versand. Ein falsches Manifest steht mit Grund in der
  Liste unter **E-Mails › Vorlagen** und unter **E-Mails › Einstellungen**.
- Anrede, Logo-Position und Hintergrund stellen Admins unter **E-Mails › Einstellungen** ein. Vorschau und Testmail nutzen
  die Beispielwerte aus dem Manifest.
- **Logo im Dunkelmodus**: Outlook 2021 (Windows), Outlook.com und die Gmail-App zeigen auch im Dunkelmodus das helle Logo.
  Dunkle Schrift ist dort auf dunklem Grund kaum lesbar. Sicher ist ein Logo, das auf hellem und dunklem Grund
  funktioniert, z. B. mit eigener Hintergrundfläche.
- **Buttons im Dunkelmodus**: Die Gmail-App auf Android hellt dunkle Schrift auf, lässt helle Flächen wie Gelb aber
  stehen. Mit einer hellen Markenfarbe ist die Buttonschrift dort schlecht lesbar, verhindern lässt sich das nicht
  zuverlässig. Dunklere Markenfarben mit weißer Schrift (z. B. Blau) sind nicht betroffen.
- Andere Plugins lesen die gewählte Anrede mit `await mailAnrede()` aus `emdash-smtp/server` (ab 0.5.1), z. B. um
  eigene Texte gleich anzureden. Ergebnis `"du"` oder `"sie"`, ohne Einstellung `"du"`.

### Admin-Bereich „E-Mails“ (ab 0.4.0)

Ein Eintrag „E-Mails“ in der Seitenleiste mit Bereichen: **Dashboard · Vorlagen · Geplant · Versand**, unter der
Linie **Protokoll · Einstellungen**. Redakteur:innen sehen nur die ersten drei; die Routen der anderen prüfen die Rolle
auch auf dem Server. Direkt verlinken: `/_emdash/admin/plugins/smtp-mailer/#bereich=versand` (Werte `dashboard`,
`mails`, `geplant`, `versand`, `protokoll`, `einstellungen`) oder auf eine Mail mit `#mail=<id>&anrede=du`.
Der Bereich `mails` heißt seit 0.5.5 „Vorlagen“ (vorher „E-Mails“); der Wert im Hash bleibt, bestehende Links gelten weiter.
Die bisherigen Seiten `/mails` und `/geplant` leiten ohne Neuladen auf die Startseite mit dem passenden Bereich um.

Das Dashboard zählt den Versand je Tag und Mail-ID (nur Anzahl versendet/fehlgeschlagen, keine Empfänger oder
Betreffs, 400 Tage). Gezählt wird erst ab 0.4.0.

### Texte anpassen (ab 0.2.1)

Der Bereich **E-Mails › Vorlagen** im Admin (Rolle Redakteur:in oder Admin) listet alle registrierten Mails. Eine angepasste
Fassung liegt als Plugin-Einstellung `mail:<id>` (Du und Sie getrennt); `sendTemplate()` nimmt sie automatisch.
Das aufrufende Plugin muss nichts ändern. `templateVersion` ist dann die Versionsnummer der Fassung (`"7"`),
sonst `"standard"`.

Ändert ein Plugin sein Manifest (neue `version`), bleiben angepasste Fassungen gültig, solange sie zur neuen
Vorlage passen. Kommt ein Pflichtbaustein dazu, geht bis zur Anpassung der Standardtext raus; die Seite zeigt
die Mail als „Fehler“ mit Grund. Pflichtbausteine also nur mit neuem Manifest-Stand einführen und die
Redaktion darauf hinweisen.

### EmDash-Mails (ab 0.2.2)

Anmeldelink, Einladung und Registrierung von EmDash laufen ebenfalls durch `email:deliver` und kommen
automatisch ins Layout (IDs `emdash.login-link`, `emdash.invite`, `emdash.signup`, auf der Seite „E-Mails“
anpassbar). Abschalten unter E-Mails › Einstellungen („EmDash-Mails: Unverändert“). Eigene Fassungen dieser
Mails speichern, zurücksetzen und wiederherstellen dürfen seit 0.5.6 nur Admins (Rolle 50), im Admin wie über MCP;
Redakteur:innen bekommen 403 und sehen die Mails nur.

### Produktfeld „E-Mails“ (ab 0.2.2)

Für Texte je Produkt in der Bestellbestätigung bekommt die Produkt-Sammlung ein Feld vom Typ **json** mit Widget
`smtp-mailer:emails` und der Option `template` (ID der Bestellbestätigung):

```ts
{ slug: "emails", label: "E-Mails", type: "json", widget: "smtp-mailer:emails",
  options: { template: "commerce.order-confirmation" } }
```

Beim Speichern prüfen (Hook `content:beforeSave` des Shops) und beim Versand die Produkte mitgeben:

```ts
import { sendTemplate, validateProductEmails } from "emdash-smtp/server";

const issues = validateProductEmails(data.emails); // [] = gültig, leer ist gültig
await sendTemplate("commerce.order-confirmation", {
  to, vars, attachments,
  products: cart.map((p) => ({ emails: p.emails, produkt: { titel: p.title, url: p.url } })),
});
```

Zusätze erscheinen in Warenkorb-Reihenfolge unter dem Text. Enthält die Bestellung genau ein Produkt mit
eingeschalteter eigener Bestellbestätigung, ersetzt diese den Text (`templateVersion: "produkt"`).

### KI-Zugriff (MCP, ab 0.2.3)

Die Werkzeuge `smtp-mailer__*` sind da, sobald ein Admin sie beim Plugin einschaltet (**Plugins → SMTP-Versand
aufklappen → Agent access**). Sie brauchen ein Konto ab Rolle Redakteur:in (40) und prüfen wie der Admin. Testmails
gehen nur an die Adresse des Kontos, dessen Token genutzt wird. Ablauf für Agenten: `emails_get` → Inhalt ändern →
`emails_preview` mit `content` → `emails_update` mit `revision`.

**Mails durch die KI gestalten (ab 0.6.0):** `emails_get` liefert unter `aufbau` je Baustein (Text, Liste, Bild, Button,
Hinweis, Schritte, Video, Trennlinie) die Felder, Pflichtangaben und ein gültiges Beispiel. Aussehen, Schrift, Farben und
Fußzeile kommen aus der Vorlage und lassen sich über die KI nicht ändern. `emails_update` gilt sofort für die nächste Mail,
außer es kommt Fremdes dazu (siehe „Vorschlag der KI“); frühere Fassungen holt `emails_restore` zurück.

**Bilder aus der Medienbibliothek (ab 0.6.0):** Der Pfad, den EmDash liefert (`/_emdash/api/media/file/…`), darf direkt als
Bildadresse stehen, auch beim Vorschaubild eines Videos. Beim Speichern kommt die Adresse der Website davor, im Produktfeld
erst beim Versand. Dafür braucht die Website eine Adresse mit `https://`; auf `localhost` kommt ein Fehler. Gespeicherte
Bildadressen ziehen bei einem Wechsel der Domain nicht mit: Mails mit Bildern erst nach dem Umzug auf die endgültige Adresse
gestalten oder die Bilder danach neu einsetzen. Am besten JPG, PNG oder GIF verwenden.

**Nach einem Update mit geänderten Werkzeugen ist der Zugriff aus**, bis ein Admin ihn dort neu bestätigt. Das gilt auch
für die Updates auf 0.6.0 und 0.7.0.

**Token für die KI:** nur mit dem Bereich `mcp:tools:smtp-mailer`, **nie mit `admin`**. Soll die KI auch Bilder auswählen,
zusätzlich `media:read`, zum Hochladen `media:write`. Ein Token mit `admin` darf bei
EmDash fast alles, auch in anderen Plugins. Damit lassen sich zum Beispiel Einladungen und Anmeldungen anlegen.

**Vorschlag der KI (ab 0.7.0):** Kommt durch eine KI etwas davon neu in eine Mail, wird die ganze Fassung nur ein Vorschlag. Bis
ein Mensch ihn im Admin übernimmt, geht die bisherige Mail raus:

- Links auf fremde Adressen, auch als bloßer Text wie `beispiel.de`
- Bilder von fremden Adressen
- E-Mail-Adressen und Telefonnummern
- IBAN sowie Kontonummer mit Bankleitzahl

Verglichen wird mit der Fassung, die gerade gilt, je Mail und Anrede. Es zählt die ganze Adresse: Ein anderer Pfad auf einer
schon verlinkten fremden Website wartet auch. **Sofort gelten** die eigene Website (mit und ohne `www.`, `{seite.url}`), die eigene
Medienbibliothek, die Kontaktdaten aus den Firmendaten und die Links, die eine Vorlage selbst mitbringt. Eine Subdomain zählt als
fremd. Kontodaten warten immer; für die eigenen gibt es den Platzhalter `{undt.bank_iban}`.

Die KI bekommt bei `emails_update` und `emails_restore` die Antwort `gespeichertAls: "vorschlag"`, `gilt: false` und unter `wartet`
die Gründe. `emails_preview` nennt sie vorab, `emails_test` verschickt so einen Entwurf nicht. Je Mail und Anrede gibt es
höchstens einen Vorschlag, ein neuer ersetzt den alten. Übernehmen und Verwerfen geht nur im Browser mit dem Recht, die Mail zu
bearbeiten. Übernommen wird genau der angezeigte Vorschlag; hat sich inzwischen etwas geändert, lädt der Editor den neuen Stand.
Vorschlag, Übernehmen und Verwerfen stehen im Protokoll, ohne die Adressen selbst.

Die Prüfung liest Texte und Adressen, keine Bilder. Schau dir Fassungen der KI deshalb trotzdem an. Ganz abgelehnt werden ab
0.6.5 neue unsichtbare Zeichen für die Schreibrichtung (U+061C, U+200F, U+202A bis U+202E, U+2066 bis U+2069), weil die Mail
damit etwas anderes zeigt, als gespeichert ist. Im Admin gibt es diese Grenzen nicht.
Das Produktfeld „E-Mails“ speichert EmDash selbst; dort gibt es keinen Vorschlag, Produkte veröffentlicht nur ein Mensch.

**Fassungen der KI erkennen (ab 0.6.1):** In der Liste und im Editor steht „von KI“, bei den Versionen „KI über das Konto …“,
im Protokoll beginnt der Eintrag mit „KI:“. Als KI gilt jeder Aufruf mit einem Token. Speichert danach ein Mensch, fällt der
Hinweis weg. Fassungen von vor 0.6.1 sind nicht gekennzeichnet.

| Was | Über MCP |
| --- | --- |
| Mail-Texte lesen, prüfen, ändern, zurückholen (mit Versionen) | ja, `emdash.*`-Mails ändern nur Admins; Fremdes und Kontodaten nur als Vorschlag |
| Vorschlag übernehmen oder verwerfen | nie, nur im Admin |
| Testmail an das eigene Konto | ja, höchstens 10 pro Stunde, zusammen mit den Testmails im Admin |
| Versand und Fehler in Zahlen (`sending_overview`), Warteschlange als Anzahl je Status (`scheduled_list`) | ja |
| Einzelne Einträge der Warteschlange (`scheduled_list`) | nur mit „KI darf Kundendaten lesen“, Adressen nur für Admins |
| Zugangsdaten, Layout, Freigaben, Abbrechen und Wiederholen, Abmeldungen, Protokoll, Testmail an andere | nie, nur im Admin |

**„KI darf Kundendaten lesen“ (ab 0.6.0)** steht unter **E-Mails → Einstellungen → KI-Zugriff**, Vorgabe aus. Nur Admins
ändern den Schalter, nur im Admin; jede Änderung steht im Protokoll. Kläre vor dem Einschalten den Datenschutz: Bestellnummer
und E-Mail-Adresse gehen dann an den Anbieter des KI-Programms. Lässt sich der Schalter nicht lesen, gilt aus. Wer einen
Text geändert oder eine Mail abgebrochen hat, zeigen die Werkzeuge nie.

**Sperre für Tokens (ab 0.6.0):** Mit einem Token (`Authorization: Bearer …`) lassen sich nur Routen aufrufen, hinter denen
ein Werkzeug steht. Alle anderen antworten mit 403 `TOKEN_NOT_ALLOWED`, auch mit einem Admin-Token. Eigene Skripte, die
Admin-Routen dieses Plugins mit einem Token aufrufen, funktionieren damit nicht mehr. Der Abmeldelink bleibt öffentlich.

## 8. Eigene Produktmails (ab 0.3.0)

Im Produktfeld „E-Mails“ gibt es den Bereich **Eigene Mails**: je Produkt bis zu 10 Mails mit Auslöser (z. B.
„Nach dem Kauf“), Verzögerung in Tagen (0 bis 365), Du/Sie-Texten und Schalter „Aktiv“. emdash-smtp plant sie in
einer eigenen Warteschlange ein und verschickt sie per Cron (alle 5 Minuten).

**Freigabe.** Eine Mail wird erst eingeplant, wenn ein Admin sie freigegeben hat, und zwar als

- **Info zum Produkt**: Hinweise, die zur Nutzung nötig sind (Zugang, Anleitung, Termine). Die Freigabe gilt
  für genau diesen Text; nach einer Änderung muss ein Admin erneut freigeben.
- **Werbung**: alles, was zu weiteren Käufen anregen soll. Bekommt automatisch den Widerspruchshinweis und einen
  Abmeldelink in Fußzeile und Textfassung sowie `List-Unsubscribe` (Ein-Klick nach RFC 8058). Geht nicht an
  Adressen auf der Widerspruchsliste. Die Freigabe bleibt bei Textänderungen bestehen.

Redakteur:innen schreiben die Texte, sehen den Freigabestand und können Vorschau und Testmail (an sich selbst)
nutzen. Gesendet wird immer der Text der **veröffentlichten** Version des Produkts; ist die Mail dort entfernt
oder ausgeschaltet, wird der Eintrag abgebrochen. Entwürfe werden nicht verschickt.

**Auslöser anmelden** (Plugins wie Shop oder Kurse, reine Daten):

```js
smtpMailer({
  templates: [...commerceEmails],
  triggers: [
    {
      id: "commerce.purchase",          // <plugin>.<name>
      plugin: "commerce",
      titel: "Nach dem Kauf",
      beschreibung: "Nach einer bezahlten Bestellung",
      variablen: [
        { name: "kunde.vorname", beschreibung: "Vorname", beispiel: "Kim", optional: true },
        { name: "bestellung.nummer", beschreibung: "Bestellnummer", beispiel: "2026-00042" },
      ],
    },
  ],
})
```

`produkt.titel`, `produkt.url`, `seite.*`, `undt.*` kommen von emdash-smtp und dürfen nicht angemeldet werden.

**Kleinste Verzögerung (ab 0.8.1).** Geht „sofort“ bei einem Auslöser nicht, zum Beispiel bei „Länger nicht im Kurs“, gibt
er `minTage: 1` an (ganze Tage von 0 bis 365, ohne Angabe 0). Der Wert gilt für die Eingabe im Produkt. In Mails von früher kann
`tage` kleiner sein, und sie bleiben gültig, damit sich das Produkt weiter speichern lässt. Das auslösende Plugin rechnet
beim Einplanen deshalb selbst mit mindestens `minTage`. Ältere Versionen von emdash-smtp übergehen die Angabe.

**Einplanen und abbrechen** (im auslösenden Plugin, z. B. nach Zahlungseingang):

```ts
import { cancelMails, scheduleProductMails } from "emdash-smtp/server";

await scheduleProductMails({
  trigger: "commerce.purchase",
  collection: "produkte",                 // aktueller Text beim Versand
  products: items.map((i) => ({ productId: i.productId, emails: i.product.emails, produkt: { titel: i.title, url } })),
  customerId: order.customerId,
  to: order.email,
  anrede,                                 // optional, sonst Einstellung
  vars: { kunde: { vorname }, bestellung: { nummer } },
  at: paidAt,                              // Verzögerung zählt ab hier
  cancelGroups: [`order:${order.id}`],
  werbungErlaubt,                          // ab 0.3.1, Standard false
});

// z. B. bei Widerruf oder Erstattung: alle noch geplanten Mails der Bestellung abbrechen
await cancelMails({ group: `order:${order.id}`, reason: "Widerruf" });
```

**Werbeerlaubnis (ab 0.3.1).** `werbungErlaubt` ist standardmäßig `false`; dann gehen nur Mails raus, die als
„Info zum Produkt“ freigegeben sind. `true` nur setzen, wenn für diesen Vorgang Werbung erlaubt ist, z. B. weil der
Shop den Hinweis auf das Widerspruchsrecht bei genau dieser Bestellung nachweislich angezeigt hat. Kund:innen aus
der Zeit davor bekommen keine Werbung. Ohne Erlaubnis lautet das Ergebnis `ohne_werbeerlaubnis`; der Versand
prüft es noch einmal, falls die Mail nach dem Einplanen als Werbung freigegeben wurde.

**Geplante Werbung stoppen (ab 0.5.13).** Zum Beispiel, wenn jemand die Einwilligung im Shop widerruft:

```ts
import { stopAdMails } from "emdash-smtp/server";

// Erst den Widerruf speichern, dann stoppen
const anzahl = await stopAdMails({ to: email }, { log: ctx.log });              // alles an diese Adresse
await stopAdMails({ to: email, group: `order:${order.id}` }, { log: ctx.log }); // nur eine Gruppe
```

- Ob eine Mail Werbung ist, steht erst beim Versand fest. Die Einträge bleiben deshalb geplant und verlieren nur ihre
  Werbeerlaubnis: „Info zum Produkt“ geht weiter raus, Werbung endet mit `ohne_werbeerlaubnis`. `anzahl` zählt darum auch
  Info-Mails mit.
- Ohne `group` gilt es für alle Einträge an die Adresse, auch aus anderen Plugins.
- Der Versandlauf prüft Erlaubnis und Widerspruch direkt vor dem Senden noch einmal. Nur eine Mail, die gerade übertragen
  wird, lässt sich nicht mehr aufhalten.
- Wird gleichzeitig eingeplant, kann ein Eintrag fehlen. Deshalb nach dem Einplanen von Werbung die Einwilligung noch einmal
  lesen und bei einem Widerruf erneut stoppen.
- Gestoppt bleibt gestoppt: Erneutes Einplanen derselben Mail liefert `vorhanden` und gibt die Erlaubnis nicht zurück.

**Kundendaten löschen (ab 0.6.2).** Bei einer Löschung nach Art. 17 DSGVO, bevor sie als fertig gilt:

```ts
import { forgetRecipient } from "emdash-smtp/server";

const anzahl = await forgetRecipient({ to: [email, ...fruehereAdressen], customerId: userId }, { log: ctx.log });
```

- Leert Adresse, Platzhalterwerte und Vermerk aller passenden Einträge, in jedem Status und auch aus anderen Plugins. `to`
  (Text oder Liste) und `customerId` gelten als „oder“, eines genügt. Mit beiden sind auch Mails an eine frühere Adresse dabei.
- Geplante Mails werden abgebrochen, „Erneut senden“ geht danach nicht mehr. Nur eine Mail, die gerade übertragen wird,
  lässt sich nicht mehr aufhalten. Ihr Eintrag wird trotzdem geleert, und es gibt keinen zweiten Versuch.
- **Fehler werden geworfen**, auch bei einer leeren Adresse. Die Löschung dann offen lassen und den Aufruf wiederholen, das
  geht beliebig oft. Vorher dafür sorgen, dass für die Person nichts Neues eingeplant wird.
- **Stehen bleiben** Mail, Produkt, Auslöser, Status, Zeitpunkte, Kundennummer (auch im Schlüssel) und Vorgänge wie
  `order:<id>`. So stimmen die Zahlen, und dieselbe Mail lässt sich nicht noch einmal einplanen. Die Kundennummer ist die ID
  des EmDash-Kontos: Ist das Konto gelöscht, führt sie zu niemandem mehr. Bleibt das Konto bestehen, gilt das nicht. Über die
  Bestellnummer führt der Eintrag zur Bestellung, solange der Shop sie mit Namen aufbewahren muss. Bitte rechtlich prüfen.
- Als `customerId` und in `cancelGroups` deshalb nie eine Adresse oder einen Namen übergeben.
- Ein **Widerspruch gegen Werbung** bleibt als Prüfwert gespeichert, damit er weiter gilt.
- **Protokoll und Tageszähler** enthalten keine Empfänger:innen, keine Betreffzeilen und keine Platzhalterwerte.

**Auskunft geben (ab 0.6.2).** Für Art. 15 DSGVO:

```ts
import { exportRecipient, optoutAt } from "emdash-smtp/server";

const mails = await exportRecipient({ to: email, customerId: userId }); // älteste zuerst
const widerspruch = await optoutAt(email);                              // { at, source } oder null
```

Je Mail: Titel, Produkt, Status, Art, Zeitpunkte, Adresse, Platzhalterwerte (`vars`), Vorgänge und Vermerk. Einmal-Links
(`secret`) fehlen, `omitted` nennt ihre Namen. Ist der Auslöser nicht mehr angemeldet, fehlen alle Werte. Wer im Team eine
Mail abgebrochen hat, steht nicht dabei. Mit `customerId` sind auch Einträge dabei, deren Adresse schon gelöscht ist. Mails
aus `sendTemplate` und `sendMail` speichert emdash-smtp nicht, sie fehlen hier.

**IBANs finden (ab 0.6.2),** zum Beispiel für einen Hinweis vor dem Veröffentlichen eines Produkts:

```ts
import { ibansIn, ibansOf } from "emdash-smtp/server";

const vorher = ibansOf(veroeffentlicht?.emails);
const neu = [...ibansOf(entwurf.emails)].filter(([iban]) => !vorher.has(iban)); // [[iban, ort], …]
```

- `ibansOf(wert)` durchsucht einen Mail-Inhalt oder den ganzen Wert des Produktfelds „E-Mails“ und findet auch eine IBAN, die
  über mehrere Textstücke verteilt ist. Ergebnis ist eine Map von der IBAN zum Ort, zum Beispiel `zusatz.du[0].content[1].text`.
  Der Ort ist leer, wenn die IBAN über mehrere Felder verteilt ist. Ein leeres Feld ergibt eine leere Map.
- `ibansIn(text)` durchsucht einen einzelnen Text.
- Kontonummer mit Bankleitzahl kommt als die IBAN zurück, die daraus entsteht (ab 0.6.5).
- `newDirectionMarks(vorher, nachher)` (ab 0.6.5) nennt neue Zeichen für die Schreibrichtung mit Ort und Meldung,
  `directionMarksIn(text)` alle in einem Text. `ibansIn` rechnet die Schreibrichtung nicht nach: Wer Texte einer KI prüft,
  braucht beides.
- Beide liefern nur IBANs mit gültiger Prüfsumme, ohne Trennzeichen. Selten ist ein Fund Zufall, wenn auf ein Länderkürzel eine
  lange Ziffernfolge folgt. Deshalb besser einen Hinweis zeigen als sperren.

Jede Mail geht je Produkt, Mail und Kund:in genau einmal raus (Schlüssel `<productId>:<mailId>:<customerId>`).
Ergebnis je Mail: `geplant`, `vorhanden`, `inaktiv`, `ohne_freigabe`, `ohne_werbeerlaubnis` oder `ungueltig`. Die Funktionen schreiben
direkt in den Speicher von emdash-smtp und brauchen keinen Plugin-Kontext.

**Versand.** Automatisch wiederholt wird nur, was der Mailserver sicher nicht angenommen hat (keine Verbindung,
Anmeldung oder Adresse abgelehnt, ab 0.6.6 auch eine vorübergehende Absage wie 451): nach 15 Minuten und 2 Stunden,
danach `fehlgeschlagen`. Lehnt der Server die fertig übertragene Mail endgültig ab (5xx), steht sie sofort auf
`fehlgeschlagen`. Bestätigt er den Empfang nicht (z. B. Zeitüberschreitung),
kann die Mail angekommen sein: Sie steht auf `pruefen` und geht nicht noch einmal raus (ab 0.6.5). Ein Eintrag,
der länger als 15 Minuten „wird gesendet“ zeigt (z. B. Abbruch mitten im Versand), wird nicht erneut gesendet,
sondern auf `pruefen` gesetzt. Empfängeradresse und Platzhalterwerte werden 90 Tage nach dem Endstatus gelöscht;
Status, Zeitpunkte und Textversion bleiben.

**Übersicht.** Bereich **E-Mails › Geplant**: Status, Mail, Produkt, Zeitpunkt, Abbrechen. Adressen sehen nur
Admins. Dort auch die **Widerspruchsliste** (prüfen, eintragen, entfernen). Gespeichert wird nur ein Prüfwert der
Adresse (SHA-256), nicht die Adresse.

**Newsletter über einen anderen Dienst.** Die Widerspruchsliste sperrt nur Werbe-Mails von emdash-smtp. Ein Newsletter,
zum Beispiel über Brevo, erfährt davon nichts. Abmeldeseite, Textantwort und Admin-Bereich weisen darauf hin. Kommt ein
Widerspruch per Mail, die Adresse deshalb auch beim Newsletter-Dienst abmelden (rechtlich prüfen: Art. 21 Abs. 3 DSGVO).

**Widersprüche in anderen Plugins abrufen (ab 0.5.12).** Damit ein Plugin sie an seinen Newsletter-Dienst weitergeben kann:

```ts
import { listOptouts, optoutAt, optoutHash, unsubscribePage } from "emdash-smtp/server";

// Regelmäßig im Cron: neue Widersprüche, älteste zuerst, höchstens 100 je Aufruf
const { items, cursor, hasMore } = await listOptouts({ after: gespeicherterCursor, limit: 50 });
// items: [{ hash, at, source }]; erst verarbeiten, dann cursor speichern

// Direkt vor einer Übergabe: { at, source } des letzten Widerspruchs oder null
const widerspruch = await optoutAt(email);

// Prüfwert zum Vergleichen mit items[].hash
const hash = await optoutHash(email);

// Eingestellte Abmeldeseite, z. B. "/abmelden"; null = keine oder ungültige Angabe
const seite = unsubscribePage();
```

- **Zeitpunkt:** `at` ist der letzte Widerspruch. Widerspricht jemand noch einmal, erscheint die Adresse erneut in
  `listOptouts`. So lässt sich ein Widerspruch mit einer neueren Einwilligung vergleichen.
- **Verzögerung:** `listOptouts` liefert einen Eintrag erst nach einer Minute, damit am Cursor keiner verloren geht.
  `optoutAt` gilt sofort. Ein ungültiger Cursor löst einen Fehler aus.
- **Herkunft:** `seite` (Abmeldeseite), `one-click` (Mailprogramm) und `admin` sind bestätigt. `link` ist es nicht: Ohne
  `unsubscribePage` meldet schon der Aufruf des Links ab, auch durch ein Prüfprogramm im Postfach. Solche Einträge nicht
  automatisch weitergeben, sondern im Admin zeigen. Ein bestätigter Eintrag wird durch einen späteren Aufruf des Links
  nicht geändert. Wer Widersprüche weitergibt, sollte deshalb die Option `unsubscribePage` setzen.
- **Abmeldeseite prüfen:** Das Plugin kann warnen, wenn `unsubscribePage()` null liefert. Erst zur Laufzeit aufrufen
  (Route, Hook, Cron). Ob es die Seite auf der Website wirklich gibt, prüft die Funktion nicht.
- **Entfernen:** Ein im Admin entfernter oder mit `liftOptout` aufgehobener Widerspruch verschwindet aus der Liste, ohne
  eigene Meldung.
- **Datenschutz:** Der Prüfwert ist ein SHA-256 ohne Schlüssel. Wer eine Adresse kennt oder durchprobiert, kann ihn
  zuordnen. Er ist personenbezogen: nie ins Log, nie an Dritte, bei einer Löschung im eigenen Speicher mitlöschen.

**Widerspruch nach neuer Einwilligung aufheben (ab 0.5.13).** Nur nach einer nachweisbaren, bestätigten Einwilligung:

```ts
import { liftOptout } from "emdash-smtp/server";

const { lifted, optout } = await liftOptout({ address: email, consentAt: bestaetigtAm }, { log: ctx.log });
```

- `consentAt` ist der Zeitpunkt der Bestätigung, nicht der des Aufrufs. Ist er ungültig oder liegt er in der Zukunft, gibt es
  einen Fehler.
- Aufgehoben wird nur ein älterer Widerspruch. Ist er gleich alt oder neuer, gilt er weiter: `lifted` ist dann false, und
  `optout` nennt ihn (`{ at, source }`). Gab es keinen, ist `optout` null.
- Der Eintrag wird gelöscht, denn er hat keinen Zweck mehr. Zum Nachweis `optout` bei der Einwilligung im eigenen Plugin
  vermerken.
- Früher geplante Werbemails gehen danach wieder raus, wenn ihr Termin noch kommt. Deckt die neue Einwilligung sie nicht ab,
  vorher `stopAdMails` aufrufen.
- Eine Sperre beim Newsletter-Dienst hebt das nicht auf.
- Vor 0.5.13 merkte sich ein bestätigter Eintrag spätere Aufrufe des Abmeldelinks nicht. `liftOptout` kann sie deshalb nicht
  berücksichtigen (nur Websites ohne `unsubscribePage`).

**Werbung direkt verschicken (ab 0.8.0).** Für reine Werbemails, die ein Plugin selbst mit `sendTemplate` schickt:

```ts
import { sendTemplate } from "emdash-smtp/server";

// Vorher im eigenen Plugin prüfen: Liegt eine Einwilligung vor, die diese Mail abdeckt?
const r = await sendTemplate("commerce.angebot", { to: kunde.email, vars, werbung: true }, { log: ctx.log });
if (r.status === "widersprochen") {
	// Nichts gesendet, nicht wiederholen: r.optout = { at, source }
} else {
	// r.status === "versendet": Versionen wie sonst, dazu r.contentSha256 zum Nachweis
}
```

- **Die Einwilligung prüft das aufrufende Plugin.** emdash-smtp kennt sie nicht und prüft nur die Widerspruchsliste, auch
  noch einmal, wenn die Mail an der Reihe ist. Kein Widerspruch heißt nicht, dass Werbung erlaubt ist.
- Fußzeile und Kopfzeilen (`List-Unsubscribe`) kommen dazu wie bei den Produktmails.
- **Genau eine Adresse,** kein `cc`, kein `fallback`: Der Abmeldelink gehört zu einer Person, und ohne ihn geht keine Werbung raus.
- **Sonst ein `SmtpError`, und nichts wurde gesendet:** `template` (falscher Aufruf, Vorlage passt nicht), `config` (keine
  Website-URL, kein `EMDASH_ENCRYPTION_KEY`), `unknown` (Widerspruchsliste nicht lesbar). `handover` ist dann `before`. Fehler
  beim Versand selbst kommen wie bei jeder anderen Mail.
- `contentSha256` ist der SHA-256 über Betreff, Textfassung und HTML, je mit einer Leerzeile getrennt.
- Ein Widerspruch zählt im Dashboard weder als versendet noch als fehlgeschlagen.
- Braucht eingerichtetes SMTP. Über `ctx.email` nie Werbung schicken, dort fehlen die Kopfzeilen.

**Werbeabschnitt in einer anderen Mail (ab 0.8.0),** zum Beispiel in einer Bestellbestätigung:

```ts
import { optoutAt, unsubscribeLink, unsubscribeNotice } from "emdash-smtp/server";

const link = (await optoutAt(email)) ? null : await unsubscribeLink(email); // null = Abschnitt weglassen
const { text, linkText } = unsubscribeNotice("du"); // gleicher Wortlaut wie in den Werbemails
```

- `unsubscribeLink` liefert `null` ohne gültige Adresse, Website-URL oder `EMDASH_ENCRYPTION_KEY`. Dann den Abschnitt weglassen.
- Den Link nur in eine Mail an genau diese Adresse einsetzen, **nie protokollieren** und auf keiner Seite zeigen: Wer ihn hat,
  kann die Person abmelden.
- Einwilligung und Widerspruch prüft auch hier das aufrufende Plugin. Scheitert `optoutAt`, den Abschnitt weglassen.

**Abmeldelink.** Einzige öffentliche Route: `/_emdash/api/plugins/smtp-mailer/unsubscribe?t=…` (GET und POST).
Der Link enthält nur den Prüfwert und eine Signatur (HMAC mit einem Schlüssel aus `EMDASH_ENCRYPTION_KEY`).
Alte Links bleiben gültig, solange der alte Schlüssel in der Liste steht (Schlüsselwechsel siehe Abschnitt 4);
ersetzt man den Schlüssel statt ihn hinten zu behalten, werden sie ungültig. Antwort als Klartext ohne Daten,
höchstens 30 Aufrufe je IP in 10 Minuten.

**Abmeldeseite (ab 0.3.2, empfohlen).** Ohne Einstellung meldet schon der Aufruf des Links ab. Manche
Mailprogramme und Virenscanner rufen Links vorab auf; das würde Empfänger:innen ungewollt abmelden. Abhilfe:

1. Vorlage `node_modules/emdash-smtp/vorlagen/src/pages/abmelden.astro` nach `src/pages/abmelden.astro` der
   Website kopieren (Gestaltung anpassbar; keine Analytics- oder Fremd-Skripte, Kopfzeilen beibehalten).
   `/abmelden` gehört außerdem in `PROTECTED_PREFIXES` der Website (im Starter `src/utils/csp.ts`).
2. In `astro.config`: `smtpMailer({ ..., unsubscribePage: "/abmelden" })`. Erlaubt ist nur ein Pfad der eigenen
   Website (führendes `/`, kein `//`, keine Query); sonst Warnung beim Start und das bisherige Verhalten.

Dann gilt: Der Link (GET) trägt nichts ein, sondern leitet mit dem Token auf `/abmelden?t=…`. Die Seite
(`noindex`, `Cache-Control: private, no-store`, `Referrer-Policy: strict-origin`) zeigt einen Button, der POST an
emdash-smtp schickt; danach geht es zurück auf `/abmelden?status=abgemeldet` (ohne Token). Die Ein-Klick-Abmeldung
im Mailprogramm (POST mit `List-Unsubscribe=One-Click`) meldet weiterhin sofort ab. Ein ungültiger Token ergibt
400 ohne Weiterleitung.

Wichtig: Die Seite muss `Referrer-Policy: strict-origin` setzen (ab 0.8.0, vorher `same-origin`). Browser nennen damit
überall nur die Domain, auch der nächsten Seite der eigenen Website. Nicht `no-referrer` nehmen: Damit schicken Browser beim
Absenden `Origin: null`, und EmDash lehnt den Button mit 403 `CSRF_REJECTED` ab. Wer die Vorlage schon kopiert hat: beide
Stellen (Kopfzeile und `<meta name="referrer">`) ändern.

**Fehler in der Einrichtung (ab 0.3.3).** Scheitert eine Mail an der Einrichtung (z. B. Werbung ohne Website-URL,
Auslöser nicht angemeldet, SMTP-Anmeldung oder Absender abgelehnt), zeigt „Geplant“ den Grund und den Knopf
„Erneut versuchen“; der nächste Lauf prüft sie neu. Bei Verbindungsabbrüchen gibt es den Knopf nicht, weil die Mail
schon angekommen sein könnte. Versand und Dashboard warnen, wenn Werbe-Mails freigegeben sind, aber die
Website-URL fehlt.

**MCP**: zusätzlich `scheduled_list` und `product_mail_preview`, siehe [KI-Zugriff](#ki-zugriff-mcp-ab-023).

## Datenschutz

In die Datenschutzerklärung gehört der Mail-Anbieter (SMTP-Server) als Empfänger der Daten, die per Mail
verschickt werden (Formulare, Anmeldelinks, Bestellungen). AVV mit dem Anbieter abschließen.

Ab 0.3.0 mit eigenen Produktmails zusätzlich: Speicherung von Adresse und Platzhalterwerten bis zum Versand und
90 Tage danach; bei Werbung an Bestandskund:innen (§ 7 Abs. 3 UWG) der Hinweis auf das Widerspruchsrecht schon
bei der Erhebung der Adresse (Bestellformular). Die Texte in den Mails stellt emdash-smtp bereit; ob sie für den
Einzelfall reichen, ist rechtlich zu prüfen.

## Sicherheit

- Einstellungs-Routen (`admin/*`, darunter Protokoll) nur für Administrator:innen, Text-Routen und Dashboard ab
  Redakteur:in; das Dashboard gibt Redakteur:innen keine Zugangsdaten und kein Protokoll. Einzige öffentliche Route ist
  der Abmeldelink (signiert, begrenzt, ohne Daten in der Antwort). MCP-Werkzeuge nur für Texte und Zahlen;
  einzelne Empfänger:innen nur, wenn ein Admin es einschaltet. Tokens erreichen keine Admin-Route (ab 0.6.0).
- Einmal-Links (Variablen mit `secret: true`, z. B. der Anmeldelink von EmDash) gehen nur als ganze Adresse eines
  Buttons oder Links raus, nie in Bildadressen, Text oder an fremde Adressen angehängt. Gespeicherte Fassungen
  werden vor jedem Versand erneut geprüft; eine ungültige geht nie raus, stattdessen der Standardtext (mit Hinweis
  im Dashboard). EmDash-Mails ändern nur Admins (ab 0.5.6).
- Das Passwort steht in keiner Antwort, auch nicht verschlüsselt. EmDash gibt die Plugin-Einstellung weder über
  die Einstellungs-API noch über MCP, Sicherungen oder den Site-Export aus. Ein Test im Paket prüft das an der
  installierten EmDash-Version.
- Das Passwort ist an Server und Benutzer gebunden: Wer nur den Server in der Datenbank ändert, bekommt kein
  lesbares Passwort, das an einen fremden Server ginge. Ändert ein Admin im Formular Server oder Benutzer, muss er
  das Passwort neu eintragen; das alte wird nicht umgeschlüsselt (ab 0.5.6).
- Kein STARTTLS-Downgrade: Auf Port 587 sendet das Plugin Zugangsdaten nur nach STARTTLS, und es nutzt nur die
  Fähigkeiten aus dem verschlüsselten EHLO. `worker-mailer` ist exakt gepinnt; ein Test prüft dessen Innenleben.
- Keine Empfängeradressen im Log: Der Logger von `worker-mailer` ist stumm, Fehlermeldungen werden ohne Adressen
  weitergegeben.
- Die Abmelde-Route prüft zuerst das Token (ohne Datenbank) und zählt erst dann je IP; der Cron löscht
  abgelaufene Zähler.

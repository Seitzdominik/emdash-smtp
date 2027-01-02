# emdash-smtp · Plan

## Ziel

Ein SMTP-Versand für alle EmDash-Seiten statt einer kopierten Datei je Projekt. Zugangsdaten im Admin pflegbar,
Testmail, Protokoll, und ein Versandweg mit Anhängen für andere Plugins (emdash-commerce: Rechnungen).

## Entscheidungen (15.12.2026)

- **Plugin-ID `smtp-mailer`** wie die bisherige Kopie; Secrets `SMTP_*` bleiben gültig.
- **Quelle:** Admin nur, wenn vollständig (Server, Benutzer, Passwort); sonst die Secrets komplett. Nie gemischt.
  Unlesbares Passwort im Admin → kein Rückfall, Versand schlägt fehl, Admin meldet „bitte neu eintragen“
  (wie die Mollie-Schlüssel in emdash-commerce 0.4).
- **Speicherort:** Plugin-Einstellung `smtp` (`ctx.kv "settings:smtp"`), bewusst ohne `settingsSchema`. So
  bleibt sie aus dem automatischen Einstellungsformular und der Einstellungs-API, und `emdash-smtp/server` kann sie
  mit `getPluginSetting()` lesen (ctx.kv eines anderen Plugins ist nicht erreichbar).
- **Verschlüsselung:** `emdash-secrets` 0.1 (aus emdash-commerce 0.4 ausgelagert), eigenes Salt
  `emdash-smtp`, Zweck `smtp:password`, Kontext `smtp:password|<host>|<benutzer>`.
- **Nur Admins** (`settings:manage` und Rolle ≥ 50). Keine öffentlichen Routen, keine MCP-Tools.
- **Kein eigenes Formular über EmDashs eingebauten SMTP-Versand.** EmDash 1.7 bringt selbst einen
  (`emdash-builtin-smtp`, Einstellungen → E-Mail, Variablen `EMAIL_SMTP_*`). Er kann keine Anhänge und gibt
  seine Zugangsdaten anderen Plugins nicht heraus (Entschlüsselung nicht exportiert). Darum eigener Versand;
  die Admin-Seite warnt, wenn der eingebaute gewählt ist.
- **Microsoft 365:** keine Vorlage. Basic Auth für SMTP AUTH ist ab Ende Dezember 2026 standardmäßig aus, die
  endgültige Abschaltung kündigt Microsoft für 2027 an. Nur Hinweis.
- **Transport:** worker-mailer 1.3 (cloudflare:sockets). Messung aus emdash-commerce: Verbindung bis angemeldet
  0,2–0,7 s, eine Mail etwa 1,6–1,9 s; eine Sitzung für mehrere Mails spart den Verbindungsaufbau.

## Stand

- [x] 0.1.0: Admin-Seite, Vorlagen, Testmail, Protokoll, Rückfall auf Secrets, `/server` mit Anhängen, Tests
- [x] Starter umgestellt und geprüft (Formular-Mail, Anmeldelink, Testmail; 2026-12-15)
- [ ] Weitere Projekte mit lokaler Kopie einzeln umstellen, jeweils erst nach Freigabe (Liste nicht öffentlich)
- [ ] emdash-commerce auf `emdash-smtp/server` und `emdash-secrets` umstellen (eigener Schritt)
- [x] 0.2.0: Layout `layout-1`, Bausteine, Prüfung, Manifeste über `smtpMailer({ templates })`, `sendTemplate`,
  Karte „E-Mail-Layout“ mit Vorschau und Testmail; im Starter geprüft (2026-12-17)
- [x] Commerce stellt auf `sendTemplate` um (Commerce 0.7.1)
- [x] Sichtprüfung mit Mailgun Inspect (18 Programme, hell und dunkel; 2026-12-17): Outlook-Fixes als `layout-2`,
  Skript `scripts/inspect`. Offen: Outlook für Windows färbt die Button-Schrift im Dunkelmodus um.
- [x] 0.2.1 Editor: Seite „E-Mails“ (ab Rolle 40), Versionen (50), Zurücksetzen, Vorschau, Testmail an sich selbst;
  im Starter geprüft (2026-12-17)
- [x] 0.2.2: EmDash-Mails im Layout (Einladung im Starter verschickt und in Gmail geprüft), Produktfeld „E-Mails“
  (in einer Starter-Kopie mit Testfeld geprüft; das echte Feld legt Commerce in seinem Schema an)
- [x] 0.2.3: MCP-Werkzeuge für Mail-Texte (12, ab Rolle 40, nie admin/*); EmDash erkennt alle in der Starter-Kopie.
  Aufruf über einen echten Token noch nicht geprüft (braucht ein API-Token im Projekt)

## 0.2 · E-Mail-Vorlagen für alle Plugins (geplant 17.12.2026, Start nach dem Tag von Commerce 0.6)

Ziel: Alle Mails der Seite (Commerce, Kurse, EmDash selbst) in einem festen, getesteten Layout aus Design System
und Firmendaten. Texte pflegt man im Admin aus Bausteinen, ohne HTML. Kein freier Layout-Baukasten; die Reihenfolge der
Bausteine lässt sich aber per Ziehen ändern. Dazu kommen eigene
Mails pro Produkt, die zeitgesteuert verschickt werden.

### Geprüft in EmDash 1.7.0 (Grundlage der Vorschläge)

- **Registrierung ohne Plugin-zu-Plugin-API:** Die `options` aus `astro.config` gelangen als JSON in das Bundle
  (`virtual-modules.ts`: `createPlugin(JSON.stringify(descriptor.options))`). Reine Daten wie IDs, Standardtexte,
  Platzhalter und Pflichtbausteine kommen also ohne Datenbank und ohne Laufzeitabhängigkeit an.
  `getPluginSetting(pluginId, key)` liest zwar auch fremde Einstellungen. Die Plugins müssten ihre Liste aber bei
  jedem Update selbst in die Datenbank schreiben, und dafür gibt es keinen Start-Hook (`plugin:activate` läuft nur
  beim Einschalten).
- **EmDash-eigene Mails** (Anmeldelink, Einladung, Registrierung, Wiederherstellung, Domainwechsel) laufen mit
  `source: "system"` und überspringen `email:beforeSend` absichtlich, weil die Tokens keinem Hook sichtbar
  werden sollen. `email:deliver` erreichen sie trotzdem, und diesen Hook stellt emdash-smtp selbst. Erkennbar
  sind sie am Linkpfad: `/_emdash/api/auth/magic-link/verify`, `…/admin/invite/accept`, `…/admin/signup`.
- **Feld-Widgets:** `fieldWidgets` im Descriptor (Typ `json`), React aus dem Admin-Eintrag. So bauen Commerce
  („Freischaltungen“, „Preisoptionen“) und Kurse („Gliederung“) ihre Produktfelder.
- **Design System** (`emdash-design-system/server`): `readDesignTokens()` liefert Farbrollen hell/dunkel,
  Schriften und Rundungen. `getLogo("default" | "dark" | "print")` liefert die Logos.
- **Firmendaten** (`emdash-firmendaten/server`): `readFirmendaten()` mit `get()`; `text()` löst `{undt.*}` auf.
- **Cron:** `ctx.cron.schedule(name, { schedule })` und der Hook `cron` (mit eigener Zeitgrenze), wie in Commerce.
- **MCP:** Plugins deklarieren Werkzeuge über `mcp.tools` und eine Route, wie in den Firmendaten.

### Aufteilung

| Teil | emdash-smtp | Commerce / Kurse |
|---|---|---|
| Layout, Rendern, Textversion | ✔ | – |
| Bausteinformat, Editor, Platzhalter- und Pflichtprüfung | ✔ (Admin-Seite und Feld-Widget) | liefert Platzhalter und Pflichtbausteine je Mail |
| Standardtexte (Du/Sie) | Systemmails | eigene Mails, als Manifest |
| Vorschau, Testmail, Versionen, Zurücksetzen | ✔ | Beispieldaten im Manifest |
| Versand, Sitzung, Log ohne Adressen | ✔ (`sendTemplate`) | ruft auf und speichert die zurückgegebene Version |
| Produktfeld „E-Mails“ | Widget, Prüfung, Rendern | Feld in der Produktsammlung, Inhalt beim Versand mitgeben |
| Auslöser (Kauf, Kursfortschritt, Abo, Inaktivität) | – | ✔ erkennen und einplanen |
| Warteschlange, Cron-Versand, genau einmal | ✔ zentral | ruft `scheduleMail` auf |
| Abbruch bei Erstattung, Widerruf, Kündigung | führt aus (`cancelMails`) | ✔ löst aus |
| Werbung: Abmeldelink, Widerspruchsliste | ✔ zentral für alle Plugins | Hinweis im Checkout (§ 7 Abs. 3 UWG) |
| Bestellbestätigung mit Rechtstexten und Rechnung | Layout | ✔ eigener Ablauf, nie zeitgesteuert |

### Bausteine

- **Mail** = Betreff, Vorschautext, Liste von Bausteinen. Gespeichert als eigenes JSON mit Text-Spans (ähnlich
  Portable Text, aber nur mit den Feldern, die die Prüfung kennt).
- **Bausteine:** Text (Absatz mit fett und Link, Liste), Bild (Medienbibliothek, Alt-Text Pflicht), Button,
  Hinweisbox (Info, Erfolg, Warnung), nummerierte Schritte, Video-Link mit Vorschaubild (Bild mit Play-Symbol,
  verlinkt; kein eingebettetes Video, das zeigt kein Mailprogramm), Trennlinie.
- **Pflichtbausteine** (z. B. `login-link`, `order-summary`, `withdrawal-waiver`, `invoice-link`): Das Manifest
  legt sie fest, sie werden automatisch eingefügt und sind gesperrt. Man kann sie verschieben, aber weder ändern
  noch löschen. Beim Speichern muss jeder genau einmal vorkommen. Den Inhalt rendert emdash-smtp aus Daten, die der
  Absender mitgibt (z. B. Positionen als Liste, nicht als fertiger Text).
- **Textversion** wird aus den Bausteinen erzeugt, nicht aus dem HTML. Links stehen ausgeschrieben, Schritte
  nummeriert, Buttons als „Label: URL“.
- **Links:** nur `https:` und `mailto:` oder ein Platzhalter, der zu einer erlaubten URL wird. Alles wird
  escaped, Werte aus Platzhaltern immer als Text.

### Platzhalter

- Schreibweise `{gruppe.feld}` wie `{undt.*}` in den Firmendaten. Gruppen: `kunde.*`, `bestellung.*`,
  `produkt.*`, `kurs.*` (Kurse), `undt.*` (Liste aus den Firmendaten), `seite.*` (Name, URL).
- Je Mail erlaubt sind die Platzhalter aus dem Manifest plus `undt.*` und `seite.*`. Im Editor fügt man sie per
  Klick ein (Liste mit Beschreibung und Beispielwert).
- Beim Speichern lehnt der Server unbekannte Platzhalter ab und nennt Baustein und Stelle. Admin und MCP nutzen
  dieselbe Prüfung.
- Fehlt beim Versand ein Wert, wird `sendTemplate` abgelehnt, wenn der Platzhalter im Manifest Pflicht ist. Sonst
  bleibt die Stelle leer, und das Log meldet den Namen des Platzhalters ohne Wert.

### Layout (fest, getestet)

- Eigener Renderer ohne Abhängigkeit (kein MJML, das im Worker zu groß wäre). Tabellenlayout, Breite 600 px,
  Inline-Styles, Button in Outlook als VML (`<!--[if mso]>`), versteckter Vorschautext.
- **Dunkelmodus:** `color-scheme` und Medienabfrage für Apple Mail und Outlook.com, dazu das dunkle Logo aus
  dem Design System. Gmail invertiert selbst; Farben so wählen, dass beides lesbar bleibt.
- **Aus dem Design System:** Logo, Markenfarbe (Button, Akzente; Textfarbe auf dem Button automatisch mit
  Kontrastprüfung ≥ 4,5:1) und Schriftname mit Ersatzschriften (Arial, Helvetica, sans-serif).
  Webfonts nur dort, wo das Mailprogramm sie lädt.
- **Fußzeile aus den Firmendaten:** Firma mit Rechtsform, Anschrift, Vertretung, Register und USt-IdNr. je nach
  Rechtsform (dieselben Regeln wie im Impressum), Kontakt. Bei Werbung kommen Abmeldelink und Hinweis dazu.
- **Schalter (nur diese):** Logo links oder mittig, Hintergrund hell oder getönt (aus der Markenfarbe).
- **Größe:** unter 100 KB, damit Gmail die Mail nicht abschneidet (Test).
- **Prüfung:** Snapshot- und Strukturtests (kein Flex/Grid, kein externes CSS, alle Bilder mit Alt-Text und
  absoluter URL). Dazu einmal je Layoutversion eine Sichtprüfung auf echten Programmen: Outlook klassisch
  (Windows), neues Outlook bzw. Outlook im Web, Gmail Web/Android/iOS, Apple Mail macOS/iOS, jeweils hell und
  dunkel. Screenshots kommen in `docs/`. `layoutVersion` steht in jeder gesendeten Mail.

### Registrierung

- Commerce und Kurse exportieren ein Manifest als reine Daten (`emdash-commerce/emails`,
  `emdash-kurse/emails`). Im Projekt sieht das so aus:
  `smtpMailer({ templates: [...commerceEmails, ...kurseEmails] })`.
- **Manifest je Mail:**
  - `id` (`<plugin>.<name>`, nie umbenennen)
  - Titel, Beschreibung, Zielgruppe (Kund:in oder Betreiber:in)
  - Platzhalter mit Beschreibung, Beispielwert und Pflicht
  - Pflichtbausteine
  - Standardtexte `du` und `sie`
  - `manifestVersion`
  - bei Produktmails die erlaubten Auslöser
- **Zentrale Liste „E-Mails“** auf der Admin-Seite von emdash-smtp: alle Mails nach Plugin gruppiert, Status
  „Standard“ oder „angepasst“. Mails aus einer neueren `manifestVersion` werden markiert, wenn die Anpassung
  älter ist.
- **Versand:** `sendTemplate(id, { to, vars, blocks?, extras?, attachments? })` aus `emdash-smtp/server`. Die
  Funktion gibt `{ templateId, version, layoutVersion }` zurück, und der Absender speichert das an der Bestellung.
  Fehlt das Manifest (Projekt nicht umgestellt), geht der mitgegebene `fallback` (heutige Mail) raus, und das Log
  warnt.

### Bearbeiten, Versionen, Anrede

- Eine Vorschau mit Beispieldaten erscheint in einem `iframe` mit `sandbox` und `srcdoc`, die Textversion
  daneben.
- Die Testmail nutzt dieselben Regeln wie in 0.1, also höchstens 10 pro Stunde. Der Betreff bekommt „[Test]“.
- Jedes Speichern legt eine Version an (Nummer, Person, Zeit, geänderte Teile). Die letzten 50 Versionen bleiben
  erhalten und lassen sich wiederherstellen. „Auf Standard zurücksetzen“ legt eine neue Version mit dem
  Standardtext an.
- Jede gesendete Mail trägt Vorlagen- und Layoutversion: als Rückgabe an den Absender und im eigenen Protokoll
  (Zeit, ID, Version, Ergebnis, ohne Adresse, 90 Tage).
- **Du/Sie:** ein Schalter für die ganze Seite. Die Manifeste liefern beide Formen. Anpassungen gelten je Form;
  beim Umschalten zeigt die Seite, welche angepassten Mails es nur in der anderen Form gibt.

### Produktbezug (Bestellbestätigung)

- Das Produktfeld „E-Mails“ (Widget von emdash-smtp, Feld in der Sammlung von Commerce) hat zwei Teile.
  - **„Zusatz in der Bestellbestätigung“:** dieselben Bausteine, Platzhalter `kunde.*`, `bestellung.*`,
    `produkt.*`, `undt.*`. Bei mehreren Produkten folgen die Zusätze in der Reihenfolge des Warenkorbs.
  - **Optional eine komplette eigene Bestellbestätigung:** Sie gilt nur, wenn die Bestellung genau dieses eine
    Produkt enthält. Sonst kommen der Standard und die Zusätze. Die Pflichtbausteine (Bestellübersicht,
    Widerrufsverzicht, Rechnung) bleiben gesperrt.
- Geprüft wird beim Speichern des Produkts. Commerce ruft dafür `validateBlocks()` aus `emdash-smtp/server` in
  `content:beforeSave` auf, nach denselben Regeln wie im Admin.

### Eigene Mails pro Produkt (Ergänzung 12)

- Sie stehen im selben Feld-Widget „E-Mails“ im Produkt-Editor, mit demselben Baustein-Editor, Vorschau und
  Testmail. Jede Mail hat:
  - eine stabile ID
  - einen Titel
  - einen Auslöser und eine Verzögerung (sofort oder X Tage)
  - die Art „Info zum Produkt“ oder „Werbung“
  - Betreff, Vorschautext und Bausteine
- **Auslöser** (aus dem Manifest des Plugins, das ihn kennt):
  - Commerce: nach Kauf
  - Abrechnungskern ab Commerce 0.8: Abo vor Verlängerung, nach Kündigung, Zahlung fehlgeschlagen
  - Kurse: Kurs gestartet, Modul abgeschlossen, Kurs abgeschlossen
  - Commerce/Kurse: Inaktivität (X Tage ohne Anmeldung)
- **Einplanen:** Commerce oder Kurse erkennt das Ereignis und ruft
  `scheduleMail({ key, productId, mailId, customerId, to, vars, sendAt, cancelGroups })` auf.
  - `key = <productId>:<mailId>:<customerId>` ist eindeutig: genau einmal pro Kunde und Mail, auch bei doppeltem
    Ereignis oder erneutem Cron-Lauf.
  - Die Bausteine werden erst beim Versand gelesen; Änderungen am Text wirken also auch auf schon geplante Mails.
  - Die Variablen werden beim Einplanen festgehalten.
- **Versand:** eigener Cron von emdash-smtp (alle 5 Minuten, Zeitgrenze wie in Commerce). Je Lauf verschickt er
  höchstens N Mails über eine SMTP-Sitzung.
  - Der Status geht von `geplant` über `wird gesendet` zu `versendet`, `abgebrochen` oder `fehlgeschlagen`.
  - Lag der Fehler sicher vor der Übergabe an den Mailserver, versucht der Cron es dreimal mit wachsendem Abstand,
    danach steht der Eintrag auf `fehlgeschlagen`. Bleibt unklar, ob die Mail ankam, steht er auf `pruefen`
    (ab 0.6.5).
  - Ein Eintrag, der beim Abbruch eines Laufs in `wird gesendet` hängt, wird nicht wiederholt, sondern zur
    Prüfung markiert. Lieber eine Mail zu wenig als zwei.
- **Abbruch:** `cancelMails({ group })`, z. B. `order:<id>` oder `subscription:<id>`. Commerce ruft das bei
  Erstattung, Widerruf und Kündigung auf, nicht emdash-smtp. Abgebrochene Einträge bleiben in der Übersicht
  sichtbar.
- **Übersicht „Geplant / Versendet“** im Admin von emdash-smtp: Filter nach Produkt, Mail und Status, einzelne
  Einträge abbrechen. Die Adresse sehen nur Admins. Im Log steht nie eine Adresse.
- **Datensparsamkeit:** Nach dem Versand wird die Adresse im Eintrag nach 90 Tagen gelöscht. ID, Version und Zeit
  bleiben.

### Werbung (§ 7 Abs. 3 UWG)

- Jede Produktmail ist markiert: **„Info zum Produkt“** oder **„Werbung“**. Der Editor erklärt den Unterschied
  in einem Satz.
- **Werbung** bekommt automatisch:
  - Abmeldelink und Hinweis „Du kannst dieser Nutzung jederzeit widersprechen, ohne dass dafür andere als die
    Übermittlungskosten nach den Basistarifen entstehen.“ (Sie-Form entsprechend)
  - die Kopfzeilen `List-Unsubscribe` und `List-Unsubscribe-Post` (Ein-Klick-Abmeldung, RFC 8058)
- **Widerspruchsliste** zentral in emdash-smtp für alle Plugins, gespeichert als SHA-256 der kleingeschriebenen
  Adresse.
  - An Adressen auf der Liste geht keine Werbemail; die Mail wird mit dem Status `widersprochen` übersprungen.
  - „Info zum Produkt“ und Bestellmails gehen weiter raus.
- **Abmelde-Route:** die erste öffentliche Route des Plugins. Sie nimmt einen signierten Link (HMAC aus
  `EMDASH_ENCRYPTION_KEY`, eigener Zweck in emdash-secrets), gibt nichts zurück außer „abgemeldet“ und ist
  rate-limitiert. Der Ausgabeschutz-Test aus 0.1 wird darum erweitert: Diese eine Route ist öffentlich, sonst
  keine.
- **Commerce:** Der Hinweis auf das Widerspruchsrecht steht beim Kauf im Checkout; die Bestandskundenausnahme
  verlangt ihn bei der Erhebung der Adresse. Werbemails nur für eigene, ähnliche Produkte; der Editor weist
  darauf hin. Die Texte prüft Dominik rechtlich, der Plan liefert nur die Technik.
- Die Bestellbestätigung mit Rechtstexten und Rechnung bleibt ein eigener Ablauf in Commerce. Sie ist nie
  zeitgesteuert und nie Werbung.

### EmDash-eigene Mails

- In `email:deliver` bei `source === "system"` die Art am Linkpfad erkennen und mit eigener Vorlage
  (`emdash.login-link`, `emdash.invite`, `emdash.signup`) und gesperrtem Link-Baustein neu rendern.
- Unbekannte Systemmail: Den Text von EmDash ins Layout einbetten (Absätze, Link als Button). Ist auch das nicht
  sicher möglich, geht die Mail unverändert raus.
- Der Token bleibt im Hook. Er wird weder gespeichert noch geloggt; die Vorschau nutzt einen Beispiellink.
- Canary-Test gegen den EmDash-Quelltext (Linkpfade, `SYSTEM_SOURCE`), wie der Ausgabeschutz-Test in 0.1. Ein
  EmDash-Update, das die Pfade ändert, fällt so im Test auf, nicht erst bei Kund:innen.

### MCP

- Werkzeuge:
  - `emails_list`
  - `emails_get`
  - `emails_update` (mit Revision)
  - `emails_reset`
  - `emails_preview` (Betreff, Vorschautext, Textversion und Warnungen; HTML nur auf Wunsch)
  - `emails_test`
  - `product_emails_get` und `product_emails_update` (Zusatz und eigene Produktmails; schreibt das Produktfeld
    über die Content-API, Fähigkeit `content:write`)
  - `scheduled_list`
- Alle Prüfungen laufen serverseitig in denselben Funktionen wie im Admin.
- `emails_test` schickt nur an die Adresse der angemeldeten Person (kein Versand an beliebige Adressen durch eine
  KI). Es gilt dasselbe Stundenlimit.

### Reihenfolge (Vorschlag)

1. **0.2.0** Layout, Renderer, Textversion, Manifeste, `sendTemplate`, Du/Sie, Tests und Sichtprüfung.
   Commerce stellt auf `sendTemplate` um (die Texte sind noch der Standard).
2. **0.2.1** Editor auf der Admin-Seite: Liste „E-Mails“, Bausteine, Platzhalter, Pflichtbausteine, Vorschau,
   Testmail, Versionen, Zurücksetzen.
3. **0.2.2** Feld-Widget „E-Mails“ am Produkt (Zusatz, eigene Bestellbestätigung) und EmDash-eigene Mails.
4. **0.2.3** MCP-Werkzeuge.
5. **0.3.0** Eigene Produktmails mit Auslösern, Warteschlange, Cron, Abbruch, Übersicht, Werbung mit Abmeldung
   und Widerspruchsliste. Auslöser in Commerce und Kurse; Abo-Auslöser erst mit dem Abrechnungskern (Commerce 0.8).

### Entscheidungen (17.12.2026)

- **Start:** erst, wenn Commerce 0.6 (Kundenmodus, Steuer) getaggt ist. Reihenfolge 0.2.0 bis 0.3.0 wie oben.
- **Registrierung** über `options` in `astro.config` (Manifeste als reine Daten), nicht über `getPluginSetting`.
- **Bausteine als eigenes JSON**, kein Portable Text. Der Editor soll trotzdem komfortabel sein:
  - Bausteine per Ziehen sortieren (mit Griff, zusätzlich Pfeiltasten und Knöpfe hoch/runter für Tastatur)
  - Platzhalter per Klick an der Schreibmarke einfügen (Chip im Text)
  - fett und Link über eine kleine Leiste und die üblichen Tastenkürzel
  - Gesperrte Pflichtbausteine lassen sich ebenfalls verschieben.
- **Rechte:**
  - Redakteur:innen (Rolle ≥ 40) dürfen Texte bearbeiten: Betreff, Vorschautext, Bausteine, Produktzusätze,
    eigene Produktmails, Vorschau, Testmail an die eigene Adresse, Versionen, Zurücksetzen.
  - Nur Admins (Rolle ≥ 50) dürfen Layout-Schalter, Absender und Zugangsdaten (wie 0.1), die
    Widerspruchsliste und die Markierung „Werbung“ / „Info zum Produkt“ ändern.
  - Eine neue Produktmail ohne Markierung durch einen Admin wird weder eingeplant noch verschickt. Der Editor
    zeigt sie als „wartet auf Freigabe“.
  - Gleiche Regeln in Routen und MCP, serverseitig geprüft. Der Ausgabeschutz-Test aus 0.1 wird um
    Rollenfälle (40 und 50) erweitert.
- **Sichtprüfung:** Sobald das Layout von 0.2.0 fertig ist, wird ein Testdienst für einen Monat gebucht. Danach
  nur bei Layout-Änderungen erneut (`layoutVersion` steigt). Vor der Buchung klären: Abdeckung Outlook klassisch,
  neues Outlook, Gmail App, Apple Mail, jeweils mit Dunkelmodus.
  Stand der Recherche am 17.12.2026, nur aus Drittquellen; Preise vor der Buchung auf der Anbieterseite prüfen:
  - Testi@ Pro: etwa 16 £ für 31 Tage, unbegrenzte Vorschauen, rund 130 Programme (empfohlen für diesen Zweck)
  - Email on Acid / Mailgun Inspect: ab 99 $ im Monat für 1.000 Vorschauen
  - Litmus: keine öffentlichen Preise mehr, berichtet ab etwa 500 $ im Monat
- **Warteschlange** zentral in emdash-smtp, nicht je Plugin.

### Stand 0.3.0 (17.12.2026)

- Umgesetzt in emdash-smtp: Auslöser-Registrierung, Feld `mails[]`, Freigabe Info/Werbung, Warteschlange mit
  Cron, Abbruch per Gruppe, Abmeldelink (signiert, Ein-Klick), Widerspruchsliste, Seite „Geplante Mails“, MCP.
- Geprüft in einer Kopie des Starters mit Test-Auslöser: Cron eingerichtet, Mail nach Gmail zugestellt
  (Posteingang, aktueller Text der veröffentlichten Version), Ein-Klick-Abmeldung und Link eingetragen, nur
  Prüfwert gespeichert, manipulierter Link 400.
- Offen:
  - Auslöser und `scheduleProductMails`/`cancelMails` in Commerce (und Kurse) einbauen, Sache der Commerce-Session.
  - Rechtliche Prüfung der Hinweistexte und des Ablaufs (siehe EINBAU, Datenschutz). GET auf den Abmeldelink
    meldet sofort ab, weil Plugins keine HTML-Seite ausliefern dürfen; Link-Scanner mancher Mailprogramme
    könnten so abmelden (Folge: weniger Werbung, nicht mehr).
  - Tag v0.3.0 am 18.12.2026 von Dominik freigegeben; die rechtliche Prüfung der Texte steht noch aus.

### Entscheidung 18.12.2026 (über die Commerce-Session, für Commerce 0.9.1)

- Werbemails nur an Kund:innen, bei deren Bestellung der Widerspruchshinweis nachweislich angezeigt wurde;
  Kund:innen von davor bekommen keine Werbung. Umgesetzt in 0.3.1 als `werbungErlaubt` je Vorgang (Standard
  false); Commerce speichert den Nachweis je Bestellung und setzt das Feld.
- Admin-Hinweis bei „Werbung“: nur ähnliche eigene Produkte (§ 7 Abs. 3 UWG), Abmeldelink in jeder Werbemail.
- Auslöser von Commerce: `commerce.purchase`, `commerce.subscription-renewed`, `commerce.subscription-ended`;
  Abbruchgruppen `order:<id>` und `subscription:<id>`. „Abgebrochen“ bleibt endgültig.

### 0.3.3 (18.12.2026, aus dem Ende-zu-Ende-Test der Koordination)

- Abmeldeseite: `Referrer-Policy: same-origin` (mit `no-referrer` 403 CSRF_REJECTED beim Knopf).
- Fußzeile: Land ausgeschrieben, Deutschland weggelassen.
- Geplante Mails: lesbarer Grund, „Erneut versuchen“ bei Fehlern in der Einrichtung; Warnung Werbung ohne
  Website-URL; Standardgruß mit Vorname.
- Dependabot-PR typescript 7 nicht mergen (Major-Sprung), nach dem Go-live neu bewerten.

### 0.4.0 (20.12.2026, UI-Pilot für alle Plugins)

- Ein Bereich „E-Mails“ mit Hash-Navigation, Kopfzeile mit Aktionen, Nachfrage bei ungespeicherten Änderungen.
- Tageszähler `stats` (Mail-ID, versendet/fehlgeschlagen, 400 Tage), Dashboard mit Status und Diagramm.
- Kursiv im Format; Unterstreichen offen (Entscheidung bei Dominik).
- Manifest-Feld `art`; Commerce und Kurse können es in ihren Manifesten nachtragen (Zuordnung über die ID
  greift bis dahin).
- `src/admin/ui/` als Vorlage für die Admin-Seiten der anderen Plugins (Präfix `eda-`, keine Plugin-Importe).
- Nachtrag nach Dominiks Ansicht (20.12.2026): Umschalter so breit wie der Inhalt, Gruppen zuklappbar,
  Unterkategorien im Shop (Feld `gruppe`, Tabelle `mail-groups.ts`), Navigation mit höchstens zwei Punkten unter
  der Linie (Regel im Leitfaden für alle Plugins).
- Tag erst nach Browser-Test der Koordination auf dem Test-Worker.

### 0.5.0 (20.12.2026, Leitfaden Version 2)

- Die sechs Muster aus § 11 als Bausteine: `MainAside`, `Button` mit Stufen, `PageHeader` mit Slots, klickbarer
  `Chip`, `InfoButton`, `ListToolbar` mit Hash-Helfer, `ListRow` mit Raster, `ListEmpty`, `ActionRow`/`ActionList`,
  `Card`. Commerce kopiert sie danach unverändert (Props vorab an die Koordination).
- Seitenspalte bricht am Container `eda` bei 1100 px um (Breite des Plugins, nicht des Fensters).
- Tests mit happy-dom (nur Dev-Abhängigkeit) für Tastatur und Fokus.
- Reihenfolge: Commit, Browser-Test der Koordination, Ansicht durch Dominik, dann Tag.

## 0.7.1

- [x] Zufallstest: Erkennung gegen die fertige Mail (`fremd-html.test.ts`)
- [x] Fokus nach Übernehmen und Verwerfen auf der Meldung
- [x] LICENSE mit dem richtigen Paketnamen
- Entschieden (28.12.2026): Ein wartender Vorschlag steht nicht unter „Zu erledigen“ im Dashboard, die Liste der Vorlagen reicht.

## 0.8.0

- [x] `sendTemplate` mit `werbung: true`: Abmeldelink und Kopfzeilen über dieselbe Funktion wie die Warteschlange (`adParts`),
  genau eine Adresse, kein `cc`, kein `fallback`, Widerspruchsliste direkt vor dem Versand
- [x] Exporte `unsubscribeLink` und `unsubscribeNotice`
- [x] Abmeldeseite mit `strict-origin`, Tests gegen EmDash 1.8.0 (statt 0.7.2)
- Grenze: Die Einwilligung prüft das aufrufende Plugin.

## 0.8.1

- [x] `MailTrigger.minTage`: kleinste Verzögerung je Auslöser, nur für die Eingabe; gespeicherte Mails mit weniger bleiben gültig
- [x] Kästchen mit langem Text (`.sm-check`), Rahmen der Felder in „Eigene Mails“
- [x] Badges: übrig gebliebene halbe CSS-Zeile gelöscht, `admin-css.test.ts` prüft das fertige CSS mit postcss
- [x] „Eigene Mails“ am Handy: aufgeklappte Mail bleibt in der Karte (375 und 320 px geprüft)
- [x] Liste „Geplant“: Button beim Status, feste Spalten, schmal als Blöcke untereinander, kein seitliches Schieben

## Bekannt (nicht in diesem Plugin)

- EmDash 1.7.0 und 1.8.0 schreiben selbst die Empfängeradresse ins Log: wenn der Versand scheitert
  (`packages/core/src/plugins/email.ts`, `[email:deliver] Provider … failed to send email to "<adresse>"`) und wenn
  ein `email:beforeSend`-Hook eine Mail abbricht (`[email] Email to "<adresse>" cancelled …`). emdash-smtp selbst
  loggt keine Adressen. Issue an emdash-cms ist entworfen (2026-12-17), Abschicken übernimmt Dominik.

## Später

- Nächste Version: `directionMarksIn` meldet auch U+200E, aber nur, wenn im selben Text hebräische oder arabische Zeichen
  stehen (Hinweis der Sicherheitsprüfung zu 0.6.5). Formulare und Firmendaten übernehmen `iban.ts` danach neu.
- OAuth (XOAUTH2) für Microsoft 365 und Google, falls Kund:innen das brauchen.
- Mail-Warteschlange mit Wiederholung für den Hook (bisher wiederholt nur Commerce selbst per Cron). Mit der
  Warteschlange aus 0.3 naheliegend.
- Folgemails nach X Tagen ohne Produktbezug (Onboarding nach Registrierung, Serien über mehrere Mails) auf
  Basis der Warteschlange aus 0.3.

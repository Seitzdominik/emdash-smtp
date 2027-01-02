# Changelog

## 0.8.4 (2027-01-02)

- **Vorschlag der KI ist leichter zu sehen:** Wartet einer, steht an „Vorlagen“ eine Zahl in Orange und im Dashboard unter
  „Zu erledigen“ der Eintrag „KI-Vorschlag wartet“ mit Mail, Anrede und Grund. „Ansehen“ öffnet genau diese Mail. Das kostet
  eine Abfrage je Aufruf der Seite „E-Mails“ und eine weitere, wenn etwas wartet.
- **Änderungen richtig gezählt:** Versionen und Protokoll nannten alle Bausteine als geändert, wenn ein KI-Programm deren
  Angaben nur in anderer Reihenfolge schrieb. Ältere Einträge behalten ihren Text.
- Speichert ein Mensch denselben Inhalt wie im Vorschlag, gilt der Vorschlag jetzt immer als erledigt.
- In der Karte „Versionen“ laufen lange E-Mail-Adressen nicht mehr unter die Buttons.
- Die Werkzeuge sind unverändert. Der KI-Zugriff muss nach dem Update nicht neu bestätigt werden.

## 0.8.3 (2027-01-02)

- **Feld „E-Mails“ am Produkt:** Die Zeile unter der Überschrift nennt jetzt auch die eigenen Mails.
- Die Werkzeuge sind unverändert. Der KI-Zugriff muss nach dem Update nicht neu bestätigt werden.

## 0.8.2 (2027-01-02)

- **Feld „E-Mails“ am Produkt:** Die Vorschau wird nur noch nach einer Änderung neu geladen. Seit 0.2.2 fragte die offene
  Karte etwa jede Sekunde neu an. Gespeicherte Daten waren nicht betroffen.
- Die Werkzeuge sind unverändert. Der KI-Zugriff muss nach dem Update nicht neu bestätigt werden.

## 0.8.1 (2027-01-02)

- **Eigene Mails am Produkt:** Auslöser können eine kleinste Verzögerung angeben (`minTage`). Neue Mails beginnen dann mit
  diesem Wert, das Feld nimmt nichts Kleineres an, und „sofort“ steht nirgends mehr. Beim Wechsel des Auslösers wird ein zu
  kleiner Wert angehoben. Ohne die Angabe bleibt alles wie bisher.
- Beim Tippen der Tage bleibt das Feld leer, wenn man es leert. Bisher sprang es sofort auf 0.
- Langer Text steht neben dem Kästchen statt darunter.
- „Titel“, „Auslöser“ und „Verzögerung in Tagen“ haben denselben Rahmen wie „Betreff“.
- Die Badges haben wieder ihre Form mit Punkt und Abstand, zum Beispiel „Wartet auf Freigabe“, der Status unter „Geplant“ und
  „aktiv“ bei den Versionen. Ein Test liest jetzt das fertige CSS und meldet halbe Zeilen.
- Am Handy ragt „Eigene Mails“ nicht mehr aus der Karte, wenn eine Mail aufgeklappt ist.
- Die Liste „Geplant“ passt immer in die Breite: „Erneut versuchen“ und „Abbrechen“ stehen beim Status, lange Texte brechen
  um. Auf schmalen Bildschirmen steht jede Mail als Block untereinander.
- In der Liste „Platzhalter“ brechen lange Namen und Beispielwerte um, zum Beispiel Links zu Karten.
- Die Werkzeuge sind unverändert. Der KI-Zugriff muss nach dem Update nicht neu bestätigt werden.

## 0.8.0 (2027-01-01)

- **Werbung direkt aus anderen Plugins:** `sendTemplate` mit `werbung: true` setzt Hinweis und Abmeldelink in die Fußzeile und
  die Kopfzeilen für die Abmeldung im Mailprogramm. Solche Mails gehen an genau eine Adresse, nie ohne Abmeldelink und nicht
  an Personen, die Werbung widersprochen haben. Ein Widerspruch kommt als eigenes Ergebnis zurück, nicht als Fehler. Andere
  Mails ändern sich nicht.
- Neu für andere Plugins: `unsubscribeLink` und `unsubscribeNotice`, zum Beispiel für einen Werbeabschnitt in einer Bestellmail.
- **Abmeldeseite (Vorlage):** `Referrer-Policy: strict-origin` statt `same-origin`, als Kopfzeile und als meta. Wer die Vorlage
  schon kopiert hat, ändert beide Stellen in der eigenen `src/pages/abmelden.astro` und trägt `/abmelden` in
  `PROTECTED_PREFIXES` der Website ein.
- Die Tests laufen gegen EmDash 1.8.0. Erlaubt bleibt EmDash ab 1.7.0.
- Die Werkzeuge sind unverändert. Der KI-Zugriff muss nach dem Update nicht neu bestätigt werden.

## 0.7.1 (2026-12-28)

- **Vorschlag der KI:** Nach „Übernehmen“ und „Verwerfen“ steht der Fokus auf der Meldung. Bisher ging er verloren, und mit der
  Tastatur fing man wieder oben auf der Seite an.
- Ein neuer Test vergleicht die Erkennung mit der fertigen Mail.
- In der LICENSE stand der Name eines anderen Pakets. Die Lizenz selbst (GPL-2.0-or-later) ist unverändert.
- Die Werkzeuge sind unverändert. Der KI-Zugriff muss nach dem Update nicht neu bestätigt werden.

## 0.7.0 (2026-12-28)

- **Vorschlag der KI:** Schreibt eine KI einen neuen fremden Link, ein fremdes Bild, eine neue E-Mail-Adresse oder
  Telefonnummer oder Kontodaten in eine Mail, gilt die Fassung erst, wenn du sie übernimmst. Bis dahin geht die bisherige Mail
  raus. In der Liste steht „KI-Vorschlag“, in der Mail zeigt eine Karte jede neue Adresse ganz, mit Vorschau, Verwerfen und
  Übernehmen. Alles andere, was die KI ändert, gilt weiter sofort.
- **Kontodaten durch die KI** werden damit zum Vorschlag. Bisher wurden sie abgelehnt. Die Karte zeigt, ob sie in deinen
  Firmendaten stehen.
- Übernehmen und Verwerfen geht nur im Admin, nie mit einem Token. Die Versionen zeigen, wer übernommen hat.
- Eine KI kann einen Entwurf mit so einer neuen Adresse nicht mehr als Testmail verschicken.
- **Vorübergehende Absage des Mailservers:** Bei der Testmail und als letzter Fehler in der Übersicht steht nicht mehr „Keine
  Verbindung“ und „Server und Port prüfen“, sondern dass der Server die Mail gerade nicht annimmt.
- **Die Werkzeuge haben sich geändert.** Der KI-Zugriff ist nach dem Update aus, bis ein Admin ihn unter Plugins neu bestätigt.

## 0.6.6 (2026-12-28)

- **Vorübergehende Absage des Mailservers:** Lehnt der Server eine Produktmail nach der Übertragung nur vorübergehend ab (zum
  Beispiel 451 oder 452), wird sie wieder bis zu dreimal versucht. In 0.6.5 stand sie sofort auf „fehlgeschlagen“.
  Endgültige Absagen (5xx) werden weiter nicht wiederholt.
- Dasselbe gilt, wenn der Server schon beim Verbindungsaufbau ablehnt (zum Beispiel 421, zu viele Verbindungen).
- Die Werkzeuge sind unverändert. Der KI-Zugriff muss nach dem Update nicht neu bestätigt werden.

## 0.6.5 (2026-12-28)

- **Produktmails gehen nicht mehr doppelt raus.** Bestätigte der Mailserver den Empfang zu spät, wurde dieselbe Mail bis zu
  dreimal verschickt. Automatisch wiederholt wird jetzt nur noch, was sicher nicht beim Mailserver war. Ist unklar, ob die
  Mail ankam, steht sie unter „Geplant“ auf „Prüfen“. Für andere Plugins: `SmtpError` hat dafür das Feld `handover`.
- **Adressen mit Apostroph** (o'neil@example.com) werden beschrieben. Bisher lehnte der Versand sie ab. Einplanen und Versand
  prüfen Adressen jetzt gleich.
- **Bankverbindungen durch die KI:** Die Sperre erkennt eine IBAN auch mit weiteren ähnlich aussehenden Zeichen, mit
  O statt 0 und mit Wörtern dazwischen, dazu Kontonummer mit Bankleitzahl. Texte wie „vom 18.12.2026“ oder
  „Euro 39 sichern“ gelten nicht mehr als IBAN.
- **Unsichtbare Zeichen für die Schreibrichtung** (z. B. U+202E) darf eine KI nicht mehr in Mails schreiben. Damit lassen sich
  Texte und Links anders anzeigen, als sie gespeichert sind.
- **Antwort des Mailservers bei Testmails** sehen nur noch Admins. Redaktion und KI bekommen die verständliche Meldung.
- **Seitenkopf für andere Plugins:** Der Hauptbutton kann einen Pfeil mit Menü haben (`primary.menu`, `primary.menuLabel`).
- Nach dem Schließen eines Dialogs, der aus einem Menü geöffnet wurde, steht der Fokus wieder auf dem Menü-Button.
- Die Werkzeuge sind unverändert. Der KI-Zugriff muss nach dem Update nicht neu bestätigt werden.

## 0.6.4 (2026-12-27)

- **Fehler 500 bei gleichzeitigen Aufrufen behoben.** Warteschlange und Tageszähler merkten sich beim Aufruf aus anderen
  Plugins die Datenbank-Sitzung der ersten Anfrage. Nutzte eine andere Anfrage sie mit, konnte der Worker mit
  „different request context“ abbrechen. Jetzt holt jeder Aufruf seine eigene Sitzung.
- Die Tests laufen gegen EmDash 1.7.0, die Version der Websites. Erlaubt bleibt EmDash ab 1.7.0.
- Die Werkzeuge sind unverändert. Der KI-Zugriff muss nach dem Update nicht neu bestätigt werden.

## 0.6.3 (2026-12-27)

- Die Gruppe „Verträge (Firmen)“ in der Mail-Liste heißt jetzt „Verträge“, weil diese Mails auch an Privatpersonen gehen.
- Acht neuere Mails des Shops standen in der Liste unter „Weitere“ und haben jetzt eine Gruppe: drei unter „Verträge“, fünf
  unter „Allgemein“. Vertragsbestätigung (Privatperson), Vertragsende nach Widerruf und Teilerstattung haben ein passendes
  Symbol. Vorlagen, eigene Fassungen und der Versand ändern sich nicht.
- Die Werkzeuge sind unverändert. Der KI-Zugriff muss nach dem Update nicht neu bestätigt werden.

## 0.6.2 (2026-12-27)

- **Kundendaten aus der Warteschlange löschen** (`forgetRecipient()` in `emdash-smtp/server`): leert Adresse und Werte einer
  Person in jedem Status und bricht geplante Mails ab. „Erneut senden“ geht danach nicht mehr. Bisher blieben Adresse und
  Vorname nach einer Löschung im Shop bis zu 90 Tage stehen.
- **Auskunft** (`exportRecipient()`): alle geplanten und versendeten Produktmails einer Person, ohne Einmal-Links.
- Der Versandlauf prüft direkt vor dem Senden, ob die Daten inzwischen gelöscht wurden.
- Die Sperre für neue Bankverbindungen erkennt eine IBAN jetzt auch mit ähnlich aussehenden kyrillischen oder griechischen
  Buchstaben und mit Ziffern anderer Schriften, zum Beispiel arabischen.
- `ibansIn()` (ein Text) und `ibansOf()` (ganze Mail-Inhalte und das Produktfeld „E-Mails“) sind jetzt für andere Plugins verfügbar. Einbau: [EINBAU.md](EINBAU.md).

## 0.6.1 (2026-12-27)

- **Eine KI kann keine neue Bankverbindung in eine Mail schreiben.** Enthält ihre Änderung eine IBAN mit gültiger Prüfsumme,
  wird sie ganz abgelehnt. Das gilt für alle Felder und Bausteine, auch mit Leerzeichen oder Punkten dazwischen und beim
  Wiederherstellen einer alten Version. Eine IBAN, die schon in der aktuellen Fassung steht, darf bleiben. Im Admin ändert sich nichts.
- **„von KI“ im Admin:** Liste, Editor, Versionen und Protokoll zeigen, welche Fassung eine KI gespeichert hat. Bisher stand
  dort nur die Person, deren Token sie nutzt. Fassungen von vor 0.6.1 sind nicht gekennzeichnet.
- README und EINBAU: Token für die KI nie mit dem Bereich `admin` anlegen.
- Die Werkzeuge sind unverändert. Wer von 0.6.0 kommt, muss den KI-Zugriff nicht neu bestätigen.

## 0.6.0 (2026-12-27)

- **Nach dem Update den KI-Zugriff neu bestätigen:** Die Werkzeuge haben sich geändert, EmDash schaltet den Zugriff dann ab.
  Einschalten unter Plugins → SMTP-Versand → Agent access.
- **Schalter „KI darf Kundendaten lesen“** unter Einstellungen → KI-Zugriff, Vorgabe aus. Aus: `scheduled_list` liefert nur
  noch die Anzahl je Status, keine einzelnen Einträge mehr. An: einzelne Einträge mit Bestellung, höchstens 50 je Seite, für
  Admins auch mit E-Mail-Adresse.
- **Neues Werkzeug `sending_overview`**: Versand und Fehler in Zahlen, je Tag und je Mail, dazu der Stand der Warteschlange.
- **Sperre für Tokens:** Ein Token erreicht nur noch Routen, hinter denen ein Werkzeug steht. Zugangsdaten, Freigaben,
  Abmeldungen, Layout, Protokoll und das Abbrechen oder Wiederholen von Mails gehen nur im Admin nach der Anmeldung, auch mit
  einem Admin-Token. Eigene Skripte mit Token auf Admin-Routen funktionieren damit nicht mehr.
- Werkzeuge zeigen nicht mehr, wer einen Mail-Text geändert oder eine Mail abgebrochen hat. Bisher stand dort die
  E-Mail-Adresse der Person aus dem Team.
- **Mails durch die KI gestalten:** `emails_get` und `product_emails_info` beschreiben unter `aufbau` jeden Baustein mit
  Feldern, Pflichtangaben und Beispiel, aus derselben Tabelle wie die Prüfung (`src/templates/aufbau.ts`). Die Beschreibung
  von `emails_update` nannte für Pflichtbausteine das falsche Feld (`name` statt `id`).
- **Bilder aus der Medienbibliothek:** Der Pfad `/_emdash/api/media/file/…` gilt jetzt als Bildadresse, auch beim Vorschaubild
  eines Videos. Beim Speichern kommt die Adresse der Website davor, im Produktfeld erst beim Versand. Andere Adressen ohne
  `https://` bleiben gesperrt.
- **Info-Buttons und „…“-Menüs am Handy** machen die Seite nicht mehr breiter, wenn sie mittig oder rechts stehen. Gemeinsame
  Admin-Vorlage, `Popover` in `src/admin/ui/controls.tsx`, auch für Commerce, Kurse, Forms und Firmendaten.

## 0.5.13 (2026-12-24)

- **Widerspruch nach neuer Einwilligung aufheben** (`liftOptout()` in `emdash-smtp/server`): Willigt jemand nach einem
  Widerspruch nachweislich neu in Werbung ein, kann zum Beispiel der Shop den alten Widerspruch aufheben. Ein gleichzeitiger
  oder späterer Widerspruch gilt immer weiter.
- **Geplante Werbung stoppen** (`stopAdMails()`): für eine Adresse, auf Wunsch nur in einer Gruppe wie `order:<id>`. Mails, die
  als „Info zum Produkt“ freigegeben sind, gehen weiter raus.
- Der Versandlauf prüft Werbeerlaubnis und Widerspruch jetzt direkt vor dem Senden noch einmal. Bisher ging eine Werbemail noch
  raus, wenn der Widerspruch kam, während der Lauf sie schon bearbeitete.
- Ruft jemand nach einem bestätigten Widerspruch noch einmal den Abmeldelink auf, merkt sich der Eintrag diesen Zeitpunkt.
  Für Besucher:innen ändert sich beim Abmelden nichts. Einbau: [EINBAU.md](EINBAU.md).
- **Abmeldeseite**: „E-Mail“ bricht nicht mehr mitten im Wort um. Wer `abmelden.astro` schon kopiert hat, übernimmt die Klasse
  `wort` von Hand oder kopiert die Vorlage neu.

## 0.5.12 (2026-12-23)

- **Abmeldung von Werbung**: Abmeldeseite, Textantwort und Admin-Bereich versprechen nur noch, was die Abmeldung leistet:
  Über diese Website geht keine Werbung mehr an die Adresse. Einen Newsletter über einen anderen Dienst wie Brevo meldet
  man getrennt ab.
- Der Hinweis, welche Mails weiter kommen, passt jetzt auch auf Websites ohne Shop: „Mails ohne Werbung kommen weiterhin,
  zum Beispiel Bestätigungen und Antworten auf Anfragen.“
- **Widersprüche für andere Plugins** (`emdash-smtp/server`): `listOptouts()` liefert neue Widersprüche der Reihe nach,
  `optoutAt()` den letzten Widerspruch einer Adresse, `optoutHash()` den Prüfwert zum Vergleichen und `unsubscribePage()` die
  eingestellte Abmeldeseite. Damit kann zum Beispiel der Shop sie an Brevo weitergeben. Einbau und Datenschutz:
  [EINBAU.md](EINBAU.md).
- **Zweiter Widerspruch zählt:** Steht eine Adresse schon auf der Liste, bekommt der Eintrag jetzt den neuen Zeitpunkt, der
  erste bleibt gespeichert. Der bloße Aufruf eines Abmeldelinks ersetzt keinen bestätigten Widerspruch. Im Admin lässt sich
  eine schon gelistete Adresse erneut eintragen.
- Wer `abmelden.astro` schon kopiert hat, übernimmt die Texte von Hand oder kopiert die Vorlage neu.
- **Gemeinsame Admin-Vorlage** (`controls.tsx`, `styles.ts`, `index.ts` in `src/admin/ui`), auch für Commerce, Kurse, Forms
  und Firmendaten: `CopyButton` meldet „Kopiert“ nur noch, wenn der Browser das Kopieren bestätigt. Sonst öffnet sich ein
  kleines Fenster mit dem markierten Text zum Selbstkopieren, ohne dass sich etwas auf der Seite verschiebt. Kopieren ohne
  Clipboard-API klappt jetzt auch in Dialogen. Neu als Helfer: `copyText(text)`, liefert `true` nur bei Erfolg.

## 0.5.11 (2026-12-23)

- **Buttons in Outlook im Dunkelmodus**: Outlook 2021, Outlook 2024 und Microsoft 365 für Windows zeigten dunkle Schrift auf
  blauen und helle Schrift auf gelben Buttons, beides kaum lesbar. Jetzt passen Schrift und Fläche zusammen.
- In Outlook für Windows haben Buttons dafür eckige statt runder Ecken, wie dort auch Karten und Hinweisboxen. Sie sind so
  breit wie ihr Text, und der Link füllt weiterhin den ganzen Button, nicht nur die Schrift.
- Bekannt: In der Gmail-App auf Android bleibt die Buttonschrift bei hellen Markenfarben wie Gelb im Dunkelmodus schlecht
  lesbar, siehe [EINBAU.md](EINBAU.md#7-mails-aus-vorlagen-ab-02).
- Layout-Version `layout-4`, mit Mustermails in 22 Ansichten geprüft (Outlook 2016 bis 2024, Microsoft 365, Outlook.com, Gmail,
  Apple Mail, iPhone, GMX, Web.de, T-Online).

## 0.5.10 (2026-12-23)

- **Buttons in T-Online**: Im Webmail von T-Online fehlte bisher jeder Button, auch in Mails mit Anmeldelink; an seiner
  Stelle war nur eine Lücke. Betroffen sind alle Versionen seit 0.2.0. Jetzt erscheint der Button auch dort.
- **Mails am Handy**: Lange E-Mail-Adressen und Links brechen um. Bisher konnten sie die Mail breiter machen als den
  Bildschirm. Normale Wörter werden dabei nicht zerteilt, auch nicht neben Beträgen in Bestell- und Vertragsübersichten.
- **Beträge in Mails**: Zahl und € (auch %, EUR, CHF) stehen immer in derselben Zeile. Zusätze wie „zzgl. USt. monatlich“
  dürfen am Handy in die nächste Zeile, bisher machten sie die Mail zu breit.
- Bekannt: Yahoo, GMX und Web.de unterstützen `word-break` laut caniemail.com nicht oder nur teilweise. Sehr lange Links
  in Schritten, Videotiteln und Übersichten mit Beträgen können die Mail dort weiter breiter machen.
- Layout-Version `layout-3`, mit Mustermails in 18 Mailprogrammen geprüft (Outlook, Outlook.com, Gmail, Apple Mail, iPhone,
  GMX, Web.de, T-Online).
- **Gemeinsame Admin-Vorlage** (`src/admin/ui/shell.tsx`), auch für Commerce, Kurse, Forms und Firmendaten: Mehrzeilige
  Felder bleiben beim Zurückspringen mit Umschalt+Tab nicht mehr unter der festen Kopfzeile stehen.

## 0.5.9 (2026-12-23)

Gemeinsame Admin-Vorlage (`src/admin/ui`), auch für Commerce, Kurse, Forms und Firmendaten:

- **Oberfläche verrutscht nicht mehr**: Auf langen Seiten konnten Kopfzeile und Seitenleiste von EmDash aus dem Bild
  rutschen, sobald ein Feld weit unten den Fokus bekam. Die Plugin-Seite (`.eda`) ist jetzt selbst Bezugsrahmen für
  die unsichtbaren Texte für Screenreader.
- **Info-Fenster und Menüs** bleiben auch schmal und in der rechten Spalte ganz im Bild und werden in Cards nicht mehr
  abgeschnitten.
- **Schmale Ansicht**: Die Zusammenfassung im Card-Kopf und der Untertitel einer Listenzeile brechen um, statt
  abgeschnitten zu werden.
- **Gruppe als Card**: Die Anzahl steht mit Abstand neben dem Titel.
- **Klickzeilen** (`ActionList`, `ActionRow`, `StatusList`): Mit `toneLabel` lässt sich einstellen, was Screenreader
  vor dem Titel vorlesen. Ohne Angabe bleibt es wie bisher, bei Fehlern also „Blockiert den Betrieb“.
- **Neu**: Schalter (`Switch`), Tab-Leiste (`TabBar`, neue Datei `tabs.tsx`) und die Symbole `building` und `euro`.
- **Zähler** (`eda-badge`) ist auch im dunklen Modus gut lesbar.

Mail-Admin:

- **Dashboard**: Die Tabelle „Häufigste Mails“ macht die Seite auf sehr schmalen Handys nicht mehr breiter.

## 0.5.8 (2026-12-23)

Gemeinsame Admin-Vorlage (`src/admin/ui`), auch für Commerce, Kurse und Forms:

- **Listenzeile** (`ListRow`): `eyebrow` ist jetzt einfache graue Schrift direkt über dem Titel statt einer eigenen
  Zeile mit Abstand, und gehört zum Namen des Links. Neu: `hints` (Hinweise unter dem Titel mit gelbem, rotem,
  grünem oder grauem Punkt), `image` (Bild statt Symbol) und `iconSize="lg"` (48 px). Zeilen ohne diese Angaben sehen aus wie bisher.
- **Etiketten** (`Chip`), aktive Filter, gedrückte Buttons und Link-Buttons sind in Hell und Dunkel besser lesbar (Kontrast mindestens 4,5:1).
- **Rechte Spalte** (`MainAside`) klebt auf derselben Höhe wie das Bereichsmenü links.
- **Fokus unter der Kopfzeile**: Felder und Buttons, die per Tastatur oder Skript den Fokus bekommen, und angesprungene
  Gruppen verschwinden nicht mehr hinter der festen Kopfzeile. Der Rahmen (`AdminShell`) misst ihre Höhe
  (`--eda-head-h`), weil sie am Handy umbricht. Bei Eingabefeldern bleibt auch der Feldname darüber sichtbar.
  Am Handy gilt das auch für die umgebrochene Bereichsnavigation.
- **Bereichsmenü** und rechte Spalte kleben auch dann unter der Kopfzeile, wenn diese auf mittlerer Breite umbricht.

Mail-Admin:

- Ein **neuer Bereich** beginnt wieder oben. Bisher blieb die Scrollposition des vorigen Bereichs stehen, weil im
  EmDash-Admin nicht das Fenster scrollt.
- **Versand**: „Speichern“ mit Fehlern führt zum ersten fehlerhaften Feld; Hinweis und Fehler gehören jetzt auch für
  Screenreader zum Feld.
- **Vorlagen-Editor**: Beim Fokus auf einen Text bleiben Formatleiste und Bausteintitel sichtbar.

## 0.5.7 (2026-12-21)

Schlüsselwechsel wie in EmDash (Sicherheitsprüfung SE-1), mit emdash-secrets 0.2.0.

- `EMDASH_ENCRYPTION_KEY` darf eine Komma-Liste sein: der erste Schlüssel verschlüsselt und signiert, alle lesen
  bzw. prüfen. Das SMTP-Passwort bleibt lesbar, solange sein Schlüssel in der Liste steht; es wird nie still neu
  verschlüsselt, erst beim Neueintragen.
- **Abmeldelinks** in schon verschickten Werbemails bleiben nach dem Wechsel gültig, solange der alte Schlüssel in
  der Liste steht (auch Links aus einer schon früher gesetzten Liste). Einzelschlüssel: Signatur wie bisher.
- Dashboard (Admins): rot bei ungültiger Liste; gelb bei zu kurzem Schlüssel („bitte rotieren“), bei einem Schlüssel
  nicht im Format `emdash_enc_v1_…` und wenn das SMTP-Passwort noch mit einem alten Schlüssel verschlüsselt ist.
  Der Versand-Bereich zeigt den Hinweis am Passwortfeld.
- EINBAU: Ablauf für den Schlüsselwechsel statt „nie wechseln“.
- Abhängigkeit `emdash-secrets` auf `#v0.2.0`.

Navigation im Admin:

- Ein Klick auf den **aktiven Bereich** führt zu seiner Übersicht: aus einer offenen Vorlage zurück zur Liste, bei
  gesetzter Suche oder Filtern zur ganzen Liste. Steht man schon dort, lädt nichts neu.
- **„E-Mails“ in der Seitenleiste von EmDash** öffnet das Dashboard, auch wenn die Seite schon offen ist.
- Bei ungespeicherten Änderungen kommt in beiden Fällen die Rückfrage.
- Rahmen `src/admin/ui/shell.tsx` ist jetzt die gemeinsame Fassung mit emdash-commerce und emdash-forms:
  `onNavigate(id, { discarded })` kommt auch für den aktiven Bereich.

## 0.5.6 (2026-12-20) – Sicherheit

Behebt einen Fehler, über den Redakteur:innen Einmal-Links (z. B. den Anmeldelink eines Admins) an einen fremden
Server leiten konnten, etwa mit einem Bild `https://angreifer.example/p.gif?u={link.url}` in der Anmeldemail.

- **Bild- und Medienadressen ohne Platzhalter** (`image.src`, `video.thumbnail`): nur feste `https://`-Adressen.
  Der Renderer setzt dort auch keine Platzhalter mehr ein.
- **Geheime Variablen**: neues optionales Feld `secret: true` an `MailVariable` für Werte mit Token oder Einmal-Link.
  Sie sind nur als ganze Adresse eines Buttons oder Links erlaubt (genau `{name}`), nicht im Text, nicht im Betreff,
  nicht mit Text davor oder dahinter. `link.url` der EmDash-Mails ist gekennzeichnet. Manifeste ohne das Feld
  funktionieren weiter; Commerce, Kurse und Forms kennzeichnen ihre Links selbst.
- **Andere Platzhalter in Links** nur als ganze Adresse oder hinter der eigenen Website (`{seite.url}/…`).
  `https://fremd.example/{bestellung.nummer}` wird abgelehnt.
- **EmDash-Mails (`emdash.*`) nur durch Admins**: Speichern, Zurücksetzen und Wiederherstellen eigener Fassungen
  verlangen Rolle 50, im Admin und im MCP-Werkzeug `emails_update`. Sonst 403. Der Editor zeigt die Mail für
  Redakteur:innen nur zum Lesen.
- **Gespeicherte Fassungen** werden beim Laden und vor jedem Versand nach den neuen Regeln geprüft. Eine ungültige
  geht nie raus, stattdessen der Standardtext. Das Dashboard zeigt unter „Zu erledigen“ je Fassung einen Hinweis mit
  Link zur Vorlage.
- Mustermail: Bild und Video zeigen das Logo als feste Adresse statt `{muster.bild}`.

Weitere Punkte aus der Sicherheitsprüfung:

- **Kein STARTTLS-Downgrade (S-2):** Auf Port 587 bricht der Versand ab, wenn der Server kein STARTTLS anbietet;
  `AUTH` geht nie unverschlüsselt raus. Nach STARTTLS gelten nur die Fähigkeiten aus dem neuen EHLO. Umgesetzt ohne
  Fork: Das Plugin baut die Sitzung selbst auf (statt `WorkerMailer.connect()`), `worker-mailer` ist exakt auf
  1.3.1 gepinnt, ein Canary-Test prüft dessen Innenleben. Port 465 heißt im Formular „empfohlen“.
- **Passwort bei neuem Server oder Benutzer neu eintragen (S-3):** Das gespeicherte Passwort wird nicht mehr für
  einen anderen Server oder Benutzer umgeschlüsselt. Das Formular weist darauf hin. Nur den Port ändern geht weiter.
- **Abmelde-Route (S-4):** Zuerst wird das Token geprüft (ohne Datenbank), erst dann gezählt. Ungültige Aufrufe
  schreiben nichts. Der Cron löscht abgelaufene Zähler.
- **Keine Empfängeradressen im Log (S-5):** Der Logger von `worker-mailer` ist stumm (`LogLevel.NONE`).

## 0.5.5 (2026-12-20)

- Der Bereich **„E-Mails“ heißt jetzt „Vorlagen“**. Geändert sind Reiter, Seitentitel und Pfad
  („E-Mails › Vorlagen › Shop › Bestellbestätigung“; „Vorlagen“ führt zur Liste), außerdem Suche („Vorlage suchen“),
  Anzahl, leere Zustände, Abkürzung im Dashboard, Hinweis in den Einstellungen und die Doku.
- Der Eintrag in der Seitenleiste und der Name des Plugins bleiben „E-Mails“, ebenso das Produktfeld „E-Mails“.
- Der Hash bleibt `#bereich=mails` bzw. `#mail=<id>&anrede=…`. Links aus Commerce und anderen Plugins funktionieren
  ohne Weiterleitung.

## 0.5.4 (2026-12-20)

- **`ListGroup` als Card** (`variant="card"`, für Detailseiten):
  - Der Abschnitt ist eine Card, die Überschrift steht darin in normaler Schreibweise, 14 px halbfett, mit Pfeil.
  - `summary` steht rechts in derselben Zeile: gedämpft, 13 px, einzeilig mit „…“.
  - Zwischen Kopf und Inhalt gibt es keine Linie. Zugeklappt bleibt nur die Kopfzeile.
  - Die ganze Kopfzeile ist der Knopf, mit aria-expanded und aria-controls. Die Zusammenfassung gehört zum Namen
    („Positionen, 1 Position · 29,00 €“). Der Fokusring liegt auf der Kopfzeile.
  - Inhalt: Zeilen ohne zweite Card, mit `plain` beliebiger Inhalt mit Innenabstand.
- **`ListGroupStack`**: mehrere Card-Gruppen untereinander, 8 px Abstand.
- **`LabeledField` mit `info`**: Info-Knopf (i) direkt hinter der Beschriftung, ein eigener Knopf „Mehr zu
  <Beschriftung>“ mit Popover wie überall. Er gehört nicht zum Namen des Felds; aria-describedby bleibt der Hinweis.
- **`ListRow` mit `eyebrow`**: kleine Zeile über dem Titel für Badges (z. B. „Kurs“, „Leistungsart fehlt“). Sie
  steht außerhalb des Links bzw. Knopfs der Zeile, damit die Badges nicht zum Link-Namen gehören. Screenreader lesen
  sie vor der Zeile, ein Klick darauf öffnet trotzdem die Zeile. Ohne `eyebrow` bleibt alles wie bisher.
- Die bisherige Gruppe bleibt Standard und ist unverändert. Seiten im Mail-Plugin nutzen die Card-Gruppe nicht, es
  gibt hier keine passende Detailseite.

## 0.5.3 (2026-12-20)

Zwei Wünsche von Dominik, nur Optik.

- **Textbausteine im Editor**: kein blauer Fokusrahmen mehr. Bisher lagen zwei Rahmen übereinander, einer um den
  Baustein und einer um die Eingabefläche (allgemeiner Fokus-Stil auf dem contenteditable). Sichtbar bleibt nur die
  Randfarbe des Bausteins. Knöpfe und andere Bedienelemente behalten den Tastatur-Fokus.
- **Gruppen-Überschrift** in Listen (z. B. „DEZEMBER 2026 13“): ohne Linie darunter. Der Abstand zur Gruppe ist
  etwas kleiner, zwischen den Gruppen bleibt er.

## 0.5.2 (2026-12-20)

Nachträge aus der Abnahme von emdash-forms 0.1.

- **Empfänger** in Mail-Liste und Editor kommen aus einer Stelle (`recipientLabel()` in `templates/types.ts`):
  - neu ist `betreiber` („an die Betreiber:in“);
  - unbekannte Schlüssel werden lesbar statt roh gezeigt („projekt_team“ → „an Projekt Team“).
- **Textfassung von Listen** (Baustein `items`): ohne Betrags-Spalte steht jetzt „Label: Wert“, etwa bei Frage und
  Antwort eines Formulars (bisher „Label (Wert)“). Positionen mit Betrag bleiben „Label (Detail): Betrag“, die Mails
  von Commerce ändern sich also nicht.
- **Diagramm**: Die Beschriftung unter den Balken bleibt in der Card, auch bei 30 Balken in schmalen Spalten.
- **Icon** `form` für Formulare.

## 0.5.1 (2026-12-20)

- **`mailAnrede()`** in `emdash-smtp/server`: liefert die unter E-Mails › Einstellungen gewählte Anrede (`"du"` oder
  `"sie"`), damit andere Plugins (z. B. emdash-forms) ihre Texte gleich anreden. Ohne Einstellung, bei ungültigem
  Wert oder ohne EmDash-Laufzeit `"du"`. Bisher ging das nur über den internen Schlüssel `templates`.
- Sonst keine Änderungen, auch nicht an der Oberfläche.

## 0.5.0 (2026-12-20)

Die sechs Muster des UI-Leitfadens (Version 2, § 11) als Bausteine in `src/admin/ui/`. Commerce übernimmt sie
danach unverändert. Das Mail-Plugin stellt selbst auf sie um.

**Neue bzw. geänderte Bausteine**

- **`MainAside`** (§ 11.1): Hauptteil und Seitenspalte im Verhältnis 3:1. Die Seitenspalte ist mindestens 260 px
  breit und sticky unter der Kopfzeile. Ist das Plugin schmaler als etwa 1100 px (Container `eda`), rutscht sie
  unter den Hauptteil. Mit `asideWidth` bekommt sie eine eigene Breite (Mail-Vorschau), mit `scroll` wird sie
  höchstens fensterhoch und scrollt selbst.
- **`Button`** mit festen Stufen (§ 11.3): `primary` und `danger` gefüllt, `secondary` als Outline (Standard), `link`
  nur für Verweise, `icon` als Outline mit Pflicht-`label` (wird aria-label und Tooltip). Mit `href` entsteht ein
  Link. `busy` sperrt den Knopf und setzt aria-busy. `buttonClass()` liefert die Klassen für eigene Elemente.
  Reine Textknöpfe und `eda-btn--ghost` gibt es nicht mehr. `eda-btn--danger` ist jetzt rot gefüllt (bisher
  `--danger-solid`). Die Format-Leiste im Texteditor hat eigene Knöpfe ohne Rahmen.
- **`PageHeader` mit Aktions-Slots** (§ 11.2): `primary` (mit `tone: "danger"` rot), bis zu zwei `secondary`, `menu`
  („…“) und `extra` (z. B. ein Schalter Test | Live). Weitere sekundäre Aktionen wandern vorne ins Menü. Die
  Aktionen können Formulare absenden (`type`, `form`). Das freie `actions` entfällt.
- **`Chip` klickbar** (§ 11.2): mit `onClick` ein Knopf, mit `href` ein Link, mit Pfeil und sichtbarem Fokus. Mit
  `label` steht das Ziel im Tooltip und für Screenreader.
- **`InfoButton`** (§ 11.4): i im Kreis, öffnet ein Popover. Per Tastatur erreichbar: Der Fokus springt ins
  Popover, Escape und Klick daneben schließen, danach kehrt der Fokus zum Knopf zurück. Der Knopf hat
  aria-expanded und aria-controls. `Card` und `SectionHead` haben dafür `info`. Geprüft unter dem
  Tailwind-Preflight.
- **`ListToolbar`** (§ 11.5): Suche, Filter-Chips (Umschalter oder Auswahlmenü, mit × entfernbar), Sortierung und
  Anzahl. `useListHash`, `readListState` und `writeListState` halten Suche, Filter und Sortierung im Hash (`q`,
  `sort`, `f-<key>`, optional mit Präfix). Andere Teile des Hashs bleiben dabei stehen. Ungültige Werte werden
  verworfen.
- **`ListRow`** mit festem Raster: 12 px oben und unten, 16 px seitlich, Mindesthöhe 56 px. Weitere Spalten kommen
  über `cells`, das Spalten-Template über `columns` an `ListGroup`, `ListSubgroup`, `ListCard` oder der Zeile
  selbst. Am Ende steht ein Stift oder (`end="open"`) ein Pfeil. Die Zeile kann auch ein Link sein. Die
  Gruppenüberschrift steht bündig zur ersten Spalte. Neu ist `ListEmpty` für den leeren Zustand: ein Satz und
  optional ein Knopf.
- **`ActionRow` und `ActionList`** (§ 11.6): Klickzeile mit Icon in Art und Farbe, einem Satz, einer grauen
  Meta-Zeile und Pfeil. Die ganze Zeile ist ein Knopf bzw. Link, ohne Knöpfe darin. Dazu `Progress` (z. B.
  „Bereit für den Livebetrieb 9/16“) und `sortByTone` (rot vor gelb). `StatusList` baut darauf auf.
- **`Card`** mit Titelleiste: Titel mit Info-Knopf, höchstens ein Satz darunter, Aktionen rechts. Die Card kann
  auch ein `<form>` sein.
- **`StatGrid`** lässt keine Kachel allein in der letzten Zeile: Bis 4 Kacheln gibt es genau so viele gleich breite
  Spalten. Bei wenig Platz (Container unter 600 px) werden aus 4 zwei Spalten (2×2), aus 3 eine. Ab 5 Kacheln
  füllt das Raster automatisch auf. Die Klasse liefert `statGridClass(anzahl)`.
- Icons `search` und `arrowRight`. Popover vergeben `aria-controls` und können den Fokus aufs Fenster selbst legen.

**Mail-Plugin**

- Dashboard mit Seitenspalte: links Zahlen, Grafik und Abkürzungen, rechts „Zu erledigen“ (rot vor gelb, jede
  Zeile führt zur Lösung) mit „Bereit für den Versand“ (Versand eingerichtet, in EmDash gewählt, Testmail
  erfolgreich).
- „Versand aktiv“ in der Kopfzeile ist für Admins klickbar und führt zu Versand.
- E-Mails mit Werkzeugleiste: Suche sowie Chips für Herkunft und „angepasst“, alles im Hash. Lesezeichen und
  Neuladen behalten die Filter. Der leere Zustand hat „Filter zurücksetzen“.
- Geplant: Status-Filter als Chip (im Hash) statt eigener Knopfleiste.
- Einstellungen, Versand, Geplant und Protokoll: Cards in voller Breite, Aktionen in der Kopfzeile bzw. in der
  Titelleiste der Card. „Zugangsdaten im Admin entfernen“ steht im Menü der Kopfzeile. Die doppelte „Testmail
  senden“ oben entfällt.
- Lange Erklärungen stehen hinter Info-Knöpfen, unter Überschriften höchstens ein Satz.
- Editor: Die Vorschau ist die Seitenspalte (`MainAside`). Speichern ist primär, Verwerfen und Testmail sind
  sekundär, der Rest steht im Menü.
- Alle Knöpfe folgen den Stufen.
- Behoben: Bei Versand lag der Bestätigungsdialog im Formular der Zugangsdaten (verschachteltes `<form>`).

Tests mit happy-dom für Tastatur und Fokus (Info-Knopf, Klickzeile, Filter-Menü), den Hash-Helfer und die Stufen.
Ein Test stellt sicher, dass keine alten Textknöpfe zurückkommen.

## 0.4.1 (2026-12-20)

Nachtrag an den Bausteinen in `src/admin/ui/`, die Commerce unverändert übernimmt.

- **Icons**: `cart` (Warenkorb), `package` (Paket), `repeat` (Wiederholen), `users` (Personen), `table` (Tabelle),
  `truck` (LKW), im Stil der vorhandenen (24er-Raster, Linie 1,75, aria-hidden).
- **ConfirmDialog** statt window.confirm:
  - Props: Titel, Text, Knopfbeschriftung, Ton (`normal` oder `danger`), optional `confirmWord`, `onConfirm` (auch
    async), `busy`, Fehlertext.
  - Natives `<dialog>` mit role, aria-modal und aria-labelledby. Der Fokus springt ins Eingabefeld bzw. auf
    „Abbrechen“ und bleibt im Dialog. Escape und „Abbrechen“ schließen ihn, danach kehrt der Fokus zum Auslöser
    zurück.
  - Mit `confirmWord` ist der Knopf erst aktiv, wenn die Eingabe genau passt (Rand egal, Groß- und Kleinschreibung
    zählt). Die Eingabe ist sichtbar beschriftet („Zur Bestätigung … eingeben“).
  - Während `onConfirm` läuft, sind beide Knöpfe gesperrt; ein Fehler erscheint im Dialog, der dann offen bleibt.
  - Position und Abdunkelung setzt der Baustein selbst (`dialog.eda-confirm`), damit Grundstyles wie das
    Tailwind-Preflight des EmDash-Admins (`*{margin:0}`) ihn nicht in die Ecke schieben.
  - `useConfirm()` für einfache Nachfragen: `if (!(await ask({ title, confirmLabel }))) return;`.
- **Im Mail-Plugin** ersetzt der Dialog alle sieben Nachfragen per window.confirm: ungespeicherte Änderungen beim
  Wechseln, eigene Fassung verwerfen, Version laden bzw. wiederherstellen, geplante Mail nicht verschicken,
  Widerspruch entfernen, Zugangsdaten entfernen, Produktmail entfernen. Ein Test stellt sicher, dass kein
  window.confirm zurückkommt.

## 0.4.0 (2026-12-20)

Neue Admin-Oberfläche: ein Eintrag „E-Mails“ in der Seitenleiste mit Bereichen, Tageszähler für den Versand,
kursiv im Text, Feld `art` im Manifest.

- **Ein Bereich „E-Mails“** statt drei Seiten. Navigation: Dashboard · E-Mails · Geplant · Versand, unter der Linie
  Protokoll · Einstellungen (Versand, Protokoll, Einstellungen nur Admins; die Routen prüfen das auch auf dem
  Server). Unter der Linie stehen höchstens zwei Punkte. Adresse je Bereich im Hash
  (`#bereich=versand`); Links auf den Editor (`#mail=<id>&anrede=du|sie`) gelten weiter. Die Seiten `/mails` und
  `/geplant` bleiben registriert und leiten ohne Neuladen auf die Startseite mit Bereich im Hash um (Tab-Titel
  „E-Mails“), alte Lesezeichen funktionieren.
- **Kopfzeile** je Bereich: Pfad ohne Dopplung (Liste „E-Mails“, Editor „E-Mails › Shop › Bestellbestätigung“;
  „Shop“ öffnet die Liste an der Gruppe), Titel, Status links; „Alles gespeichert / Ungespeicherte Änderungen“ und die
  Aktionen rechts. Nachfrage beim Verlassen mit ungespeicherten Änderungen (Bereich, Mail, Du/Sie, Tab).
- **Dashboard**: was zu tun ist (mit Sprung an die Stelle), Zahlen und Diagramm der letzten 14 Tage, häufigste
  Mails, letzter Fehler. Redakteur:innen sehen nur Status und Zahlen, keine Zugangsdaten.
- **Tageszähler** (Speicher `stats`): je Tag und Mail-ID nur „versendet“ und „fehlgeschlagen“, keine Empfänger,
  keine Betreffs. 400 Tage, dann löscht der Cron. Ein Fehler beim Zählen hält den Versand nie auf. Gezählt werden
  `sendTemplate`, geplante Produktmails und alle Mails über `email:deliver`. API von `sendTemplate` unverändert.
- **Liste**: gruppiert nach Herkunft (Shop, Kurse, Konto & System …), Icon nach Art, Suche, die ganze Zeile
  öffnet den Editor; Hinweise nur bei Abweichungen („angepasst“, „Vorlage neu“, „Fehler“). Gruppen mit Pfeil
  zuklappbar (Zustand im Browser gespeichert; bei Suche sind alle Gruppen mit Treffern offen; „Shop“ im Pfad öffnet
  die Gruppe aufgeklappt). Der Shop ist in Unterkategorien geteilt: Allgemein, Abos & Raten, Verträge (Firmen),
  Zahlungen & Mahnungen, Widerruf & Kündigung, An Shop & Buchhaltung.
- **Manifest-Feld `gruppe`** (optional, kurzer Text bis 40 Zeichen): Unterkategorie in der Liste. Ohne Feld gilt die
  Tabelle `src/templates/mail-groups.ts` (alle 28 Mails von Commerce, Test gleicht ab), sonst „Weitere“.
- **Umschalter** (Du|Sie, Logo, Hintergrund …) so breit wie ihr Inhalt, überall gleich.
- **Editor**: Du/Sie als Umschalter mit „Verschickt wird: …“; kompakte Bausteine mit Icons; Bedingung als
  Auswahl im Kopf des Bausteins; „Baustein hinzufügen“ als Raster; Formatleiste Fett, **Kursiv**, Link
  (Tastenkürzel ⌘B, ⌘I); der Titel eines Bausteins bleibt ganz sichtbar, eine lange Bedingung wird gekürzt (voller
  Text als Tooltip); Platzhalter zum Kopieren; „Auf Standard zurücksetzen“ und „Versionen“ im Menü „…“.
- **Kursiv** im Format: `{ text, italic: true }` in Texten, Listen, Schritten, Hinweisboxen. Ausgabe `<em>` innerhalb
  von `<strong>` und `<a>`. Bestehende Inhalte rendern unverändert (Test). Unterstreichen bewusst noch nicht;
  in `richtext.tsx` ist das eine Zeile in der Tabelle `MARKS` plus Prüfung und Ausgabe.
- **Manifest-Feld `art`** (optional): `bestaetigung`, `rechnung`, `erinnerung`, `zugang`, `werbung`, `konto`,
  `hinweis`. Ohne Feld gilt eine feste Zuordnung (`src/templates/arten.ts`: alle 28 Mails von Commerce, die 3 von
  EmDash und die Mustermail; ein Test gleicht die Liste ab), dann ein Muster in der ID, sonst ein neutrales Icon. Ein ungültiger Wert lehnt die Mail nicht ab.
- **Widerspruchsliste**: Feld „E-Mail-Adresse“ mit „Prüfen“ und „Adresse eintragen“; „Entfernen“ erscheint erst,
  wenn die Prüfung die Adresse gefunden hat.
- **Bausteine der Oberfläche** in `src/admin/ui/` (ohne Abhängigkeit vom Plugin, CSS-Präfix `eda-`): Shell mit
  Navigation, Kopfzeile, Umschalter, Menü, Popover, Formatleiste, Liste, Statusliste, Diagramm (mit Tabelle für
  Screenreader), Kopierknopf. Gedacht als Vorlage für die Admin-Seiten der anderen Plugins.
- Neue Routen: `mails/dashboard` (ab Rolle 40, ohne Zugangsdaten und Protokoll für Redakteur:innen) und
  `admin/log` (nur Admins). Beide in `exposure.test`: kein Passwort, auch nicht verschlüsselt, keine Empfänger.

Nichts entfällt. Wo die Funktionen jetzt sind:

| bisher | jetzt |
| --- | --- |
| Seite „SMTP-Versand“: Zugangsdaten, Vorlagen, Quelle (Admin/Secrets), „Im Admin entfernen“ | Versand |
| Testmail mit Dauer und verständlichem Fehler | Versand (Kopfzeile „Testmail senden“) |
| Warnung anderer Anbieter, Werbung ohne Website-URL | Versand und Dashboard |
| Protokoll der Änderungen | Protokoll (mit Suche) |
| Karte „E-Mail-Layout“: Anrede, Logo, Hintergrund, EmDash-Mails, Beispielmail und Vorschau | Einstellungen |
| Abgelehnte Manifeste mit Grund | E-Mails (Liste) und Einstellungen |
| Seite „E-Mails“: Liste, Editor, Vorschau (Desktop/Handy, hell/dunkel, Textfassung), Testmail an sich selbst, Versionen, Zurücksetzen | E-Mails |
| Seite „Geplante Mails“: Status-Filter, Abbrechen, „Erneut versuchen“, Widerspruchsliste | Geplant |
| Produktfeld „E-Mails“, eigene Produktmails, MCP-Werkzeuge | unverändert |

## 0.3.3 (2026-12-18)

Korrektur der Abmeldeseite und kleine Verbesserungen aus dem Ende-zu-Ende-Test.

- **Abmeldeseite (Vorlage)**: `Referrer-Policy: same-origin` statt `no-referrer` (Kopfzeile und meta). Mit
  `no-referrer` schickten Browser `Origin: null`, EmDash lehnte den Knopf mit 403 `CSRF_REJECTED` ab. Test prüft
  die Vorlage und die CSRF-Prüfung der installierten EmDash-Version. Bereits kopierte Seiten anpassen.
- **Fußzeile**: Land ausgeschrieben („Österreich“) und bei Deutschland weggelassen, wie Impressum und PDF.
- **Geplante Mails**: lesbarer Grund bei Fehlern (Code klein darunter); Knopf „Erneut versuchen“ bei Fehlern in
  der Einrichtung (Vorlage/Einstellung, Auslöser, SMTP-Anmeldung, Absender), nicht bei Verbindungsabbrüchen.
- **SMTP-Versand**: Warnung, wenn Werbe-Mails freigegeben sind, aber die Website-URL fehlt.
- **Standardtext neuer Produktmails**: „Hallo {kunde.vorname},“ mit „Hallo,“ als Ersatz ohne Namen (Du-Form, wenn
  der Auslöser den Vornamen liefert).

## 0.3.2 (2026-12-18)

Nicht getaggt: Im Ende-zu-Ende-Test lehnte EmDash den Knopf der Abmeldeseite ab (403 CSRF_REJECTED). Erste
freigegebene Fassung mit Abmeldeseite ist 0.3.3.

Abmeldeseite gegen Link-Scanner, Korrekturen in der Übersicht.

- Option `unsubscribePage` (z. B. `"/abmelden"`): Der Abmeldelink in Werbemails meldet beim Aufruf nicht mehr
  sofort ab, sondern leitet auf eine Seite der Website mit Knopf (POST). Schutz vor Link-Scannern. Nur Pfade der
  eigenen Website. Ohne Option bleibt das bisherige Verhalten; die Ein-Klick-Abmeldung (RFC 8058) ist unverändert.
- Vorlage für die Seite: `vorlagen/src/pages/abmelden.astro` (noindex, kein Cache, kein Referrer, keine Skripte).
- Die Warteschlange speichert die Art (Info/Werbung) beim Versand; die Übersicht zeigte bisher die Art beim
  Einplanen.
- Die Übersicht zeigt bei abgebrochenen, gesperrten oder fehlgeschlagenen Mails den Zeitpunkt der Bearbeitung statt
  des geplanten.

## 0.3.1 (2026-12-18)

Werbung nur mit Erlaubnis je Vorgang.

- `scheduleMail` und `scheduleProductMails` nehmen `werbungErlaubt` (Standard **false**). Ohne Erlaubnis wird eine
  als Werbung freigegebene Mail nicht eingeplant (Ergebnis `ohne_werbeerlaubnis`); Info-Mails gehen wie bisher.
- Der Versand prüft das noch einmal: Wurde eine Mail nach dem Einplanen von Info auf Werbung umgestellt, geht sie
  ohne Erlaubnis nicht raus (Status `ohne_werbeerlaubnis`). Einträge aus 0.3.0 ohne das Feld gelten als ohne
  Erlaubnis.
- Hinweis für Admins bei der Freigabe: Werbung nur für ähnliche eigene Produkte (§ 7 Abs. 3 UWG), Abmeldelink in
  jeder Werbemail, nur an Kund:innen, denen beim Kauf der Widerspruchshinweis angezeigt wurde.
- Neuer Status in Übersicht und MCP: „Keine Werbeerlaubnis“.

## 0.3.0 (2026-12-17)

Eigene Produktmails mit Warteschlange.

- **Eigene Mails im Produktfeld** „E-Mails“: bis zu 10 je Produkt mit Auslöser, Verzögerung (0–365 Tage),
  Du/Sie-Texten, Schalter „Aktiv“, Vorschau und Testmail. Format additiv (`mails[]`), bestehende Werte bleiben
  gültig.
- **Auslöser** melden Plugins über `smtpMailer({ triggers })` an (`MailTrigger`).
- **Freigabe durch Admins** als „Info zum Produkt“ (an den Text gebunden) oder „Werbung“. Ohne Freigabe wird
  nichts eingeplant.
- **Werbung**: Widerspruchshinweis und Abmeldelink in Fußzeile und Textfassung, `List-Unsubscribe` und
  `List-Unsubscribe-Post` (Ein-Klick). Widerspruchsliste nur als Prüfwert. Öffentliche Route `unsubscribe`
  (signiert, begrenzt, Klartext ohne Daten).
- **Warteschlange und Cron** (`versand`, alle 5 Minuten): genau einmal je Produkt, Mail und Kund:in; aktueller
  Text der veröffentlichten Produktversion beim Versand; Wiederholung nach 15 min und 2 h; hängende Einträge
  auf „Prüfen“ statt doppelt senden; Adressen und Werte 90 Tage nach Endstatus gelöscht.
- **API** in `emdash-smtp/server`: `scheduleProductMails`, `scheduleMail`, `cancelMails` (Gruppen wie
  `order:<id>`); funktionieren ohne Plugin-Kontext.
- **Admin-Seite „Geplante Mails“** mit Statusfilter, Abbrechen und Widerspruchsliste (Adressen nur für Admins).
- **MCP**: `scheduled_list` (ohne Adressen), `product_mail_preview`.
- Capability `content:read` (aktuelle Texte am Produkt). Neue Speicher `queue`, `queueGroups`, `optout`.
- Kopfzeilen beim Versand nur aus einer festen Liste (`List-Unsubscribe`, `List-Unsubscribe-Post`).

## 0.2.3 (2026-12-17)

MCP-Werkzeuge für Mail-Texte.

- 12 Werkzeuge (`smtp-mailer__…`), alle ab Rolle Redakteur:in und mit denselben Prüfungen wie im Admin:
  `emails_list`, `emails_get`, `emails_update` (mit `revision`), `emails_reset`, `emails_version`,
  `emails_restore`, `emails_preview` (Betreff, Vorschautext, Textfassung, ohne HTML), `emails_test` (nur an die
  Adresse des eigenen Kontos, zählt zur Grenze von 10 pro Stunde), `product_emails_info`,
  `product_emails_check`, `product_emails_preview`, `product_emails_test`.
- Bewusst ohne Werkzeuge: SMTP-Zugang, Einstellungen, Protokoll. Der Feldwert am Produkt wird über die
  Content-Werkzeuge von EmDash gelesen und geschrieben (Feld `emails`), vorher mit `product_emails_check` prüfen.
- EmDash schaltet Plugin-Werkzeuge erst frei, wenn ein Admin sie beim Plugin aktiviert.
- `zod` als Peer-Abhängigkeit (kommt mit EmDash).

## 0.2.2 (2026-12-17)

Mail-Vorlagen, Teil 3: EmDash-Mails und Produkt-Texte.

- **EmDash-Mails im Layout**: Anmeldelink (auch Wiederherstellung), Einladung und Registrierung gehen auf Deutsch
  im Layout raus (Du/Sie nach Einstellung) und lassen sich auf der Seite „E-Mails“ anpassen wie jede andere Mail
  (Gruppe „emdash“). Erkannt wird am Link in der Mail, nicht am englischen Text. Unbekannte EmDash-Mails kommen
  mit ihrem Text ins Layout; Links darin werden zum Button. Schalter „EmDash-Mails: Im Layout / Unverändert“ in
  der Layout-Karte. Klappt das Layout nicht, geht die Original-Mail unverändert raus (Warnung im Log, ohne Link
  und Adresse).
- **Produktfeld „E-Mails“** (Feld-Widget `smtp-mailer:emails`, Typ json, Option `template`): je Produkt ein
  **Zusatz** unter dem normalen Text der Bestellbestätigung (Du/Sie, alle Bausteine, Platzhalter
  `{produkt.titel}` und `{produkt.url}`) und optional eine **eigene Bestellbestätigung**, die nur gilt, wenn die
  Bestellung genau dieses Produkt enthält. Pflichtbausteine bleiben gesperrt. Vorschau „Nur dieses Produkt“ /
  „Mit weiteren Produkten“ und Testmail an die eigene Adresse direkt im Produkt.
- `sendTemplate(id, { …, products })` und `renderTemplate(…, { products })`: Produkte in Warenkorb-Reihenfolge
  mit dem Feldwert; Zusätze kommen je mit eigenen `produkt.*`-Werten nach dem Inhalt, eine eigene
  Bestellbestätigung meldet `templateVersion: "produkt"`. Ungültiges entfällt mit Warnung, die Mail geht immer.
- `validateProductEmails(value, manifest?)` für den Speicher-Hook des Shops; `extras` nimmt jetzt auch
  `{ blocks, vars }`.
- `{seite.name}` fällt ohne Seitentitel auf den Hostnamen zurück.
- Platzhalter landen auch nach Eingabe ohne Tastenereignis (Diktat, Autokorrektur) an der richtigen Stelle.

## 0.2.1 (2026-12-17)

Mail-Vorlagen, Teil 2: Texte im Admin bearbeiten.

- Neue Seite **E-Mails** (Redakteur:innen und Admins, Rolle ab 40): alle registrierten Mails mit Status
  (Standard, angepasst, Vorlage neu, Fehler). Editor mit Betreff, Vorschautext und Bausteinen: Text mit Fett,
  Link (Strg/Cmd+B, +K) und Platzhaltern als Chips, Liste, Bild (auch aus der Mediathek), Button, Hinweis,
  Schritte, Video-Link, Trennlinie. Sortieren per Ziehen oder Pfeiltasten, Bedingung je Baustein.
  Pflichtbausteine sind gesperrt, lassen sich aber verschieben.
- **Live-Vorschau** mit Beispieldaten (Desktop, Handy, Dunkelmodus, Textfassung), Postfach-Zeile mit Betreff und
  Vorschautext, Größe in KB. **Testmail an mich** (nur an die Adresse des eigenen Kontos, zählt zur Grenze von 10
  pro Stunde, Betreff mit „[Test]“).
- **Versionen**: jede Speicherung, jedes Zurücksetzen und Wiederherstellen ist eine Version (die letzten 50 je
  Mail und Anrede) mit Zeit, Person und Änderung („Betreff, 1 Baustein geändert“). Version in den Editor laden
  oder direkt wiederherstellen. **Auf Standard zurücksetzen** jederzeit. Alles im Protokoll.
- Du- und Sie-Form getrennt; der Editor zeigt, wenn die andere Form ebenfalls angepasst ist.
- `sendTemplate()` nutzt die gespeicherte Fassung und meldet ihre Version in `templateVersion` (sonst
  `"standard"`). Passt eine Fassung nicht mehr zur Vorlage (z. B. neuer Pflichtbaustein im Manifest), geht der
  Standardtext raus und das Log warnt; die Liste zeigt die Mail als „Fehler“.
- **Layout `layout-2`** nach Sichtprüfung in 18 Mailprogrammen (Mailgun Inspect): Abstände zwischen Bausteinen
  per Zellen-Padding (Outlook für Windows ignorierte `margin`), Listen als Tabelle (Outlook setzte die Punkte
  neben den Textbereich), Outlook bekommt nur den VML-Button (vorher heller Kasten im Dunkelmodus), Logo-Wechsel
  im Dunkelmodus auch in Outlook.com. Ohne eigene Dunkel-Markenfarbe wird die helle genutzt statt Blau.
- Prüfskript `scripts/inspect` (Mailgun Inspect, Schlüssel aus dem macOS-Schlüsselbund, nicht im Repo).
- Bekannt: Outlook für Windows färbt im Dunkelmodus die Button-Schrift selbst um; lesbar, aber kontrastärmer.

## 0.2.0 (2026-12-17)

Mail-Vorlagen, Teil 1: festes Layout und Versand aus Vorlagen. Texte bearbeiten kommt mit 0.2.1.

- **Layout** `layout-1` für alle Mails aus Vorlagen: 600 px, Tabellen und Inline-Stile, Outlook-Button (VML),
  Vorschautext, Dunkelmodus (`prefers-color-scheme`, Outlook.com), unter 100 KB (Gmail kürzt sonst).
  Farben, Schrift, Rundungen und Logo (hell und dunkel) aus `emdash-design-system`, Fußzeile mit Pflichtangaben
  aus `emdash-firmendaten`. Beides optional; ohne sie gibt es ein neutrales Layout mit dem Seitennamen.
- **Bausteine** als JSON: Text, Liste, Bild, Button, Hinweis (Info/Erfolg/Warnung), Schritte, Video (Vorschaubild
  mit Link), Trennlinie, Positionen mit Summen, Pflichtbaustein. Jeder Baustein kann eine Bedingung haben.
  Daraus entsteht auch die **Textversion**.
- **Manifeste**: Plugins beschreiben ihre Mails als Daten (ID, Empfänger, Variablen, Pflichtbausteine,
  Standardtext Du und Sie) und geben sie über `smtpMailer({ templates })` in `astro.config` mit. Ungültige
  Manifeste werden mit Grund auf der Admin-Seite angezeigt und nicht geladen.
- **Prüfung** auf dem Server: unbekannte Platzhalter, Firmendaten-Felder, die es nicht gibt, Ja/Nein-Werte im
  Text, fehlende oder doppelte Pflichtbausteine, Links nur `https`/`http`/`mailto`, Bilder nur `https`.
  Werte werden immer escaped.
- **`sendTemplate(id, { to, vars, attachments, extras, fallback })`** in `emdash-smtp/server`, dazu
  `renderTemplate` und `previewTemplate`. Gibt `templateId`, `templateVersion`, `manifestVersion` und
  `layoutVersion` zurück, damit das aufrufende Plugin speichert, mit welcher Fassung eine Mail ging. Passen die
  Daten nicht, geht der Fallback raus; das Log nennt dann nur Variablennamen, nie Werte.
- Admin-Karte **E-Mail-Layout**: Anrede Du/Sie, Logo links/mittig, Hintergrund hell/getönt (nur Admins, mit
  Protokoll und Schutz vor gleichzeitigen Änderungen), Vorschau jeder registrierten Mail mit Beispieldaten,
  Textversion, Testmail (zählt zur Grenze von 10 pro Stunde). Mustermail `smtp.muster` mit allen Bausteinen.
- Optionale Peers `emdash-design-system` ≥ 0.2.1 und `emdash-firmendaten` ≥ 0.2.0.

## 0.1.0 (2026-12-15)

Erste Fassung als Paket. Ersetzt die lokale Kopie `src/plugins/smtp-mailer` in den Projekten; Plugin-ID
`smtp-mailer` und die Secrets `SMTP_*` bleiben, die Auswahl unter Einstellungen → E-Mail bleibt erhalten.

- Seite **SMTP-Versand** (nur Administrator:innen): Server, Port 465/587, Benutzer, Passwort (nur schreibbar,
  verschlüsselt mit `emdash-secrets`, an Server und Benutzer gebunden), Absender, Anzeigename, Antwort-Adresse.
- Vorlagen für Proton (Hinweis: SMTP-Token nur mit bezahltem Tarif und eigener Domain), IONOS, Strato, Gmail
  (App-Passwort). Microsoft 365 nur als Hinweis, weil Microsoft die Passwort-Anmeldung für SMTP abschaltet.
- Rückfall auf die Secrets, wenn im Admin nichts eingetragen ist; nie gemischt. Die Seite zeigt die aktive Quelle,
  warnt bei fehlendem `EMDASH_ENCRYPTION_KEY`, unlesbarem Passwort und wenn unter Einstellungen → E-Mail ein
  anderer Anbieter gewählt ist.
- **Testmail** an eine frei wählbare Adresse (höchstens 10 pro Stunde) mit Dauer und verständlicher Meldung:
  Anmeldung, Verbindung, Absender nicht erlaubt, Empfänger abgelehnt, Mail abgelehnt.
- **Protokoll**: Speichern, Entfernen und Testmails mit Person und Zeit, geänderte Felder nur als Namen.
- **`emdash-smtp/server`**: `sendMail`, `openSmtpSession`, `withSmtpSession`, `smtpStatus`, `SmtpError`;
  Anhänge, mehrere Mails über eine Verbindung, Log mit `connectMs`/`sendMs` ohne Adressen.
- Der Hook `email:deliver` schreibt die Empfängeradresse nicht mehr ins Log und darf 30 s laufen statt EmDashs
  5 s (Proton braucht für eine Mail gelegentlich über 10 s; vorher brach der Anmeldelink ab). Jede Mail gibt
  nach 25 s mit „Der Mailserver hat nicht rechtzeitig geantwortet“ auf.
- Tests, darunter einer, der sicherstellt, dass weder Plugin-Routen noch EmDash (Einstellungs-API, MCP,
  Sicherung, Site-Export) das Passwort ausgeben.

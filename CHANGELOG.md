# Changelog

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

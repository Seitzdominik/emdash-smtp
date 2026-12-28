# emdash-smtp

SMTP-Versand für [EmDash](https://emdashcms.com) auf Cloudflare Workers (natives Plugin, Plugin-ID `smtp-mailer`).

- Anbieter für alle EmDash-Mails (Formulare, Anmeldelinks, Einladungen) über den Hook `email:deliver`.
- Zugangsdaten im Admin (E-Mails › Versand, nur Admins), Passwort verschlüsselt mit
  [`emdash-secrets`](https://github.com/Seitzdominik/emdash-secrets); sonst die Secrets `SMTP_*`.
- Vorlagen für Proton, IONOS, Strato, Gmail. Testmail mit verständlicher Fehlermeldung und gemessener Dauer.
- Protokoll jeder Änderung (wer, wann, welche Felder; nie das Passwort).
- `emdash-smtp/server`: `sendMail()` und `withSmtpSession()` mit Anhängen für andere Plugins (z. B. Rechnungen).
- Mail-Vorlagen (ab 0.2): ein festes Layout aus Design System und Firmendaten für alle Plugins, Bausteine als
  JSON, Du/Sie, Textversion, `sendTemplate()`. Plugins melden ihre Mails als Manifest an.
- Seite „E-Mails“ (ab 0.2.1, auch für Redakteur:innen): Texte anpassen mit Live-Vorschau, Platzhaltern,
  Testmail an sich selbst, Versionen und „Auf Standard zurücksetzen“.
- Ab 0.2.2: EmDash-eigene Mails (Anmeldelink, Einladung, Registrierung) auf Deutsch im selben Layout, abschaltbar.
  Produktfeld „E-Mails“ für den Shop: Zusatz in der Bestellbestätigung je Produkt und eine eigene
  Bestellbestätigung, wenn nur dieses Produkt bestellt wird.
- Ab 0.2.3: MCP-Werkzeuge für Mail-Texte (lesen, ändern, Vorschau, Testmail an sich selbst); nie für SMTP-Zugang.
  Einzelne Empfänger:innen nur, wenn ein Admin „KI darf Kundendaten lesen“ einschaltet (ab 0.6.0, Vorgabe aus).
  Neue fremde Links, Bilder und Kontodaten einer KI gelten erst, wenn ein Mensch sie im Admin übernimmt (ab 0.7.0), und der
  Admin zeigt, welche Fassung von ihr stammt. **Token für die KI nie mit dem Bereich `admin` anlegen:** Damit lassen sich bei
  EmDash Einladungen und Anmeldungen anlegen. Welche Bereiche sie braucht, steht in [EINBAU.md](EINBAU.md#ki-zugriff-mcp-ab-023).
- Ab 0.3.0: eigene Produktmails mit Auslöser und Verzögerung, Freigabe als Info oder Werbung durch Admins,
  Warteschlange mit Cron, Abmeldelink und Widerspruchsliste, Seite „Geplante Mails“.
- Ab 0.4.0: ein Admin-Bereich „E-Mails“ (Dashboard, Vorlagen, Geplant; für Admins Versand, Protokoll,
  Einstellungen), Tageszähler ohne Empfänger, kursiv im Text, Feld `art` im Manifest (Werte in
  [EINBAU.md](EINBAU.md#7-mails-aus-vorlagen-ab-02)). Wiederverwendbare Oberflächen-Bausteine in `src/admin/ui/` (ab 0.4.1 mit ConfirmDialog statt window.confirm, ab 0.5.0 mit den sechs Mustern des UI-Leitfadens v2: Seitenspalte, Knopf-Stufen, Kopfzeile mit Aktionen, Info-Knopf, Liste mit Werkzeugleiste, Klickzeile).

TypeScript-Quelltext ohne Build, Verteilung per GitHub-Tag. Einbau: [EINBAU.md](EINBAU.md).

Lizenz: GPL-2.0-or-later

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

## Bekannt (nicht in diesem Plugin)

- EmDash 1.7.0 schreibt selbst die Empfängeradresse ins Log: wenn der Versand scheitert
  (`packages/core/src/plugins/email.ts`, `[email:deliver] Provider … failed to send email to "<adresse>"`) und wenn
  ein `email:beforeSend`-Hook eine Mail abbricht (`[email] Email to "<adresse>" cancelled …`). emdash-smtp selbst
  loggt keine Adressen. Issue an emdash-cms ist entworfen (2026-12-17), Abschicken übernimmt Dominik.

## Später

- OAuth (XOAUTH2) für Microsoft 365 und Google, falls Kund:innen das brauchen.
- Mail-Warteschlange mit Wiederholung für den Hook (bisher wiederholt nur Commerce selbst per Cron).

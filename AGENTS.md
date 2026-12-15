# emdash-smtp · Regeln für Claude

Natives EmDash-Plugin-Paket (SMTP-Versand) von Seitz Dominik Visuals. **Zuerst `PLAN.md` lesen.**
Öffentliches Repo: keine Kundennamen, keine Kundenprojekte, keine echten Zugangsdaten (auch nicht in Tests).

- Aufbau wie `../emdash-firmendaten` (TypeScript-Quelltext ohne Build, `exports` in `package.json`, Verteilung
  per GitHub-Tag). Veröffentlichte Tags nie verschieben, sondern Patch-Version. `EINBAU.md` und `CHANGELOG.md`
  pflegen.
- Plugin-ID bleibt `smtp-mailer` (sonst verlieren Seiten ihre Auswahl unter Einstellungen → E-Mail).
- Verschlüsselung nur über `emdash-secrets` (Salt `emdash-smtp`, Zweck `smtp:password`), nie selbst schreiben.
- Das Passwort verlässt den Worker nie: keine Antwort, kein Log, kein Protokoll, auch nicht verschlüsselt.
  `src/__tests__/exposure.test.ts` muss grün bleiben; neue Routen dort mit aufnehmen.
- Logs und Protokoll ohne E-Mail-Adressen der Empfänger (`scrubAddresses`).
- Plugin-API: Skill `creating-plugins` im Starter (`.agents/skills/`) und die EmDash-Doku. Im Zweifel Doku
  bzw. Quelltext in `node_modules/emdash/src` vor Annahme.
- Texte im Admin auf Deutsch in Du-Form.
- Jede Funktion mit Tests (`vitest`). Commits klein und auf Deutsch.

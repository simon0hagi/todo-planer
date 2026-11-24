# AP23 Release-Bau – Stand

Zweig `worktree-agent-ac60c3268a69b7319`, Basis `82b7fe3` (Worktree war sauber auf `c131af3`, zurückgesetzt).

## Fertig
- Version 1.0.0 (Web `package.json`), Android `versionName` 1.0.0 / `versionCode` 10000, Test für die Formel.
- `web/scripts/serve.mjs` + 19 Tests (`npm run serve`, `--port`, `--open`, `--open-only`, `--probe`).
- Service Worker: Vorlage `web/sw/serviceWorker.js`, Plugin `web/sw/plugin.ts`, 16 Tests;
  Seite `src/app/serviceWorker.ts` + `UpdateBar.tsx`, 10 Tests; Zod `jitless` (`src/app/csp.ts`).
- Manifest, `icon.svg`, `favicon.svg` in `web/public/`.
- `Website-starten.cmd`, `.gitattributes` (`*.cmd`, `*.ps1` CRLF).
- Android: Signatur aus Umgebungsvariablen, `checkReleaseSigning`, `android/release.ps1` (UTF-8 mit BOM).
- README „Release bauen“.
- Tests: Web 984 grün, typecheck/lint/build grün; Android 783 grün + assembleDebug; Server 88 grün.
  assembleRelease ohne Variablen bricht mit Meldung ab.
- Probe Website: Der eingebaute Browser der App lädt keine Service-Worker-Skripte
  („unknown error when fetching the script“, Anfrage kommt nie am Server an). Deshalb Firefox 160
  headless mit Wegwerf-Profil über WebDriver BiDi (nur `node:`), Port 5192. SW aktiv, Start ohne
  Server mit Daten, Update-Leiste + „Neu laden“ → 1.0.1, Konsole leer, Dev-Server per CSP blockiert.
  Aufgeräumt (SW abgemeldet, Caches/IndexedDB geleert, Server und Firefox beendet).
- Probe Android: Wegwerf-Schlüssel, `release.ps1` → signierte APK (14,5 MB), `apksigner verify` OK (v2),
  Emulator zeigt „Version 1.0.0“ / „Build 10000“. Passwort in keiner Datei unter `android/` gefunden.
  Debug-APK wieder installiert, Emulator beendet, Schlüssel- und Passwortdatei gelöscht.

## Als Nächstes
- Abnahme durch den Orchestrator; Anleitung (ANLEITUNG.md) schreibt der Orchestrator.

## Offene Fragen
- keine

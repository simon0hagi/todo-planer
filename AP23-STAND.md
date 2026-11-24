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
- Tests: Web 984 grün, typecheck/lint/build grün; Android 783 grün + assembleDebug;
  assembleRelease ohne Variablen bricht mit Meldung ab.

## Als Nächstes
- Probe Website (Port 5191–5195), Probe Android (Wegwerf-Schlüssel im Scratchpad, Emulator zk-test)
- Server-Tests (`server/`, nur Kontrolle)

## Offene Fragen
- keine

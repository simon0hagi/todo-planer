# AP21 Aufräumen – Stand

Zweig `worktree-agent-a8dbe414cd3443416` (Worktree unter `.claude/worktrees/`), Basis `ceec7d9`.

## Fertig

- Server: `purgeSet` in `SyncCore.js`, Aufräumlauf `syncRunPurge_`, Prüfung `purgedBefore` (vor dem
  schnellen Weg und unter der Sperre), Store-Schnittstelle (`purgeState`, `setPurgeState`, `all`,
  `remove`), Apps Script (Auslöser `runDailyPurge`, Menü „Jetzt aufräumen“, Blatt in einem Zug neu),
  Dev-Werkzeug `server/dev/purge.js`, EINRICHTUNG.md. `npm test`: 87 grün.

- Website: `core/purge.ts`, `purgeMonths`, `applySyncResponse` mit `purge`, Engine (eine
  Transaktion, sofortiger Neustart), Meta `purgedBefore`, `SyncStatus.purgedBefore`, Karte
  „Aufräumen“, Diagnose „Aufgeräumt bis“, `sync/purge.test.ts` (Testserver + Werkzeug).
  typecheck/lint/build grün; Tests 896 grün (ein früherer Lauf hatte 2–3 Zeitüberschreitungen
  unter Volllast, die Wiederholung ohne Last war vollständig grün).

- Android: `core/logic/Purge.kt`, `purgeMonths`, `applyPurgeResponse`, `SyncReply.Purge`,
  `LocalStore.applyPurge` (eine Transaktion), SyncEngine (sofortiger Neustart), Meta
  `purgedBefore`, Abschnitt „Aufräumen“, Diagnose „Aufgeräumt bis“, Integrationstests mit
  Testserver + Werkzeug. `test :app:assembleDebug` grün, 770 Tests.

- Sync-Probe (2026-11-24): Website (Vite 5190) und Emulator `zk-test` am Dev-Server 8801 mit
  `--data`. A erledigt, B im Papierkorb, C offen; Android offline, T1 = 2026-11-24T15:08:04.055Z,
  C offline umbenannt. `purge.js --before T1`: Zeilen vorher 96, nachher 77, entfernt 19 (A, B
  und erledigte/gelöschte Altdaten aus früheren Proben auf dem Emulator). Website: A fehlt in
  „Erledigt“, B im Papierkorb, „Aufgeräumt bis“ sichtbar. Android wieder online: A und B weg, neue
  Fassung von C auf Server und Website, Datendatei bleibt bei 77 Zeilen, A und B fehlen.
  Aufgeräumt: Flugmodus aus, beide entkoppelt, Server/Vite gestoppt, Schlüssel- und Datendatei
  gelöscht, Emulator beendet.

## Als Nächstes

- Nichts mehr offen im Paket; Abnahme durch den Orchestrator.

## Offene Fragen / Hinweise

- `npx tsc` vor `npm ci` hat das fremde Platzhalterpaket `tsc@2.0.4` geholt (nur Hinweistext).
- Nach dem Entfernen der höchsten Nummer liegt der `cursor` der Geräte unter `highWater`; der
  schnelle Weg greift dann bis zur nächsten Änderung nicht (Vertrag: cursor = höchste gelieferte).
- `SyncStatus` (core/repository.ts) um `purgedBefore` ergänzt, für die Diagnose.
- Nur in echtem Apps Script prüfbar: Anlegen des Auslösers samt Berechtigung, `deleteRows` und
  `clearContent` auf dem echten Blatt, LockService, Lesen der Skripteigenschaften.

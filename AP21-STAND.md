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
  typecheck/lint/build grün; Tests 896, davon 2–3 Zeitüberschreitungen nur unter Volllast
  (einzeln grün: completed, filters, Shortcuts).

## Als Nächstes

1. Android: purgeSet, Records/Codec, SyncApply, SyncEngine, Einstellungen, Tests
2. Sync-Probe

## Offene Fragen / Hinweise

- `npx tsc` vor `npm ci` hat das fremde Platzhalterpaket `tsc@2.0.4` geholt (nur Hinweistext).
- Nach dem Entfernen der höchsten Nummer liegt der `cursor` der Geräte unter `highWater`; der
  schnelle Weg greift dann bis zur nächsten Änderung nicht (Vertrag: cursor = höchste gelieferte).
- `SyncStatus` (core/repository.ts) um `purgedBefore` ergänzt, für die Diagnose.

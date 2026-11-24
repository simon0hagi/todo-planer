# AP21 Aufräumen – Stand

Zweig `worktree-agent-a8dbe414cd3443416` (Worktree unter `.claude/worktrees/`), Basis `ceec7d9`.

## Fertig

- Server: `purgeSet` in `SyncCore.js`, Aufräumlauf `syncRunPurge_`, Prüfung `purgedBefore` (vor dem
  schnellen Weg und unter der Sperre), Store-Schnittstelle (`purgeState`, `setPurgeState`, `all`,
  `remove`), Apps Script (Auslöser `runDailyPurge`, Menü „Jetzt aufräumen“, Blatt in einem Zug neu),
  Dev-Werkzeug `server/dev/purge.js`, EINRICHTUNG.md. `npm test`: 87 grün.

## Als Nächstes

1. Website: `purgeSet`, Abgleich mit `purge`, Einstellungen
3. Android: dasselbe
4. Sync-Probe

## Offene Fragen

- keine

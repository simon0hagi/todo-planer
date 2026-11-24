# AP20 Papierkorb – Stand

Zweig `worktree-agent-aaef7b7bf44b7f704` (Worktree `.claude/worktrees/agent-aaef7b7bf44b7f704`), Basis `dea8027`.

## Fertig
- Web-Logik (deletedWith, deleteCascade, deletionGroup, restoreCascade, trashView, Läufer)
- Android-Logik ebenso
- Grabsteine: `Repository.writeTombstones` in Web (Dexie + Memory) und Android (Room + InMemory), Tests
- Web-Ansicht `/trash` (features/trash), Seitenleiste nach „Erledigt“, Palette (ohne Kürzel), Mehr-Seite; 871 Web-Tests grün,
  typecheck/lint/build grün

## Als Nächstes
1. Android-Ansicht Papierkorb unter „Mehr“ (Vorbild ui/completed), Strings, ViewModel-Tests
2. Android `test :app:assembleDebug`
3. Sync-Probe (Server 8800, Vite 5189, Emulator zk-test), Screenshots in den Scratchpad
4. Aufräumen, Bericht

## Entscheidungen
- `Repository`-Schnittstelle um `writeTombstones` ergänzt (vom Orchestrator gebilligt).
- Bestätigung bei genau 1 Eintrag: „Den einen Eintrag endgültig löschen? …“ statt „Alle 1 Einträge“.
- Nach Endgültig löschen/Leeren: Meldung „Endgültig gelöscht“ bzw. „Papierkorb geleert“ ohne Rückgängig.

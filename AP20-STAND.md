# AP20 Papierkorb – Stand

Zweig `worktree-agent-aaef7b7bf44b7f704` (Worktree `.claude/worktrees/agent-aaef7b7bf44b7f704`), Basis `dea8027`.

## Fertig
- Verträge gelesen.

## Als Nächstes
1. Web-Logik: deletedWith (model/codec), deleteCascade, deletionGroup, restoreCascade, trashView, Läufer
2. Android-Logik ebenso
3. Grabsteine in der Datenhaltung (Web: Dexie-Store + MemoryRepository; Android: Room-Repository + Memory)
4. Papierkorb-Ansicht Web + Navigation
5. Papierkorb-Ansicht Android + Navigation
6. Tests/Build beider Apps, Sync-Probe

## Offene Fragen / Entscheidungen
- `Repository`-Schnittstelle (core/repository.ts bzw. Repository.kt) braucht einen Weg für Grabsteine;
  nicht im Vertrag freigegeben, wird ergänzt und im Bericht gemeldet.

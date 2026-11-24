# AP20 Papierkorb – Stand

Zweig `worktree-agent-aaef7b7bf44b7f704` (Worktree `.claude/worktrees/agent-aaef7b7bf44b7f704`), Basis `dea8027`.

## Fertig
- Web-Logik (deletedWith, deleteCascade, deletionGroup, restoreCascade, trashView, Läufer)
- Android-Logik ebenso
- Grabsteine: `Repository.writeTombstones` in Web (Dexie + Memory) und Android (Room + InMemory), Tests
- Web-Ansicht `/trash` (features/trash), Seitenleiste nach „Erledigt“, Palette (ohne Kürzel), Mehr-Seite; 871 Web-Tests grün,
  typecheck/lint/build grün
- Android-Ansicht `ui/trash` unter „Mehr“, `ConfirmDialog(focusCancel)`, `UndoKind.RESTORED`; 750 Android-Tests grün
  (core 392, data 79, app 279), `:app:assembleDebug` grün
- Sync-Probe (Server 8800, Vite 5189, Emulator zk-test): Projekt „Umzug“ (Abschnitt, 3 Aufgaben, Unteraufgabe, Erinnerung)
  auf der Website angelegt, erst „Strom ummelden“ allein, dann das Projekt gelöscht; in Android das Projekt wiederhergestellt,
  „Strom ummelden“ blieb im Papierkorb. Nach dem Abgleich auf dem Server alle 6 Datensätze bis auf `updatedAt` gleich wie vorher,
  Website zeigt dieselbe Struktur. „Strom ummelden“ auf der Website endgültig gelöscht: auf dem Server nur noch Umschlag
  (`type,id,createdAt,updatedAt,deleted`), in Android nach dem Abgleich weg. Danach entkoppelt, Server/Vite gestoppt,
  Schlüssel- und Datendatei gelöscht, Emulator beendet.

## Als Nächstes
- nichts; Übergabe an den Orchestrator

## Entscheidungen
- `Repository`-Schnittstelle um `writeTombstones` ergänzt (vom Orchestrator gebilligt).
- Bestätigung bei genau 1 Eintrag: „Den einen Eintrag endgültig löschen? …“ statt „Alle 1 Einträge“.
- Nach Endgültig löschen/Leeren: Meldung „Endgültig gelöscht“ bzw. „Papierkorb geleert“ ohne Rückgängig.
- Android: „Endgültig löschen“ im Zeilenmenü (⋮), Web: als zweiter Knopf in der Zeile.
- Aufgabe in gelöschtem Projekt zeigt „Eingang“ (wie nach dem Wiederherstellen ohne Projekt).

## Offene Fragen
- keine (Hinweise im Bericht: Fokus auf „Abbrechen“ in Android nur bei Tastaturbedienung, im Touch-Modus gibt es keinen
  Eingabefokus; Tab überspringt in Android die Listenzeilen, Pfeiltasten erreichen sie)

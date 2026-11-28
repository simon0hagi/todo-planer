# AP30 – Stand

Zweig `worktree-agent-a9a36afe5fe44c48b`, Basis `216a354` (Worktree stand vorher auf 7621842, sauber, zurückgesetzt).

## Fertig
- Website W21: `FolderIcon` (app/ui/Icon.tsx) überall statt Farbpunkt; Ablage mit Ring-Knopf, Schrift 16/14/14/12, Griff nur bei Hover/Fokus
- Website W20: Ziehen/Klick auf freier Fläche → Editor mit „Zeitblock: …“; Speichern = ein Schreibvorgang, „Eingeplant“
- Website W23: Kacheln (useTileLayout + placeTiles/tileColumnCount), feste Verteilung beim Ziehen
- Website Version 1.5.0; Tests: create.test.ts, PlannerCreate.test.tsx, PlannerTrayRing.test.tsx, BoardTiles.test.tsx
- Android W18: Kanäle reminders_p1…p4 in Gruppe „Erinnerungen“, alter Kanal gelöscht, Zeilen in den Einstellungen, Texte wie die Website (ReminderChannelsTest, OffsetFormatTest, ReminderCoordinatorTest)
- Android W21: `ProjectFolderIcon` (Icons.Filled.Folder) statt Farbpunkt; Ablage: Ring (CompleteCircle, 48 dp, 15 %), Ring startet kein Ziehen, titleSmall/SemiBold, bodyMedium, bodySmall, Griff 60 % (FolderMarkerTest, PlannerDragTest, PlannerActionsTest)
- Android W23: eigenes `TileGrid` (Layout) + `TileArranger`/`placeTiles`/`tileColumnCount`, senkrechtes Scrollen, Handy-Ansicht lokal in `board_view_mode_phone` (BoardTilesTest, BoardViewModelTest)
- Android Version 1.6.0 (10600)

- Testläufe: Web 1234 (vorher 1203), typecheck/lint/build grün; Android 1016 (vorher 994; app 422, core 511, data 83), `test :app:assembleDebug` grün; Server 88/88. `Shortcuts.test.tsx` („arbeiten im Board über die Spalten hinweg“) einmal unter Last rot, allein und im zweiten Volllauf grün
- Sichtprüfung Web (headless Chrome) und Android (Emulator Handy + Tablet 2560x1600) erledigt, Bilder im Scratchpad `shots-ap30`
- Aufgeräumt: beide Apps entkoppelt, Server/Vite/Chrome gestoppt, Emulator beendet, `wm size/density reset`, Schlüssel- und Datendatei gelöscht

## Als Nächstes
- Bericht; nicht getestet: echte Geräte, Release-Build

## Offene Fragen / Entscheidungen
- Projektauswahl im Web-Editor bleibt natives `<select>`; das Ordner-Symbol des gewählten Projekts steht im Feld
- Ordner-Symbol 16 px / 18 dp, in Nebenangaben-Zeilen 14 px / 14 dp (wie die anderen Symbole dort), im Projektkopf 20 px / 24 dp (wie das Eingangssymbol)
- Ziehen beim Anlegen: Beginn abgerundet, Ende aufgerundet auf 15 min (beide berührten Felder gehören dazu)
- Android-Erinnerungstexte folgen `formatOffset` der Website: 10080 min → „7 Tage vorher“ (die Auswahl heißt „1 Woche vorher“)
- Android-Board: eigenes Layout statt `LazyVerticalStaggeredGrid`, damit die Verteilung beim Ziehen fest bleibt und als reine Funktion testbar ist; TalkBack-Reihenfolge über `traversalIndex`
- Android-Ablage: Abschnitts-Kopf ebenfalls `titleSmall`/SemiBold, gedämpft (Vorgabe nennt nur `titleSmall`)
- Beim Ziehen kommt „Ohne Abschnitt“ als Ziel dazu; die Kacheln verteilen sich dabei einmal neu (Folge der Vorgabe, sichtbar in web-03)
- Abschnittsmenü heißt weiterhin „Nach links/rechts“, obwohl Kacheln auch untereinander stehen

# AP26 – Stand (Tablet-Aufbau und Schnelleingabe, nur Android)

Zweig `worktree-agent-ae7ffe1a4b593fc89`, Basis `35c609c` (Worktree stand vorher auf `c131af3`,
sauber, per `git reset --hard 35c609c` umgesetzt).

**Pausiert auf Wunsch des Nutzers (Orchestrator) vor dem Testen.** Bisher wurde weder kompiliert
noch getestet; Gradle, Emulator und Sichtprüfung wurden nicht gestartet.

## Fertig (Code geschrieben, ungeprüft)
- Version 1.2.0 / 10200 in `android/app/build.gradle.kts`
- `ui/AppLayout.kt`: `navLayoutFor` (unter 600 untere Leiste, 600–839 Rail, ab 840 Seitenleiste),
  `editorPaneWidthDp`, `targetIsTab`, `LocalNavLayout`, `showsBackArrow()`
- `ui/sidebar/`: `buildSidebar` (Ansichten, Filter, Projekte, Labels; Zähler Eingang/Heute über
  `inboxView`/`todayView`), `AppSidebar` (280 dp, Fläche wie Website, „+“ legt an wie unter „Mehr“,
  unten Einstellungen + Sync-Symbol)
- `ui/AppRoot.kt`: drei Aufbauten; Seitenleisten-Ziele ohne Übergang; „Mehr“ mit Seitenleiste → Heute;
  Schnelleingabe-Host über ganzer Breite bzw. nur über dem Inhaltsbereich
- `ui/editor/TaskDraftLogic.kt`: `presetDraft` und `buildTaskRecords` aus `EditorViewModel`
  herausgelöst (gemeinsamer Weg für Editor und Schnelleingabe); `EditorRoute.quickDraft` übergibt
  Eingaben an den vollen Editor
- `ui/quickadd/`: `QuickAddViewModel` + `QuickAddLogic`, Leiste mit Titel, Chips (+, Projekt, Datum,
  Priorität, Erinnerung), Senden-Knopf; Container-Transform 200 ms, Kurve emphasized
- Schnelleingabe aus schwebendem „+“ (Listen, Projekt, Board), Abschnittsmenü „Neue Aufgabe“ und
  Board-Spalten-„+“ (die beiden ohne Transform, nur Einblenden)
- `ReminderDialog(onlyAbsolute)`; Zurück-Pfeile und Sync-Symbol in Kopfzeilen mit Seitenleiste aus
- Tests geschrieben: `AppLayoutTest`, `sidebar/SidebarModelTest`, `quickadd/QuickAddTest`

## Als Nächstes
- Build und Tests: `./gradlew --no-daemon --console=plain test :app:assembleDebug` (vorher 821),
  Kompilierfehler beheben
- Server-Kontrolle `npm test` in `server/` (88)
- Sichtprüfung im Emulator (Screenshots nach `scratchpad/shots-ap26/`), Animation per screenrecord
- Danach `wm size reset`, `wm density reset`, `adb emu kill`

## Offene Fragen / Entscheidungen zum Melden
- Abschnittsmenü „Neue Aufgabe“ und Board-Spalten-„+“ öffnen ebenfalls die Schnelleingabe (mit
  Abschnitt), ohne Transform. „Unteraufgabe hinzufügen“ bleibt beim Editor.
- Mit Seitenleiste: kein Zurück-Pfeil in den Kopfzeilen und kein Sync-Symbol oben in Heute/Eingang
  (steht unten in der Leiste); das System-Zurück funktioniert weiter.
- Editorbreite neben der Liste jetzt 45 % des Platzes neben der Seitenleiste (320–560 dp) statt
  42 % der Fensterbreite.
- Schnelleingabe hat genau eine Erinnerung; Entfernen des Datums löscht eine relative Erinnerung.

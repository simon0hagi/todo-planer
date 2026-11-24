# AP19 Erledigt-Ansicht – Stand

Zweig `worktree-agent-a0abfd0060fd55cd6` (Worktree `.claude/worktrees/agent-a0abfd0060fd55cd6`), Basis `3bebfae`.

## Fertig
- `completedView` Web (`web/src/core/completed.ts`) + Läufer, 7 Fälle grün
- `completedView` Android (`android/core/.../logic/CompletedView.kt`) + Läufer, grün
- Web-Ansicht `web/src/features/completed/` mit Tests (822 Web-Tests grün, typecheck/lint/build grün).
  `useTaskActions.reopen` öffnet eine erledigte Elternaufgabe mit (überall, ein Schreibvorgang).
- Android: `domain/CompletedLogic.kt`, `ui/completed/` (Screen, ViewModel, Test), Eintrag unter „Mehr“,
  `TaskActions.reopen` (mit Elternaufgabe), Projektwahl in `AppContainer.completedProjectFilter`.
  713 Android-Tests grün (core 367, data 77, app 269), `:app:assembleDebug` grün.
- Sync-Probe (Server 8799, Vite 5188, Emulator zk-test): Aufgabe auf der Website in „Uni“ erledigt,
  auf Android unter „Erledigt“ wieder geöffnet, danach in Android-Projekt „Uni“ offen; nach Abgleich
  auf der Website wieder offen in „Uni“ und nicht mehr unter „Erledigt“. Danach beide Seiten entkoppelt,
  Server/Vite gestoppt, Schlüssel- und Datendatei gelöscht, Emulator beendet.

## Als Nächstes
- nichts; Übergabe an den Orchestrator

## Offene Fragen
- keine (Hinweise im Bericht: Elternaufgabe wird bei jedem Wiederöffnen mit geöffnet; Android-„UI-Tests“
  sind ViewModel-Tests, da keine Compose-UI-Testbibliothek im Projekt ist)

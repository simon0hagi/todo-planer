# AP19 Erledigt-Ansicht – Stand

Zweig `worktree-agent-a0abfd0060fd55cd6` (Worktree `.claude/worktrees/agent-a0abfd0060fd55cd6`), Basis `3bebfae`.

## Fertig
- `completedView` Web (`web/src/core/completed.ts`) + Läufer, 7 Fälle grün
- `completedView` Android (`android/core/.../logic/CompletedView.kt`) + Läufer, grün
- Web-Ansicht `web/src/features/completed/` mit Tests (822 Web-Tests grün, typecheck/lint/build grün).
  `useTaskActions.reopen` öffnet eine erledigte Elternaufgabe mit (überall, ein Schreibvorgang).

- Android: `domain/CompletedLogic.kt`, `ui/completed/` (Screen, ViewModel, Test), Eintrag unter „Mehr“,
  `TaskActions.reopen` (mit Elternaufgabe), Projektwahl in `AppContainer.completedProjectFilter`.

## Als Nächstes
- Android-Tests grün bekommen/committen, Sync-Probe (Server 8799, Vite 5188, Emulator zk-test)
- Web-Kopplung ohne Schlüssel im Klartext: Schlüssel einmalig per lokalem Abruf (scratchpad/handoff/keyonce.js) ins Feld setzen
- Prüfläufe, Sync-Probe

## Offene Fragen
- keine

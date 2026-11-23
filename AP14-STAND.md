# AP14 Kanban (O5) – Stand

## Fertig
- Web: `web/src/features/board/` (Logik, Ziehen, Board, Umschalter Liste/Board), eingebunden in
  `ProjectPage.tsx`; `Shell.tsx` zeigt das Board in voller Breite. Seitenweiter Querüberlauf
  durch sr-only-Texte behoben (`relative` am Board). 665 Web-Tests grün, Typprüfung, Lint, Build grün.
- Android: `android/app/.../ui/board/` (BoardLogic, BoardViewModel, BoardDrag, BoardScreen),
  Umschalter in `TaskListScreen.kt`, `UndoKind.TASK_MOVED` mit eigener Meldung,
  `CatalogActions.setViewMode`. 621 Tests grün, `assembleDebug` grün.
- Sync-Probe Website ↔ Emulator (Dev-Server): Karte im Web gezogen → auf Android sichtbar;
  auf Android lang gedrückt und gezogen (mit Auto-Scroll) → im Web sichtbar.
- Oberfläche geprüft: Web breit (Ziehen mit Markierung), Web Handybreite (eine Spalte, Einrasten),
  Android Handy (Einrasten, Rückgängig-Leiste mit Verschiebe-Meldung).

## Als Nächstes
- Nichts offen für AP14. Ungetestet: echtes Touch-Ziehen im Web, Tablet-Layout im Emulator,
  TalkBack, Board im hellen/dunklen Wechsel.
- Lücke im Vertrag: Listenansicht archivierter Projekte ist nicht schreibgeschützt (Board schon).

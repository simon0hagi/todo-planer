# AP14 Kanban (O5) – Stand

## Fertig
- Web: `web/src/features/board/` (Logik, Ziehen, Board, Umschalter Liste/Board), eingebunden in
  `ProjectPage.tsx`; `Shell.tsx` zeigt das Board in voller Breite. 665 Web-Tests grün,
  Typprüfung, Lint, Build grün. Noch nicht im Browser angesehen.

## Als Nächstes
- Android: `android/app/.../ui/board/` (Logik wie `web/src/features/board/logic.ts`, Board-Ansicht
  mit langem Drücken), Umschalter in der Projektansicht, Rückgängig.
- Oberfläche im Browser und Emulator prüfen, Sync-Probe Website ↔ Emulator.

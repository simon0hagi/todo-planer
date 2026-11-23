# AP8 Web-Planer – Stand (wird beim Zusammenführen entfernt)

## Fertig
- Schritt 1: Logik in `web/src/features/planner/logic/` (planner.ts, geometry.ts, state.ts, drag.ts, view.ts)
  mit übertragenen Tests aus PlannerLogicTest/PlannerGeometryTest/PlannerViewModelTest/PlannerDragTest (65 Tests grün).
- Schritt 2: Anzeige (PlannerPage, PlannerGrid, PlannerTray, FloatingMenu, ScheduleDialog, usePlannerActions),
  Shell zeigt PlannerPage (volle Höhe, ohne „+“), 11 Komponententests (PlannerView.test.tsx).
- Schritt 3: „Einplanen …“ in TaskRow (vor „Löschen“, nur offene Aufgaben), Dialog mit Fokus aufs Datum,
  11 Tests (PlannerActions.test.tsx: Dialog, Verschieben …, Entfernen, Erledigen, Rückgängig, Tastatur, Sommerzeit).
- Schritt 4: usePlannerDrag.tsx (Pointer-Events; Maus ab 4 px, Touch nach 350 ms langem Drücken, Griff sofort;
  Randscrollen; Escape bricht ab), 8 Tests (PlannerDrag.test.tsx).
- Schritt 5: Browser (Vite 5186) geprüft: 1200 und 375 px, hell und dunkel, Tag/3 Tage/Woche, Maus-Ziehen
  (Aufgabe hinein, Block verschieben, Dauer), Block-Menü, Konsole fehlerfrei. Zwei Korrekturen (Menü-Fokus,
  Randscrollen erst nach 48 px im Raster). Abgleich mit server/dev (8797): angelegt, verschoben (gleiche id,
  Dauer erhalten) und entfernt (deleted: true) kamen als timeBlock-Datensätze in der Speicherdatei an.
  Danach entkoppelt, Testserver und Vite gestoppt, Wegwerf-Schlüssel gelöscht.
- typecheck, lint, test (17 Dateien, 579 Tests) und build grün. Build: JS 584,93 kB (gzip 180,32 kB), CSS 22,90 kB.

## Offen
- nichts aus dem Auftrag; Touch auf echtem Gerät nicht geprüft.

## Probleme
- Vite-Hinweis: Paket > 500 kB (nur Warnung).
- `PlannerPlaceholder` in `features/views/ListPages.tsx` ist ungenutzt (Datei außerhalb meiner Freigabe).

## Nächste Schritte
- Zusammenführen durch den Orchestrator.

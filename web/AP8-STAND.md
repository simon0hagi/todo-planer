# AP8 Web-Planer – Stand (wird beim Zusammenführen entfernt)

## Fertig
- Schritt 1: Logik in `web/src/features/planner/logic/` (planner.ts, geometry.ts, state.ts, drag.ts, view.ts)
  mit übertragenen Tests aus PlannerLogicTest/PlannerGeometryTest/PlannerViewModelTest/PlannerDragTest (65 Tests grün).
- Schritt 2: Anzeige (PlannerPage, PlannerGrid, PlannerTray, FloatingMenu, ScheduleDialog, usePlannerActions),
  Shell zeigt PlannerPage (volle Höhe, ohne „+“), 11 Komponententests (PlannerView.test.tsx). Gesamt 560 Tests grün.
  usePlannerDrag.tsx ist noch ein Platzhalter.
- Schritt 3: „Einplanen …“ in TaskRow (vor „Löschen“, nur offene Aufgaben), Dialog mit Fokus aufs Datum,
  11 Tests (PlannerActions.test.tsx: Dialog, Verschieben …, Entfernen, Erledigen, Rückgängig, Tastatur, Sommerzeit).
  Gesamt 571 Tests grün.
- Schritt 4: usePlannerDrag.tsx (Pointer-Events; Maus ab 4 px, Touch nach 350 ms langem Drücken, Griff sofort;
  Randscrollen; Escape bricht ab), 8 Tests (PlannerDrag.test.tsx). Gesamt 579 Tests grün.

## Offen
- Schritt 5: Browser (Port 5186) + Abgleich mit server/dev (Port 8797)

## Probleme
- keine

## Nächste Schritte
- Schritt 5: Vite auf 5186, Prüfung 1200/375 px hell/dunkel, dann Abgleich mit server/dev auf 8797.

# AP8 Web-Planer – Stand (wird beim Zusammenführen entfernt)

## Fertig
- Schritt 1: Logik in `web/src/features/planner/logic/` (planner.ts, geometry.ts, state.ts, drag.ts, view.ts)
  mit übertragenen Tests aus PlannerLogicTest/PlannerGeometryTest/PlannerViewModelTest/PlannerDragTest (65 Tests grün).
- Schritt 2: Anzeige (PlannerPage, PlannerGrid, PlannerTray, FloatingMenu, ScheduleDialog, usePlannerActions),
  Shell zeigt PlannerPage (volle Höhe, ohne „+“), 11 Komponententests (PlannerView.test.tsx). Gesamt 560 Tests grün.
  usePlannerDrag.tsx ist noch ein Platzhalter.

## Offen
- Schritt 3: Einplanen/Verschieben ohne Ziehen, Entfernen, Erledigen, Rückgängig; „Einplanen …“ in TaskRow
- Schritt 4: Ziehen (hinein, verschieben, Dauer)
- Schritt 5: Browser (Port 5186) + Abgleich mit server/dev (Port 8797)

## Probleme
- keine

## Nächste Schritte
- Schritt 3: TaskRow-Menüpunkt „Einplanen …“, Tests für Dialoge/Entfernen/Erledigen/Rückgängig.

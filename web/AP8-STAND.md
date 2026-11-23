# AP8 Web-Planer – Stand (wird beim Zusammenführen entfernt)

## Fertig
- Schritt 1: Logik in `web/src/features/planner/logic/` (planner.ts, geometry.ts, state.ts, drag.ts, view.ts)
  mit übertragenen Tests aus PlannerLogicTest/PlannerGeometryTest/PlannerViewModelTest/PlannerDragTest (65 Tests grün).

## Offen
- Schritt 2: Anzeige (Ansichten, Raster, Blöcke, Deadlines, Jetzt-Linie, Navigation) + Komponententests
- Schritt 3: Einplanen/Verschieben ohne Ziehen, Entfernen, Erledigen, Rückgängig; „Einplanen …“ in TaskRow
- Schritt 4: Ziehen (hinein, verschieben, Dauer)
- Schritt 5: Browser (Port 5186) + Abgleich mit server/dev (Port 8797)

## Probleme
- keine

## Nächste Schritte
- Shell.tsx: Planer-Route ohne max-w-3xl, volle Höhe; PlannerPlaceholder ersetzen.

# AP9 Android-Planer – Stand

(Arbeitsdatei für eine mögliche Übergabe; der Orchestrator entfernt sie beim Zusammenführen.)

## Fertig

- **Schritt 1 – reine Logik + Tests** (`domain/planner/PlannerLogic.kt`, `PlannerGeometry.kt`;
  Tests `PlannerLogicTest` 36, `PlannerGeometryTest` 8, alle grün).
  - Sommerzeit-Regel („Wanduhr-Raster“) steht im Kopf von `PlannerLogic.kt`.
  - Segmente je Tag (über Mitternacht), Spalten für Überlappungen, Einrasten, Verschieben,
    Dauer ziehen (`resolveEnd`), Einplan-Liste (`planningCandidates`), Zeit↔Pixel und Treffer-Test.
- **Schritt 2 – Anzeige** (2. Agent): WIP-Oberfläche des Vorgängers übernommen; sie kompiliert
  ohne Änderung. `PlannerViewModelTest` (12 Tests) grün; gesamt app 132 / data 77 / core 319 grün,
  `:app:assembleDebug` erfolgreich.

## Offen (Reihenfolge)

3. ERLEDIGT (PlannerActionsTest 14 grün): „Einplanen …“/„Verschieben …“, Entfernen, Erledigen, Rückgängig:
   Code vorhanden (`TaskActions.scheduleBlock/moveBlock/removeBlock`, `ScheduleDialog.kt`),
   Tests `PlannerActionsTest` schreiben/grün machen.
4. Ziehen: Code vorhanden (`PlannerDrag.kt`), `PlannerDragTest` 8 grün; Prüfung im Emulator offen.
5. Emulator + Abgleich mit lokalem Testserver.

## Bauen

`export JAVA_HOME="/c/Program Files/Android/Android Studio/jbr"`, in `android/`:
`./gradlew --no-daemon --console=plain test :app:assembleDebug` (erster Lauf ca. 5 min).
`android/local.properties` mit `sdk.dir=C:/Users/simon/AppData/Local/Android/Sdk` (gitignored).

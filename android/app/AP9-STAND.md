# AP9 Android-Planer – Stand

(Arbeitsdatei für eine mögliche Übergabe; der Orchestrator entfernt sie beim Zusammenführen.)

## Fertig

- **Schritt 1 – reine Logik + Tests** (`domain/planner/PlannerLogic.kt`, `PlannerGeometry.kt`;
  Tests `PlannerLogicTest` 36, `PlannerGeometryTest` 8, alle grün).
  - Sommerzeit-Regel („Wanduhr-Raster“) steht im Kopf von `PlannerLogic.kt`.
  - Segmente je Tag (über Mitternacht), Spalten für Überlappungen, Einrasten, Verschieben,
    Dauer ziehen (`resolveEnd`), Einplan-Liste (`planningCandidates`), Zeit↔Pixel und Treffer-Test.

## Offen (Reihenfolge)

2. Anzeige: `ui/planner/` (Screen, Raster, Kopf, Liste), ViewModel + Tests, Platzhalter in
   `AppRoot.kt` ersetzen.
3. „Einplanen …“/„Verschieben …“ (Dialog), Block entfernen, Erledigen – mit Rückgängig
   (`TaskActions.scheduleBlock/moveBlock/removeBlock`, neue `UndoKind`-Werte).
4. Ziehen: Aufgabe hinein, Block verschieben, Dauer ziehen.
5. Emulator + Abgleich mit lokalem Testserver.

## Bauen

`export JAVA_HOME="/c/Program Files/Android/Android Studio/jbr"`, in `android/`:
`./gradlew --no-daemon --console=plain test :app:assembleDebug` (erster Lauf ca. 5 min).
`android/local.properties` mit `sdk.dir=C:/Users/simon/AppData/Local/Android/Sdk` (gitignored).

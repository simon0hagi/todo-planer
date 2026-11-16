# AP9 Android-Planer – Stand

(Arbeitsdatei für eine mögliche Übergabe; der Orchestrator entfernt sie beim Zusammenführen.)

## Fertig (alle Schritte)

- **Schritt 1 – reine Logik + Tests** (`domain/planner/PlannerLogic.kt`, `PlannerGeometry.kt`;
  `PlannerLogicTest` 36, `PlannerGeometryTest` 8). Sommerzeit-Regel („Wanduhr-Raster“) im Kopf
  von `PlannerLogic.kt`.
- **Schritt 2 – Anzeige:** WIP-Oberfläche des 1. Agenten übernommen, kompiliert ohne Änderung.
  `PlannerViewModelTest` 12.
- **Schritt 3 – Einplanen …/Verschieben …/Entfernen/Erledigen/Rückgängig:** `PlannerActionsTest` 14.
- **Schritt 4 – Ziehen:** `PlannerDragTest` 8; Korrekturen am Raster nach Emulator-Test
  (Scrollstand bei geänderter erster Stunde, Randzone fürs Mitscrollen höchstens 1/6 der Höhe,
  schmale Blöcke zeigen nur den Beginn).
- **Schritt 5 – Emulator + Abgleich:** per Touch geprüft (Hineinziehen, Verschieben auch auf
  anderen Tag, Dauer ziehen, Menü, „Einplanen …“ aus Planer-Liste und Aufgabenzeile,
  „Verschieben …“, Rückgängig, Erledigen, Überlappung, Mitternacht, Wischen, Querformat/Woche).
  Abgleich mit lokalem Testserver: 5 `timeBlock`-Datensätze und eine Löschung kamen an.

Gesamt: app 154 / data 77 / core 319 Tests grün, `:app:assembleDebug` erfolgreich.

## Bauen

`export JAVA_HOME="/c/Program Files/Android/Android Studio/jbr"`, in `android/`:
`./gradlew --no-daemon --console=plain test :app:assembleDebug` (erster Lauf ca. 5 min).
`android/local.properties` mit `sdk.dir=C:/Users/simon/AppData/Local/Android/Sdk` (gitignored).

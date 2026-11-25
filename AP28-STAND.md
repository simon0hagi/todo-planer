# AP28 – Stand (Planer-Ablage nach Ordnern und Abschnitten, W15)

Zweig `worktree-agent-a632cf95e0a2b1e8f`, Basis `4bfc250` (Worktree stand auf `23db82f`, sauber, per Fast-Forward auf `4bfc250` gesetzt).

## Fertig
- Website: `groupCandidates` (reine Funktion, `web/src/features/planner/logic/planner.ts`), auf/zu-Helfer
  (`parseCollapsedKeys`, `serializeCollapsedKeys`, `toggleCollapsedKey`, `knownGroupKeys`), `trayGroups` im
  Planer-Zustand, Ablage mit Gruppen-Kopfzeilen, gemerkt unter `localStorage` `todo-planer.pref.planner.trayCollapsed`.
  Tests: Logik, Zustand, Oberfläche. Version 1.3.0. typecheck, lint, test (1078), build grün.

- Android (Code fertig, Lauf ausstehend): `groupCandidates`, `toggleCollapsedKey`, `knownGroupKeys` in
  `PlannerLogic.kt`, `DevicePrefs.trayCollapsed` (SharedPreferences `planner_tray_collapsed`, String-Set),
  `PlannerViewModel.toggleTrayGroup`, `PlannerTray.kt` mit Kopfzeilen, Tests, Version 1.4.0 (10400).

## Als Nächstes
- Android-Tests und Debug-Build grün bekommen.
- Sichtprüfung beider Apps.

## Offene Fragen / Entscheidungen
- In der **Suche** (flach, ohne Gruppen) zeigt die Zeile weiter den Ordner, weil dort keine Gruppe ihn zeigt.
- Die Anzahl in der Ordner-Kopfzeile zählt alle Einträge des Ordners samt Abschnitten.
- Abschnitts-Kopfzeilen haben weder Farbpunkt noch Symbol (Vorgabe nennt beides nur beim Ordner).
- Gemerkte Schlüssel gelöschter Projekte/Abschnitte fallen beim nächsten Umschalten weg.

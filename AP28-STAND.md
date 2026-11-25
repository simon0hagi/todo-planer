# AP28 – Stand (Planer-Ablage nach Ordnern und Abschnitten, W15)

Zweig `worktree-agent-a632cf95e0a2b1e8f`, Basis `4bfc250` (Worktree stand auf `23db82f`, sauber, per Fast-Forward auf `4bfc250` gesetzt).

## Fertig
- Website: `groupCandidates` (reine Funktion, `web/src/features/planner/logic/planner.ts`), auf/zu-Helfer
  (`parseCollapsedKeys`, `serializeCollapsedKeys`, `toggleCollapsedKey`, `knownGroupKeys`), `trayGroups` im
  Planer-Zustand, Ablage mit Gruppen-Kopfzeilen, gemerkt unter `localStorage` `todo-planer.pref.planner.trayCollapsed`
  (JSON-Liste). Version 1.3.0.
- Android: `groupCandidates`, `TrayGroup`, `toggleCollapsedKey`, `knownGroupKeys` in `PlannerLogic.kt`,
  `DevicePrefs.trayCollapsed` (SharedPreferences `planner_tray_collapsed`, String-Set),
  `PlannerViewModel.toggleTrayGroup`, `PlannerTray.kt` mit Kopfzeilen. Version 1.4.0 (10400).
- Tests: Web 1078 (vorher 1070), Android 889 (vorher 881), Server 88. typecheck, lint, build, assembleDebug grün.
- Sichtprüfung beider Apps mit Screenshots (Gruppen, eine zugeklappt, nach Neuladen/Neustart gemerkt, Suche flach).

## Als Nächstes
- Abnahme durch den Orchestrator.

## Entscheidungen
- In der **Suche** (flach, ohne Gruppen) zeigt die Zeile weiter den Ordner, weil dort keine Gruppe ihn zeigt.
- Die Anzahl in der Ordner-Kopfzeile zählt alle Einträge des Ordners samt Abschnitten.
- Abschnitts-Kopfzeilen haben weder Farbpunkt noch Symbol (Vorgabe nennt beides nur beim Ordner); sie sind
  eingerückt, ihre Zeilen ebenfalls.
- Gruppe einer Unteraufgabe = Projekt und Abschnitt ihrer Elternaufgabe (auch wenn die Elternaufgabe nicht in der
  Ablage steht). Gelöschte bzw. fremde Abschnitte zählen als „ohne Abschnitt“.
- Gemerkte Schlüssel gelöschter Projekte/Abschnitte fallen beim nächsten Umschalten weg (archivierte bleiben).
- Website: Ablage bleibt eine Liste `Aufgaben zum Einplanen`; je Ordner ein Eintrag mit Kopf-Schaltfläche
  (`aria-expanded`, `aria-label` „Arbeit, 12 Aufgaben, ausgeklappt“) und Unterlisten `Aufgaben in …`.

## Offene Fragen
- keine

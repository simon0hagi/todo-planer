# AP15 Filter (O6) – Stand

## Fertig
- `filterView` in `web/src/core/filter.ts` und `android/core/.../logic/FilterView.kt`, Läufer in
  beiden Testhilfen (18 Fälle grün).
- Web: Filter-Ansicht (`#/filter/<id>`), Verwaltung (`#/filters`), Editor-Dialog mit Vorschau,
  Seitenleiste und „Mehr“, Vorbelegung (Projekt/Label/Priorität nur eindeutig), Löschen mit
  Rückgängig, Nach oben/unten. Gegenprobe: Label-Ansicht und Suche ohne gewählte Sortierung nach
  `sortOrder`, `id` (Vorgabe jetzt „Eigene Reihenfolge“). 699 Tests, lint, build grün.
- Android: Filter-Ansicht (`ListSpec.Filter`), Verwaltung (`FiltersScreen`), Editor-Dialog mit
  Vorschau, Gruppe „Filter“ unter „Mehr“, Vorbelegung über `EditorRoute.priority`, Löschen mit
  Rückgängig, Nach oben/unten. Suche mit Sortierwahl (offene zuerst, darin `sortOrder`, `id`).
  645 Tests, assembleDebug grün.
- Sync-Probe Website ↔ Emulator: Filter auf der Website angelegt, auf Android gleiches Ergebnis;
  auf Android geändert, auf der Website sichtbar. Server-Kriterien ohne leere Listen.
- Aufgeräumt: beide Seiten entkoppelt, Server, Vite, Vorschau und Emulator beendet,
  Schlüssel- und Datendatei gelöscht.

## Als Nächstes
- Bericht an den Orchestrator; Review und Merge dort.

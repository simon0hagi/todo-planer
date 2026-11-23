# AP15 Filter (O6) – Stand

## Fertig
- `filterView` in `web/src/core/filter.ts` und `android/core/.../logic/FilterView.kt`, Läufer in
  beiden Testhilfen (18 Fälle grün).
- Web: Filter-Ansicht (`#/filter/<id>`), Verwaltung (`#/filters`), Editor-Dialog mit Vorschau,
  Seitenleiste und „Mehr“, Vorbelegung (Projekt/Label/Priorität nur eindeutig), Löschen mit
  Rückgängig, Nach oben/unten. Gegenprobe: Label-Ansicht und Suche ohne gewählte Sortierung nach
  `sortOrder`, `id` (Vorgabe jetzt „Eigene Reihenfolge“). 699 Tests, lint, build grün.

## Als Nächstes
- Android: Filter-Ansicht, Editor, „Mehr“, Verwaltung; Gegenprobe Label/Suche.
- Sync-Probe Website ↔ Emulator.

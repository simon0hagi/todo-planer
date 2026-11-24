# AP22 Feinschliff – Stand

Zweig `worktree-agent-ap22`, Basis `2525db9`. Alle vier Punkte fertig, Bericht an den Orchestrator.

## Fertig
- Suche: Android mit Schalter „Erledigte einbeziehen“ (Vorgabe aus, nur für die laufende Suche).
  Beide Apps: sichtbare Treffer zuerst, dann die übrigen, je Teil nach der gewählten Sortierung.
  Website angeglichen (mischte vorher Erledigte mit offenen). Gleiche Testfälle in beiden Apps.
- Rückgängig-Leiste im Planer: in beiden Apps im Seitenfluss unter dem Raster (schmal über, breit
  neben der Einplan-Liste); nichts wird verdeckt.
- Version: Website aus `web/package.json` (Vite `define`), Android aus `versionName`/`versionCode`
  (BuildConfig). Tests in beiden Apps.
- Dunkles Design: Kontraste gerechnet, Mängel behoben (Feldränder Web, accent-color, Block-Uhrzeit,
  Android-Schema nur Tabellenfarben, Benachrichtigungs-Akzent, Leisten-Scrims).
- Sichtprüfung: Emulator und Browser, hell/dunkel, schmal/breit. Aufgeräumt.

## Als Nächstes
- Abnahme durch den Orchestrator.

## Offene Fragen
- Hell: Feldränder (Trennlinie 1,26:1), Orange/P2 als Symbol (2,73:1), Prioritätstext im Board-Chip
  (P2 2,40:1) und Android-Container (#CCFBF1, outline #8A8580) liegen außerhalb der Tabelle bzw.
  unter dem Maßstab; nicht geändert, weil AP22 nur dunkel verlangt.

## Testzahlen
- Web 906 (vorher 896), Android 778 (vorher 770), Server 88 (unverändert, nur Kontrolle)

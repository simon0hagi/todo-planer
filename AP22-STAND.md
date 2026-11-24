# AP22 Feinschliff – Stand

Zweig `worktree-agent-ap22`, Basis `2525db9`.

## Fertig
- Suche: Android mit Schalter „Erledigte einbeziehen“ (Vorgabe aus, nur im ViewModel der laufenden
  Suche). Beide Apps: offene (sichtbare) Treffer zuerst, dann die übrigen; je Teil die gewählte
  Sortierung. Website angeglichen (vorher mischte sie Erledigte mit offenen). Tests in beiden Apps.
- Rückgängig-Leiste im Planer: Android und Website zeigen sie im Seitenfluss unter dem Raster, also
  über (schmal) bzw. neben (breit) der Einplan-Liste. Nichts wird verdeckt. Web-Tests.

## Als Nächstes
- Versionsanzeige (Web `define` aus package.json, Android BuildConfig) mit Tests
- Dunkles Design durchsehen, Kontraste rechnen, beheben
- Sichtprüfung mit Screenshots (Emulator, Browser schmal/breit, hell/dunkel)

## Offene Fragen
- Vorgabe „An: offene zuerst, dann erledigte, wie auf der Website“: Die Website tat das vorher
  nicht; sie wurde angeglichen.

## Testzahlen
- Web 904 (vorher 896), Android 776 (vorher 770)

# AP22b – Stand

Zweig `worktree-agent-ap22b`, Basis `17aff97`. **Fertig, wartet auf Abnahme.**

## Fertig
- Website: `--field-border` = #8A8580 (beide Modi), Orange hell #C76A0A, Abdunklung `--scrim`
  (hell 40 %, dunkel 60 %) im Modal (Dialoge, Editor-Blatt, Befehlspalette), Kontrollkästchen und
  Optionsfelder selbst gezeichnet mit Feldrand, Board-Prioritäts-Chip: Farbe nur am Fähnchen.
- Android: hell nur Tabellenfarben (auch Fixed-, Tertiary- und Error-Container), outline = Feldrand
  in beiden Modi, Orange #C76A0A, `FieldColors` für Checkbox/RadioButton, Suchfeld-Unterstrich =
  outline, Board-Chip und Labelnamen: Farbe nur am Symbol, Abdunklung per Theme-Überlagerung
  (`AppActivity.dialogDimStyle`), im Emulator nachgemessen (#969695 hell, #090908 dunkel).
- Tests: Web `src/app/theme.test.ts` + Board-Test „Farben (AP22b)“ (939 grün), Android
  `ui/theme/ThemeColorsTest` (782 grün). Beide lesen die Tabelle aus `docs/UI-LEITFADEN.md`.
- Screenshots Web (breit/schmal, hell/dunkel) und Android (hell/dunkel) im Scratchpad
  `shots-ap22b`. Emulator-Testdaten zurückgesetzt (Haushalt wieder Liste), Vite beendet.

## Als Nächstes
- Abnahme durch den Orchestrator.

## Offene Fragen
- Hell sind „Fläche“ und „Fläche erhöht“ gleich (#FFFFFF, 1,04:1 zum Hintergrund). Android-Banner
  „archiviert“ (surfaceVariant) hebt sich hell nicht mehr ab (vorher #F0EFEE).
- Auswahl-Chips (Filter-Editor, Wochentage, Priorität; Android FilterChip) haben ungewählt den
  Rand „Trennlinie“ (1,26:1). Zählen sie als „Auswahl“ im Sinne von Feldrand?
- `Shortcuts.test.tsx` „arbeiten im Board über die Spalten hinweg“ schlägt gelegentlich fehl
  (etwa 1 von 5 Läufen), auch auf der Basis 17aff97 – kein AP22b-Fehler.

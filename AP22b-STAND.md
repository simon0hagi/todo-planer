# AP22b – Stand

Zweig `worktree-agent-ap22b`, Basis `17aff97`.

## Fertig
- Website: `--field-border` = #8A8580 (beide Modi), Orange hell #C76A0A, Abdunklung `--scrim`
  (hell 40 %, dunkel 60 %) im Modal (auch Befehlspalette), Kontrollkästchen/Optionsfelder selbst
  gezeichnet mit Feldrand, Board-Prioritäts-Chip: Farbe nur am Fähnchen.
- Web-Tests: `src/app/theme.test.ts` (Tabelle aus dem Leitfaden gegen theme.css, Kontraste),
  Board-Test „Farben (AP22b)“.

- Android: Theme.kt hell nur Tabellenfarben (auch Fixed/Tertiary/Error-Container), outline =
  Feldrand beide Modi, Orange #C76A0A, `FieldColors` für Checkbox/RadioButton, Suchfeld-Unterstrich
  = outline, Board-Chip und Labels: Farbe nur am Symbol, Abdunklung per Theme-Überlagerung
  (`AppActivity.dialogDimStyle`). Test `ui/theme/ThemeColorsTest` (Tabelle aus dem Leitfaden).
- Tests grün: Web 939, Android 782.
- Web-Screenshots breit hell/dunkel in scratchpad/shots-ap22b.

## Als Nächstes
- Web-Screenshots schmal, Android-Screenshots (Emulator zk-test), Pixelprüfung Abdunklung Android.

## Offene Fragen
- `Shortcuts.test.tsx` „arbeiten im Board über die Spalten hinweg“ schlägt gelegentlich fehl
  (etwa 1 von 5 Läufen), auch auf der Basis 17aff97 – kein AP22b-Fehler.

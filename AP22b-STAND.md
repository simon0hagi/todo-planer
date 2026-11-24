# AP22b – Stand

Zweig `worktree-agent-ap22b`, Basis `17aff97`.

## Fertig
- Website: `--field-border` = #8A8580 (beide Modi), Orange hell #C76A0A, Abdunklung `--scrim`
  (hell 40 %, dunkel 60 %) im Modal (auch Befehlspalette), Kontrollkästchen/Optionsfelder selbst
  gezeichnet mit Feldrand, Board-Prioritäts-Chip: Farbe nur am Fähnchen.
- Web-Tests: `src/app/theme.test.ts` (Tabelle aus dem Leitfaden gegen theme.css, Kontraste),
  Board-Test „Farben (AP22b)“.

## Als Nächstes
- Android: Theme.kt hell nur Tabellenfarben, outline = Feldrand, Orange, Abdunklung, Prioritätstext.
- Kontrasttabelle nachrechnen, Screenshots Web und Android.

## Offene Fragen
- `Shortcuts.test.tsx` „arbeiten im Board über die Spalten hinweg“ schlägt gelegentlich fehl
  (etwa 1 von 5 Läufen) – prüfen, ob schon auf der Basis.

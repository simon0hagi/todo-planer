# AP17 Stand

## Fertig
- Kürzel-Mechanismus (`web/src/app/shortcuts/`): rules.ts (Ausschlussregel), prefs.ts (Einstellung), commands.ts (Tabelle, Palette-Einträge, Filter), ShortcutsProvider.tsx (Hörer, Zustand), CommandPalette.tsx, ShortcutHelp.tsx
- Neu-Dialoge aus der Seitenleiste in `app/CreateDialogs.tsx` verschoben (gemeinsam mit Palette)
- data-Attribute an TaskRow und Board-Karte, Einstellungen -> Tastatur
- Tests: 795 grün (vorher 726); typecheck, lint, build grün
- Händische Probe im Browser (Port 5187) durchgespielt, Vite beendet

## Als Nächstes
- Abnahme und Zusammenführen durch den Orchestrator

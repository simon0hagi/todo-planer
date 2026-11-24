# AP18 Stand (Teilen an, nur Android)

Zweig `worktree-agent-ap18`, Worktree `C:\ClaudeTesting\todo-planer\.claude\worktrees\agent-ap18`, Basis `a1d09dc`.

## Fertig (alles)
- Schritt 1: `domain/ShareParsing.kt` + `ShareParsingTest` (20 Tests).
- Schritt 2: EditorRoute `title`/`description`, Entwurf per SavedStateHandle (`EditorDraftCodec`, `savedAppViewModel`, `editorViewModel(route)`), 4 neue Editor-Tests.
- Schritt 3: `AppActivity` (Basis), `ShareActivity` (+Manifest), `ui/share/ShareRoot.kt`, Strings, `ShareIntentTest` (6). 693 Tests grün, assembleDebug grün.
- Schritt 4: Emulator-Probe bestanden (Screenshots im Scratchpad der Sitzung), Emulator beendet.

## Emulator-Befund
- Chrome im AVD wird von „YouTube-Zeitkonto“ (de.privat.zeitkonto, PauseActivity „Willst du jetzt wirklich Test öffnen?“) gesperrt.
  Nicht angefasst → Teilen direkt aus Chrome nicht geprüft; Ersatz: gleicher Intent wie Chrome (TEXT=URL, SUBJECT=Titel)
  über `am start` ohne Komponente → System-Auswahl „Share“ → ToDo-Planer → Speichern → Aufgabe im Eingang.

## Als Nächstes
- Abnahme durch den Orchestrator.

## Hintergrundprozesse
- keine (Emulator mit `adb emu kill` beendet)

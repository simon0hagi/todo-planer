# AP18 Stand (Teilen an, nur Android)

Zweig `worktree-agent-ap18`, Worktree `C:\ClaudeTesting\todo-planer\.claude\worktrees\agent-ap18`, Basis `a1d09dc`.

## Fertig
- Schritt 2: EditorRoute `title`/`description`, Entwurf per SavedStateHandle (`EditorDraftCodec`, `savedAppViewModel`, `editorViewModel(route)`), 4 neue Editor-Tests.
- Schritt 1: `domain/ShareParsing.kt` + `ShareParsingTest` (20 Tests, grün).

## Als Nächstes
2. (erledigt)
3. `ShareActivity` (exportiert, singleTask, eigene taskAffinity, autoRemoveFromRecents), Manifest-Filter
   SEND text/plain, gemeinsame Basis mit MainActivity (Locale, Theme), Toasts „Nichts zum Übernehmen“ /
   gespeichert; neuer Share bei offenem Editor: ersetzen bzw. Rückfrage, wenn geändert.
4. Voller Build/Tests, Emulator-Probe (zk-test), Screenshots im Scratchpad, `adb emu kill`.

## Hintergrundprozesse
- keine

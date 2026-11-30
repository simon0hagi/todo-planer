# AP31 web – status

Branch `worktree-agent-a385ec4e180361de7`, base `3e7e45e` (fast-forwarded from `d09fe53`;
`git reset --hard` was denied, `merge --ff-only` used instead – same result).

**State: PAUSED on user request (orchestrator relay).** Work is WIP; `npm run typecheck` is not
green yet (remaining callers of the formatters still lack the `lang` argument, see Next).
No dev server, Vite or Chrome was started yet, so nothing is left running.

## Done
- `npm ci` in `web/`
- i18n infrastructure in `web/src/app/i18n/`: `language.ts` (`resolveLanguage`, choice in
  `localStorage` `todo.language`, store via `useSyncExternalStore`, `applyDocumentLanguage`),
  `plural.ts`, `index.ts` (`useT`, `useLanguage`, `currentTexts`, `texts`), typed catalogs
  `en.ts` (base) and `de.ts` (`Catalog` type derived from `en`)
- `src/testSetup.ts`: browser language German in all tests (old German assertions stay valid)
- formatters take the language: `features/shared/format.ts`, `features/planner/format.ts`
  (British English, 24-hour clock)
- converted to catalogs: Shell, PageHeader (+ sort select), ListPages, Boot, CreateDialogs,
  UpdateBar, undo (snackbar + Undo), Modal, settings (pairing, SettingsPage incl. new
  „Sprache“ / "Language" row System / Deutsch / English), notify (logic + PermissionUi),
  TaskRow, TaskList, useTaskActions, taskIndex, project dialogs, ManagePages,
  useCatalogActions, ProjectPage, task editor (fields, TaskEditor, validation)
- planner: `planner` catalog section (en/de) and `usePlannerActions.ts` undo messages

## Next
- planner screens: PlannerPage, PlannerGrid, PlannerTray, ScheduleDialog, SplitDialog
- remaining screens: board (ProjectBoard, ViewModeToggle, useBoardDrag, logic), completed,
  trash, filters, templates, shortcuts (CommandPalette, ShortcutHelp, provider, commands,
  rules, prefs), QrCode, exportData, demo data (build in current language), check sync/*,
  editorNav, excerpt, useDragReorder announcements
- fix tests broken by signature changes (`ap29.test.tsx` imports removed constants
  `DURATION_RANGE` / `DURATION_UNKNOWN`; format calls in existing tests)
- `<html lang>` and manifest (`manifest.webmanifest` en + `manifest.de.webmanifest`),
  `applyDocumentLanguage()` in `main.tsx`, version 1.6.0
- new tests (resolveLanguage, catalog completeness, English formatting, English screens +
  one German screen, live switch in settings, German-text scan)
- typecheck / test / lint / build; server tests as a check
- append wording lines to the shared wording file
- visual check (en/de screenshots, System with de-AT and en-US), clean-up

## Open questions
- none yet

## Decisions after AP31 (draft, web)
- English uses US spelling "Color" and typographic quotes/apostrophes.
- `<title>` in `index.html` is the product name only; pages set `document.title` from
  translated titles.
- German keeps "n Aufgaben" without singular handling where old tests assert it.
- Wording candidates (to be appended to the shared file): Farbe | Color;
  Erledigt, kommt wieder | Completed, repeats; Zum Zeitpunkt | At the time;
  Abstand | Time before; Sichtbar ab | Visible from; noch X | X left;
  Einplanen (n) | To schedule (n); Ins Raster ziehen oder anklicken | Drag into the grid or click.

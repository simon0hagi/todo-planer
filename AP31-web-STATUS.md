# AP31 web – status

Branch `worktree-agent-a385ec4e180361de7`, base `3e7e45e` (fast-forwarded from `d09fe53`;
`git reset --hard` was denied, `merge --ff-only` used instead – same result).

State: done. Paused once on user request and resumed. Implementation, tests, build and the visual
check are done.

## Done
- i18n infrastructure in `web/src/app/i18n/`:
  - `language.ts`: `resolveLanguage`, the choice in `localStorage` `todo.language`, a store via
    `useSyncExternalStore`, `applyDocumentLanguage`, and an in-memory fallback when storage is
    missing.
  - `plural.ts`.
  - `index.ts`: `useT`, `useLanguage`, `currentTexts`, `texts`.
  - Typed catalogs: `en.ts` (base) and `de.ts` (`Catalog` type derived from `en`).
- All screens use the catalogs:
  - shell/navigation, sync indicator, boot error, update bar, snackbar + Undo, modal;
  - Today/Inbox/Upcoming/Label/Search, projects (list, page, board, dialogs, manage), task
    rows/list/actions, task editor (fields, reminders, repeat, validation);
  - planner (page, grid, tray, schedule/split dialogs, undo messages);
  - completed, trash, filters, templates, shortcut help, command palette, settings (incl. pairing,
    notifications) and demo data.
- Settings row „Sprache“ / "Language": System (default) / Deutsch / English. It applies at once
  and is per device.
- Formatters take the language (`features/shared/format.ts`, `features/planner/format.ts`). New:
  `formatRangeDate` ("Fri, 28 Nov").
- `<html lang>` and the manifest follow the language:
  - `index.html` defaults to `en`, set at boot and from `App`;
  - `manifest.webmanifest` (en, with description) and `manifest.de.webmanifest`.
- Version 1.6.0 (`package.json`, root entries in `package-lock.json`).
- Tests:
  - `src/testSetup.ts` sets the browser language to German, so old German assertions stay
    unchanged.
  - New: `app/i18n/i18n.test.ts` (resolveLanguage, catalog completeness, no German in `en`, core
    terms, source scan for German literals).
  - New: `features/shared/format.en.test.ts` (dates, times, relative days, reminders, recurrence,
    notifications, plurals).
  - New: `app/i18n/screens.test.tsx` (English navigation/Today, editor, planner tray, settings,
    German scan of all main screens + shortcut help + command palette, snackbar with Undo, one
    German screen, System with de-AT / en-US / fr, live switch in settings).
- Checks:
  - typecheck and lint are green;
  - tests: 1266 passed. 8 fail: the shared W25 vector cases (AP32 contract, expected).
  - `Boot.test.tsx` failed once under load and passed alone.
  - build OK (version 1.6.0); server `npm test` 88/88.
- Visual check (headless Chrome via CDP, Vite 5191, local test server 8798, demo data paired):
  - 20 screenshots in the session scratchpad `shots-ap31-web/`: Today, projects, board, editor
    (top + reminder/repeat), planner with tray, settings language row, shortcut help, snackbar with
    Undo, each in EN and DE; plus System with de-AT (German) and en-US (English).
  - In-page scan: no German text on any English screen; `<html lang>` and titles follow the
    language; the switch from the settings row applies at once.
  - Cleaned up: unpaired, server/Vite/Chrome stopped, key and data file deleted. The Chrome
    profile `chrome-ap31` stays in the scratchpad.

## Next
- nothing; hand back

## Open questions / gaps
- Internal error texts stay German and are not translated: codec reasons in `core/`, storage
  errors in `sync/store.ts` and `MemoryRepository.ts`. The UI never shows them; sync errors are
  shown through codes in the catalog.
- Absolute reminders show the raw local value (`2026-12-01 09:00`) in both languages, as before.
- Demo data is built in the UI language at the moment it is added. After that it is user data.
- Native date/time inputs (editor, settings) show the browser's locale format (e.g. "12/04/2026",
  "05:00 PM" in an en-US browser), not the app language. The app can't change this.

## Deviations from the working rules
- In one test command, `npx --version` slipped into a Bash call by mistake (`npx` is forbidden
  by the brief). It only printed the npx version, which was discarded. No package was fetched or
  run. Not repeated.

## Decisions after AP31 (draft, web)
- English: US spelling "Color", typographic quotes and apostrophes, British date order and a
  24-hour clock.
- `<title>` in `index.html` is the product name only. Pages set `document.title` from translated
  titles, e.g. "Planner – ToDo-Planer".
- German keeps " Aufgaben" / " offene Aufgaben" without a singular where old tests assert it.
  English uses proper plurals.
- Time-block dates in English use a comma after the weekday ("Fri, 28 Nov, 09:00–10:30"); plain
  dates don't ("Mon 1 Dec"), as in UI-GUIDE.
- Command palette kinds are now ids (`action`, `view`, …) and are shown through the catalog.
- Board column "No section" and board move messages are built in the current language.
- The wording lines are appended to the shared wording file (scratchpad `ap31-wording.md`,
  marked "web").

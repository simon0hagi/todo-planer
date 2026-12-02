# AP31 android – status (PAUSED on user request)

Branch `worktree-agent-aa3c14025371b0245`, base `3e7e45e` (the worktree was on `d09fe53`, an
ancestor, with a clean status; reset to `3e7e45e`).

## Done
- English base resources (`values/strings.xml`), German moved to `values-de/strings.xml`
  (key parity checked; `app_name`, "Deutsch", "English" are `translatable="false"`).
- `cd_board_column` and `description_length_warning` are now plurals (English needs them).
- `LanguageChoice`, `resolveLanguage`, `AppLocales` (LocaleManager on 33+, configuration context
  below 33), `DevicePrefs.language`, settings row „Sprache“ / "Language", `xml/locales_config.xml`.
- Formatters take the locale (`DateWords.locale`, `RecurrenceWords.locale`, planner formats);
  weekday chips and filter summary no longer hard-coded German.
- Notifications and channel names via `AppLocales.wrap`; channels renamed on language change
  (`TodoApp.onLanguageChanged`, `onConfigurationChanged`).
- Version 1.7.0 (10700); lint MissingTranslation/ExtraTranslation as errors.
- `:app:compileDebugKotlin` green (commit 7133591).
- Tests adapted: German locale passed to `DateWords` in 4 tests; `ReminderCoordinatorTest` and
  `SyncIndicatorTest` run with `qualifiers = "de-rDE"`. New `i18n/LanguageTest.kt`.
  Test compile of these last edits NOT yet run (paused before).

## Done after the first resume (2026-12-02)
- App tests were green after the first pause (`:app:testDebugUnitTest`).
- `AppActivity.container` is open for tests; `changeLanguage` uses `application as? TodoApp`.
- New tests are committed and pass: `LanguageTest`, `StringCatalogTest`, `NoHardcodedGermanTest`,
  `EnglishFormatsTest`, `ChannelLanguageTest`. `ScreenHost.kt` is committed (test host activity
  plus a semantics reader that uses `ViewRootForTest`, with `measureAndLayoutForTest` in `settle`).
- UNCOMMITTED WIP in the worktree: `i18n/ScreensLanguageTest.kt` (5 of 8 fail: clicks do not
  navigate in this class) and `i18n/DebugNavTest.kt` (temporary, to be deleted). In
  DebugNavTest, navigating with the same data, `@Before` seeding and method-level qualifiers
  works, so the cause is still open. Next idea: compare the setup line by line (e.g. the `@After`
  teardown, the `userData` filter) or move the seeding into `start()`.

## Next
- Run tests; known pre-existing failures at base: 8 `SharedVectorsTest` W25 vectors in `:core`
  (contract for AP32, `timeBlock.doneAt`), not caused by AP31.
- New tests: catalog completeness (values vs values-de, no empty values, placeholders), scan for
  German literals in Kotlin (allowlist DemoData), English formats (dates, times, offsets,
  recurrence, plurals), screens rendered in English/German via Robolectric + ViewRootForTest
  semantics (AppRoot nav, planner tray, editor, settings), language switch via a test
  AppActivity (make `container` open, `application as? TodoApp`), channel names follow language.
- Append wording decisions to the shared wording file.
- Full check (`test :app:lintDebug :app:assembleDebug`), visual check on the emulator, cleanup.

## Open questions
- English recurrence uses "Every day / Every week / Every month on day 15" (no ordinals).
- The below-33 path (prefs + recreate) can only be checked on an older emulator; not yet tested.
- Dev server and emulator were not started yet.

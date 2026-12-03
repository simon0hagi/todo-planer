# AP31 android – status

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
- Tests: existing German assertions run in German (`Locale.GERMANY` / `qualifiers = "de-rDE"`).
  New: `LanguageTest`, `StringCatalogTest`, `NoHardcodedGermanTest`, `EnglishFormatsTest`,
  `ChannelLanguageTest`, `ScreensLanguageTest` (8 cases; editor, planner and settings are rendered
  directly because navigation clicks did not navigate reliably under Robolectric).
  `DebugNavTest.kt` deleted.
- English strings aligned with the web wording (Trash, "Without deadline", "Earlier/Later period",
  "Permanently remove after"); android lines appended to the shared wording file.
- Lint: 3 errors in pre-existing code (introduced in 4ea5012 and 45738d4, not by AP31) fixed
  without behaviour change: `TrashScreen` uses `LocalResources`, `ScheduleDialog` and
  `TaskListScreen` collect the StateFlow with `collectAsStateWithLifecycle`.

## Known red
- 8 `SharedVectorsTest` (W25) cases in `:core` (contract for AP32, agreed to stay red).

## Next
- Full check green apart from the W25 cases, then emulator visual check, clean-up, report.

## Open questions
- English recurrence uses "Every day / Every week / Every month on day 15" (no ordinals).
- The below-33 path (prefs + recreate) can only be checked on an older emulator; not tested.

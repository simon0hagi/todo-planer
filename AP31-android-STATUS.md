# AP31 android – status

Branch `worktree-agent-aa3c14025371b0245`, base `3e7e45e` (the worktree was on `d09fe53`, an
ancestor, with a clean status; reset to `3e7e45e`).

## Done
- English base resources (`values/strings.xml`), German moved to `values-de/strings.xml`.
- `LanguageChoice`, `resolveLanguage`, `AppLocales` (LocaleManager on 33+, configuration context below).
- `DevicePrefs.language`, settings row „Sprache“ / "Language", `localeConfig`.
- Formatters take the locale; notifications and channel names in the UI language.
- Version 1.7.0 (10700); lint MissingTranslation/ExtraTranslation as errors.

## Next
- Tests (resolveLanguage, catalog completeness, English formats, screens, switching, channels).
- Full check run, visual check on the emulator.

## Open questions
- none yet

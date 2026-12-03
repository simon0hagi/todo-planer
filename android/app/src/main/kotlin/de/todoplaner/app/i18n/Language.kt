package de.todoplaner.app.i18n

import java.util.Locale

/*
 * UI language (AP31, W26): pure functions, testable on the JVM. The Android side lives in
 * AppLocales.kt.
 */

/** What the user picked in the settings row "Language"; [SYSTEM] is the default. */
enum class LanguageChoice { SYSTEM, GERMAN, ENGLISH }

/** The two UI languages. */
enum class AppLanguage(val tag: String) {
    DE("de"),
    EN("en"),
    ;

    /**
     * Locale for formats and Material components: German as before (`de-DE`), English with British
     * conventions (`en-GB`: 24-hour clock, day before month, week starts on Monday).
     */
    val locale: Locale
        get() = when (this) {
            DE -> Locale.GERMANY
            EN -> Locale.UK
        }
}

/**
 * Language to show: an explicit choice wins; with [LanguageChoice.SYSTEM] the first preferred
 * system language decides (`de`, `de-DE`, `de-AT`, `de-CH` … → German, anything else or nothing →
 * English).
 */
fun resolveLanguage(choice: LanguageChoice, systemTags: List<String>): AppLanguage = when (choice) {
    LanguageChoice.GERMAN -> AppLanguage.DE
    LanguageChoice.ENGLISH -> AppLanguage.EN
    LanguageChoice.SYSTEM -> {
        val first = systemTags.firstOrNull()?.trim()?.lowercase(Locale.ROOT).orEmpty()
        if (first == "de" || first.startsWith("de-") || first.startsWith("de_")) AppLanguage.DE else AppLanguage.EN
    }
}

/** Per-app locale tags for Android 13+ (`LocaleManager`): `""` = follow the system. */
fun LanguageChoice.localeTags(): String = when (this) {
    LanguageChoice.SYSTEM -> ""
    LanguageChoice.GERMAN -> AppLanguage.DE.tag
    LanguageChoice.ENGLISH -> AppLanguage.EN.tag
}

/**
 * Choice from the per-app locale list of Android 13+ (also set from the system's app language
 * page): empty → [LanguageChoice.SYSTEM], `de…` → German, anything else → English.
 */
fun choiceFromLocaleTags(tags: List<String>): LanguageChoice {
    val first = tags.firstOrNull()?.takeIf { it.isNotBlank() } ?: return LanguageChoice.SYSTEM
    return if (resolveLanguage(LanguageChoice.SYSTEM, listOf(first)) == AppLanguage.DE) LanguageChoice.GERMAN else LanguageChoice.ENGLISH
}

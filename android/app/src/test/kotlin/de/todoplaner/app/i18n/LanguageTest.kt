package de.todoplaner.app.i18n

import org.junit.Assert.assertEquals
import org.junit.Test
import java.util.Locale

/** UI language (UI-GUIDE "Requirements for AP31"). */
class LanguageTest {
    @Test
    fun `system language decides with the default choice`() {
        assertEquals(AppLanguage.DE, resolveLanguage(LanguageChoice.SYSTEM, listOf("de-AT")))
        assertEquals(AppLanguage.DE, resolveLanguage(LanguageChoice.SYSTEM, listOf("de")))
        assertEquals(AppLanguage.DE, resolveLanguage(LanguageChoice.SYSTEM, listOf("de-DE", "en-US")))
        assertEquals(AppLanguage.DE, resolveLanguage(LanguageChoice.SYSTEM, listOf("de-CH")))
        assertEquals(AppLanguage.EN, resolveLanguage(LanguageChoice.SYSTEM, listOf("en-US")))
        assertEquals(AppLanguage.EN, resolveLanguage(LanguageChoice.SYSTEM, listOf("fr")))
        assertEquals(AppLanguage.EN, resolveLanguage(LanguageChoice.SYSTEM, emptyList()))
    }

    @Test
    fun `only the first preferred language counts`() {
        assertEquals(AppLanguage.EN, resolveLanguage(LanguageChoice.SYSTEM, listOf("fr-FR", "de-DE")))
        assertEquals(AppLanguage.EN, resolveLanguage(LanguageChoice.SYSTEM, listOf("dsb")))
    }

    @Test
    fun `explicit choice wins`() {
        assertEquals(AppLanguage.EN, resolveLanguage(LanguageChoice.ENGLISH, listOf("de-AT")))
        assertEquals(AppLanguage.DE, resolveLanguage(LanguageChoice.GERMAN, listOf("en-US")))
        assertEquals(AppLanguage.DE, resolveLanguage(LanguageChoice.GERMAN, emptyList()))
    }

    @Test
    fun `locales use German and British conventions`() {
        assertEquals(Locale.GERMANY, AppLanguage.DE.locale)
        assertEquals(Locale.UK, AppLanguage.EN.locale)
    }

    @Test
    fun `per-app locale tags round trip`() {
        LanguageChoice.entries.forEach { choice ->
            val tags = choice.localeTags().takeIf { it.isNotEmpty() }?.let { listOf(it) }.orEmpty()
            assertEquals(choice, choiceFromLocaleTags(tags))
        }
        assertEquals(LanguageChoice.GERMAN, choiceFromLocaleTags(listOf("de-AT")))
        assertEquals(LanguageChoice.ENGLISH, choiceFromLocaleTags(listOf("en-GB")))
        assertEquals(LanguageChoice.SYSTEM, choiceFromLocaleTags(listOf("")))
    }
}

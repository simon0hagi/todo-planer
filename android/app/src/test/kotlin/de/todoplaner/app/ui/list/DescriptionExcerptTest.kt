package de.todoplaner.app.ui.list

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Beschreibungsauszug (W13), gleiche Fälle wie web/src/features/tasks/excerpt.test.ts. */
class DescriptionExcerptTest {
    @Test
    fun `empty or blank description has no excerpt`() {
        assertNull(descriptionExcerpt("", ExcerptPlace.LIST))
        assertNull(descriptionExcerpt("  \n\n \t", ExcerptPlace.BOARD))
    }

    @Test
    fun `plain text becomes one line with collapsed whitespace`() {
        assertEquals(Excerpt(listOf("Erst das und dann das"), false), descriptionExcerpt("Erst  das\nund   dann\n\ndas", ExcerptPlace.LIST))
        assertEquals(Excerpt(listOf("Kurz"), false), descriptionExcerpt("Kurz", ExcerptPlace.BOARD))
    }

    @Test
    fun `bullets keep their lines and text before them is a line of its own`() {
        val text = "Einkaufen für\ndas Fest:\n- Brot\n  * Käse\n• Wein\n\n1. Kerzen\nDanach aufräumen"
        assertEquals(
            ExcerptSplit(listOf("Einkaufen für das Fest:", "- Brot", "* Käse", "• Wein", "1. Kerzen", "Danach aufräumen"), list = true, cut = false),
            splitExcerpt(text),
        )
    }

    @Test
    fun `lists show up to three lines, the board up to four, last one with ellipsis`() {
        val text = "- a\n- b\n- c\n- d\n- e"
        assertEquals(Excerpt(listOf("- a", "- b", "- c…"), true), descriptionExcerpt(text, ExcerptPlace.LIST))
        assertEquals(Excerpt(listOf("- a", "- b", "- c", "- d…"), true), descriptionExcerpt(text, ExcerptPlace.BOARD))
        assertEquals(Excerpt(listOf("- a", "- b", "- c"), true), descriptionExcerpt("- a\n- b\n- c", ExcerptPlace.LIST))
    }

    @Test
    fun `no bullet without a space after the marker`() {
        assertEquals(Excerpt(listOf("-5 Grad 2.5 kg"), false), descriptionExcerpt("-5 Grad\n2.5 kg", ExcerptPlace.LIST))
    }

    @Test
    fun `at most 200 characters, cut text ends with ellipsis`() {
        assertEquals(listOf("x".repeat(200) + "…"), descriptionExcerpt("x".repeat(250), ExcerptPlace.LIST)?.lines)
        val emoji = "😀".repeat(201)
        val line = descriptionExcerpt(emoji, ExcerptPlace.LIST)!!.lines.single()
        assertEquals(201, line.codePointCount(0, line.length))
    }
}

package de.todoplaner.app.ui.format

import org.junit.Assert.assertEquals
import org.junit.Test

/** Erinnerungstexte wie auf der Website (`formatOffset`, UI-LEITFADEN „Vorgaben für AP30“, W18). */
class OffsetFormatTest {
    private val words = OffsetWords(
        atTime = "Zum Zeitpunkt", oneDay = "1 Tag vorher", days = "%1\$d Tage vorher", before = "%1\$s vorher",
        oneWeek = "1 Woche vorher", weeks = "%1\$d Wochen vorher",
    )

    @Test
    fun `minutes and hours`() {
        assertEquals("Zum Zeitpunkt", formatOffset(0, words))
        assertEquals("10 min vorher", formatOffset(10, words))
        assertEquals("1 h vorher", formatOffset(60, words))
        assertEquals("1 h 30 min vorher", formatOffset(90, words))
        assertEquals("2 h vorher", formatOffset(120, words))
    }

    @Test
    fun `whole days instead of 48 h`() {
        assertEquals("1 Tag vorher", formatOffset(1440, words))
        assertEquals("2 Tage vorher", formatOffset(2880, words))
        // Krumme Werte bleiben eine Dauer.
        assertEquals("25 h vorher", formatOffset(1500, words))
    }

    @Test
    fun `whole weeks as in the settings picker (AP32)`() {
        assertEquals("1 Woche vorher", formatOffset(10080, words))
        assertEquals("2 Wochen vorher", formatOffset(20160, words))
        assertEquals("4 Wochen vorher", formatOffset(40320, words))
        // Not a multiple of a week: still days.
        assertEquals("8 Tage vorher", formatOffset(11520, words))
    }
}

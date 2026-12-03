package de.todoplaner.app.ui.format

import de.todoplaner.core.logic.formatDuration
import org.junit.Assert.assertEquals
import org.junit.Test
import java.time.LocalDate
import java.time.LocalTime

/** Formate nach UI-GUIDE.md, Abschnitt „Datum und Zeit“. */
class FormattersTest {
    private val today = LocalDate.of(2026, 11, 15) // Sonntag
    private val words = DateWords(today = "Heute", tomorrow = "Morgen", yesterday = "Gestern", locale = java.util.Locale.GERMANY)

    @Test
    fun `relative dates`() {
        assertEquals("Heute", formatDeadline(today, null, today, words))
        assertEquals("Morgen 14:30", formatDeadline(today.plusDays(1), LocalTime.of(14, 30), today, words))
        assertEquals("Gestern", formatDeadline(today.minusDays(1), null, today, words))
        assertEquals("Mittwoch", formatDeadline(LocalDate.of(2026, 11, 18), null, today, words))
    }

    @Test
    fun `absolute dates`() {
        assertEquals("Mi., 25. Nov.", formatDeadline(LocalDate.of(2026, 11, 25), null, today, words))
        assertEquals("Fr., 13. Nov.", formatDeadline(LocalDate.of(2026, 11, 13), null, today, words))
        assertEquals("18. Nov. 2027", formatDeadline(LocalDate.of(2027, 11, 18), null, today, words))
    }

    @Test
    fun `24 hour time and durations`() {
        assertEquals("09:05", formatTime(LocalTime.of(9, 5)))
        assertEquals("45 min", formatDuration(45))
        assertEquals("1 h 30 min", formatDuration(90))
        assertEquals("2 h", formatDuration(120))
    }
}

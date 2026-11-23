package de.todoplaner.app.ui.planner

import de.todoplaner.app.ui.format.formatShortDate
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale

private val GERMAN: Locale = Locale.GERMAN
private val dayMonth = DateTimeFormatter.ofPattern("d. MMM", GERMAN)
private val dayMonthYear = DateTimeFormatter.ofPattern("d. MMM yyyy", GERMAN)
private val weekdayShort = DateTimeFormatter.ofPattern("EE", GERMAN)

/** Minute des Tages als `14:30`; 1440 wird `24:00`. */
fun formatMinute(minute: Int): String = "%02d:%02d".format(Locale.ROOT, minute / 60, minute % 60)

/** `14:00–15:30` */
fun formatMinuteRange(startMin: Int, endMin: Int): String = "${formatMinute(startMin)}–${formatMinute(endMin)}"

/** Kurzform für Summen im Tageskopf: `45 min`, `2 h`, `2 h 30`. */
fun formatLoad(minutes: Int): String {
    val h = minutes / 60
    val m = minutes % 60
    return when {
        h == 0 -> "$m min"
        m == 0 -> "$h h"
        else -> "$h h %02d".format(Locale.ROOT, m)
    }
}

/** Wochentag kurz ohne Punkt: `Mo`. */
fun formatWeekdayShort(date: LocalDate): String = weekdayShort.format(date).trimEnd('.')

/**
 * Überschrift des Planers: ein Tag `Mo., 16. Nov.`; mehrere im selben Monat `16.–18. Nov.`, sonst
 * `30. Nov. – 2. Dez.`; mit Jahr, wenn es nicht das laufende ist oder der Bereich ein Jahresende
 * überspannt.
 */
fun formatDayRange(first: LocalDate, last: LocalDate, today: LocalDate): String {
    if (first == last) return formatShortDate(first, today)
    val sameYear = first.year == last.year
    val withYear = !sameYear || first.year != today.year
    val end = (if (withYear) dayMonthYear else dayMonth).format(last)
    return when {
        sameYear && first.month == last.month -> "${first.dayOfMonth}.–$end"
        sameYear -> "${dayMonth.format(first)} – $end"
        else -> "${dayMonthYear.format(first)} – $end"
    }
}

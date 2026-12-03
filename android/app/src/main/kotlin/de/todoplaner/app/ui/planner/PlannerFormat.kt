package de.todoplaner.app.ui.planner

import de.todoplaner.app.ui.format.DateWords
import de.todoplaner.app.ui.format.formatDeadline
import de.todoplaner.app.ui.format.formatLongDate
import de.todoplaner.app.ui.format.formatShortDate
import de.todoplaner.app.ui.format.formatTime
import java.time.LocalDate
import java.time.LocalTime
import java.time.format.DateTimeFormatter
import java.util.Locale

/** Day/month patterns of one UI language (AP31): German `16. Nov.`, English `16 Nov`. */
private fun dayMonth(locale: Locale): DateTimeFormatter =
    DateTimeFormatter.ofPattern(if (locale.language == "de") "d. MMM" else "d MMM", locale)

private fun dayMonthYear(locale: Locale): DateTimeFormatter =
    DateTimeFormatter.ofPattern(if (locale.language == "de") "d. MMM yyyy" else "d MMM yyyy", locale)

/** Minute des Tages als `14:30`; 1440 wird `24:00`. */
fun formatMinute(minute: Int): String = "%02d:%02d".format(Locale.ROOT, minute / 60, minute % 60)

/** `14:00–15:30` */
fun formatMinuteRange(startMin: Int, endMin: Int): String = "${formatMinute(startMin)}–${formatMinute(endMin)}"

/** Kurzform für Summen im Tageskopf: `45 min`, `2 h`, `2 h 30` (same in both languages). */
fun formatLoad(minutes: Int): String {
    val h = minutes / 60
    val m = minutes % 60
    return when {
        h == 0 -> "$m min"
        m == 0 -> "$h h"
        else -> "$h h %02d".format(Locale.ROOT, m)
    }
}

/**
 * W24: hint of a missed task in the tray, `verpasst: Gestern 09:30` / `missed: Today 14:00`, with
 * the date and time as in “Date and time” ([pattern] = string `planner_missed`).
 */
fun formatMissed(date: LocalDate, time: LocalTime, today: LocalDate, words: DateWords, pattern: String): String =
    pattern.format(formatDeadline(date, time, today, words))

/**
 * W24: screen-reader form, `verpasst am Montag, 30. November, 14:00` / `missed on Monday
 * 30 November, 14:00` ([pattern] = string `cd_planner_missed`, weekday and date, then time).
 */
fun formatMissedSpoken(date: LocalDate, time: LocalTime, today: LocalDate, locale: Locale, pattern: String): String =
    pattern.format(formatLongDate(date, today, locale), formatTime(time))

/** Wochentag kurz ohne Punkt: `Mo` / `Mon`. */
fun formatWeekdayShort(date: LocalDate, locale: Locale): String =
    DateTimeFormatter.ofPattern(if (locale.language == "de") "EE" else "EEE", locale).format(date).trimEnd('.')

/**
 * Überschrift des Planers: ein Tag `Mo., 16. Nov.`; mehrere im selben Monat `16.–18. Nov.`, sonst
 * `30. Nov. – 2. Dez.`; mit Jahr, wenn es nicht das laufende ist oder der Bereich ein Jahresende
 * überspannt. English: `Mon 16 Nov`, `16–18 Nov`, `30 Nov – 2 Dec`.
 */
fun formatDayRange(first: LocalDate, last: LocalDate, today: LocalDate, locale: Locale): String {
    if (first == last) return formatShortDate(first, today, locale)
    val sameYear = first.year == last.year
    val withYear = !sameYear || first.year != today.year
    val end = (if (withYear) dayMonthYear(locale) else dayMonth(locale)).format(last)
    val firstDay = if (locale.language == "de") "${first.dayOfMonth}." else "${first.dayOfMonth}"
    return when {
        sameYear && first.month == last.month -> "$firstDay–$end"
        sameYear -> "${dayMonth(locale).format(first)} – $end"
        else -> "${dayMonthYear(locale).format(first)} – $end"
    }
}

package de.todoplaner.app.ui.format

import de.todoplaner.core.model.Freq
import de.todoplaner.core.model.Recurrence
import de.todoplaner.core.model.RecurrenceBasis
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.LocalTime
import java.time.format.DateTimeFormatter
import java.time.format.TextStyle
import java.time.temporal.ChronoUnit
import java.util.Locale

/*
 * Datum, Zeit und Dauer nach UI-LEITFADEN „Datum und Zeit“. Die Wörter kommen aus strings.xml
 * und werden hereingereicht, damit die Funktionen auf der JVM testbar bleiben.
 *
 * AP31 (W26): every date format takes the UI locale. German as before (`Mi., 18. Nov.`), English
 * with British conventions (`Wed 18 Nov`, `18 Nov 2027`, 24-hour clock).
 */

/** Words for relative days plus the UI locale ([locale] decides the date patterns). */
data class DateWords(val today: String, val tomorrow: String, val yesterday: String, val locale: Locale)

/** Date patterns of one UI language. */
private class DatePatterns(locale: Locale) {
    private val german = locale.language == "de"
    val weekdayFull: DateTimeFormatter = DateTimeFormatter.ofPattern("EEEE", locale)
    val sameYear: DateTimeFormatter = DateTimeFormatter.ofPattern(if (german) "EE, d. MMM" else "EEE d MMM", locale)
    val otherYear: DateTimeFormatter = DateTimeFormatter.ofPattern(if (german) "d. MMM yyyy" else "d MMM yyyy", locale)
    val longSameYear: DateTimeFormatter = DateTimeFormatter.ofPattern(if (german) "EEEE, d. MMMM" else "EEEE d MMMM", locale)
    val longOtherYear: DateTimeFormatter = DateTimeFormatter.ofPattern(if (german) "EEEE, d. MMMM yyyy" else "EEEE d MMMM yyyy", locale)
}

private val patternCache = java.util.concurrent.ConcurrentHashMap<Locale, DatePatterns>()
private fun patterns(locale: Locale): DatePatterns = patternCache.getOrPut(locale) { DatePatterns(locale) }

private val timeFormat = DateTimeFormatter.ofPattern("HH:mm", Locale.ROOT)

/**
 * „Heute“, „Morgen“, „Gestern“, Wochentag (nächste 6 Tage), `Mi., 18. Nov.`, `18. Nov. 2027`;
 * English: "Today", "Tomorrow", "Yesterday", "Wednesday", `Wed 18 Nov`, `18 Nov 2027`.
 */
fun formatRelativeDate(date: LocalDate, today: LocalDate, words: DateWords): String {
    val days = ChronoUnit.DAYS.between(today, date)
    val p = patterns(words.locale)
    return when {
        days == 0L -> words.today
        days == 1L -> words.tomorrow
        days == -1L -> words.yesterday
        days in 2..6 -> p.weekdayFull.format(date)
        date.year == today.year -> p.sameYear.format(date)
        else -> p.otherYear.format(date)
    }
}

/** Volles Datum ohne relative Wörter, z. B. für Tagesüberschriften: `Mi., 18. Nov.` / `Wed 18 Nov`. */
fun formatShortDate(date: LocalDate, today: LocalDate, locale: Locale): String {
    val p = patterns(locale)
    return if (date.year == today.year) p.sameYear.format(date) else p.otherYear.format(date)
}

/** 24-hour time in both languages: `09:05`. */
fun formatTime(time: LocalTime): String = timeFormat.format(time)

/** Datum immer mit Jahr, ohne relative Wörter: `18. Nov. 2027` / `18 Nov 2027` (z. B. „Aufgeräumt bis“). */
fun formatAbsoluteDate(date: LocalDate, locale: Locale): String = patterns(locale).otherYear.format(date)

/**
 * Für Bildschirmleser: `Montag, 30. November` / `Monday 30 November`, mit Jahr in einem anderen
 * Jahr (wie die Website).
 */
fun formatLongDate(date: LocalDate, today: LocalDate, locale: Locale): String {
    val p = patterns(locale)
    return if (date.year == today.year) p.longSameYear.format(date) else p.longOtherYear.format(date)
}

/** Weekday and date without year for screen readers: `Montag, 30. November` / `Monday 30 November`. */
fun formatLongDateNoYear(date: LocalDate, locale: Locale): String = patterns(locale).longSameYear.format(date)

/** `Morgen 14:30` / `Tomorrow 14:30` bzw. nur das Datum. */
fun formatDeadline(date: LocalDate, time: LocalTime?, today: LocalDate, words: DateWords): String {
    val day = formatRelativeDate(date, today, words)
    return if (time == null) day else "$day ${formatTime(time)}"
}

/** Short weekday without a dot: `Mo` / `Mon` (ISO day 1 = Monday … 7 = Sunday). */
fun weekdayShortName(isoDay: Int, locale: Locale): String =
    DayOfWeek.of(isoDay).getDisplayName(TextStyle.SHORT, locale).trimEnd('.')

// Dauertexte kommen seit AP29 (W16) aus der Logik: de.todoplaner.core.logic.formatDuration.

/** Wörter für Abstände vor einem Bezugspunkt (strings.xml `reminder_offset_*`). */
data class OffsetWords(
    /** „Zum Zeitpunkt“ */
    val atTime: String,
    /** „1 Tag vorher“ */
    val oneDay: String,
    /** „%1$d Tage vorher“ */
    val days: String,
    /** „%1$s vorher“ mit einer Dauer wie „1 h 30 min“ */
    val before: String,
    /** "1 week before" (AP32) */
    val oneWeek: String,
    /** "%1$d weeks before" (AP32) */
    val weeks: String,
)

/**
 * Abstand einer Erinnerung vor Deadline bzw. Zeitblock wie auf der Website (`formatOffset`, AP30):
 * „Zum Zeitpunkt“, ganze Tage als „1 Tag vorher“ / „2 Tage vorher“, sonst „30 min vorher“,
 * „1 h 30 min vorher“ – statt „48 h vor der Deadline“.
 * AP32: multiples of 10080 min are weeks („1 Woche vorher“ / „2 Wochen vorher“), as in the settings picker.
 */
fun formatOffset(minutes: Int, words: OffsetWords): String = when {
    minutes == 0 -> words.atTime
    minutes % 10080 == 0 -> (minutes / 10080).let { w -> if (w == 1) words.oneWeek else words.weeks.format(w) }
    minutes % 1440 == 0 -> (minutes / 1440).let { d -> if (d == 1) words.oneDay else words.days.format(d) }
    else -> words.before.format(de.todoplaner.core.logic.formatDuration(minutes))
}

/** Wörter für die Beschreibung einer Wiederholung; [locale] for the weekday names. */
data class RecurrenceWords(
    val daily: String,
    val everyNDays: String,
    val weekdays: String,
    val weekly: String,
    val everyNWeeks: String,
    val monthly: String,
    val everyNMonths: String,
    val yearly: String,
    val everyNYears: String,
    val onDay: String,
    val fromCompletion: String,
    val locale: Locale,
)

/**
 * Kurztext wie „Täglich“, „Alle 2 Wochen · Mo, Mi“, „Monatlich am 15.“, „… ab Erledigung“;
 * English "Every day", "Every 2 weeks · Mon, Wed", "Every month on day 15", "… after completion".
 */
fun describeRecurrence(r: Recurrence, words: RecurrenceWords): String {
    val n = r.interval
    val base = when (r.freq) {
        Freq.DAILY -> if (n == 1) words.daily else words.everyNDays.format(n)
        Freq.WEEKLY -> {
            val days = r.weekdays.filter { it in 1..7 }.sorted()
            if (n == 1 && days == listOf(1, 2, 3, 4, 5) && r.basis == RecurrenceBasis.DEADLINE) {
                words.weekdays
            } else {
                val head = if (n == 1) words.weekly else words.everyNWeeks.format(n)
                if (days.isEmpty() || r.basis == RecurrenceBasis.COMPLETION) head
                else head + " · " + days.joinToString(", ") { weekdayShortName(it, words.locale) }
            }
        }
        Freq.MONTHLY -> {
            val head = if (n == 1) words.monthly else words.everyNMonths.format(n)
            if (r.monthDay != null && r.basis == RecurrenceBasis.DEADLINE) head + " " + words.onDay.format(r.monthDay) else head
        }
        Freq.YEARLY -> if (n == 1) words.yearly else words.everyNYears.format(n)
    }
    return if (r.basis == RecurrenceBasis.COMPLETION) "$base ${words.fromCompletion}" else base
}

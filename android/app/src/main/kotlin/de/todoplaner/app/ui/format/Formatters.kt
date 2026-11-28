package de.todoplaner.app.ui.format

import de.todoplaner.core.model.Freq
import de.todoplaner.core.model.Recurrence
import de.todoplaner.core.model.RecurrenceBasis
import java.time.LocalDate
import java.time.LocalTime
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.Locale

/*
 * Datum, Zeit und Dauer nach UI-LEITFADEN „Datum und Zeit“. Die Wörter kommen aus strings.xml
 * und werden hereingereicht, damit die Funktionen auf der JVM testbar bleiben.
 */

data class DateWords(val today: String, val tomorrow: String, val yesterday: String)

private val GERMAN: Locale = Locale.GERMAN
private val weekdayFull = DateTimeFormatter.ofPattern("EEEE", GERMAN)
private val sameYear = DateTimeFormatter.ofPattern("EE, d. MMM", GERMAN)
private val otherYear = DateTimeFormatter.ofPattern("d. MMM yyyy", GERMAN)
private val timeFormat = DateTimeFormatter.ofPattern("HH:mm", GERMAN)

/** „Heute“, „Morgen“, „Gestern“, Wochentag (nächste 6 Tage), `Mi., 18. Nov.`, `18. Nov. 2027`. */
fun formatRelativeDate(date: LocalDate, today: LocalDate, words: DateWords): String {
    val days = ChronoUnit.DAYS.between(today, date)
    return when {
        days == 0L -> words.today
        days == 1L -> words.tomorrow
        days == -1L -> words.yesterday
        days in 2..6 -> weekdayFull.format(date)
        date.year == today.year -> sameYear.format(date)
        else -> otherYear.format(date)
    }
}

/** Volles Datum ohne relative Wörter, z. B. für Tagesüberschriften: `Mi., 18. Nov.` */
fun formatShortDate(date: LocalDate, today: LocalDate): String =
    if (date.year == today.year) sameYear.format(date) else otherYear.format(date)

fun formatTime(time: LocalTime): String = timeFormat.format(time)

/** Datum immer mit Jahr, ohne relative Wörter: `18. Nov. 2027` (z. B. „Aufgeräumt bis“). */
fun formatAbsoluteDate(date: LocalDate): String = otherYear.format(date)

private val longSameYear = DateTimeFormatter.ofPattern("EEEE, d. MMMM", GERMAN)
private val longOtherYear = DateTimeFormatter.ofPattern("EEEE, d. MMMM yyyy", GERMAN)

/** Für Bildschirmleser: `Montag, 30. November` bzw. mit Jahr in einem anderen Jahr (wie die Website). */
fun formatLongDate(date: LocalDate, today: LocalDate): String =
    if (date.year == today.year) longSameYear.format(date) else longOtherYear.format(date)

/** `Morgen 14:30` bzw. nur das Datum. */
fun formatDeadline(date: LocalDate, time: LocalTime?, today: LocalDate, words: DateWords): String {
    val day = formatRelativeDate(date, today, words)
    return if (time == null) day else "$day ${formatTime(time)}"
}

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
)

/**
 * Abstand einer Erinnerung vor Deadline bzw. Zeitblock wie auf der Website (`formatOffset`, AP30):
 * „Zum Zeitpunkt“, ganze Tage als „1 Tag vorher“ / „2 Tage vorher“, sonst „30 min vorher“,
 * „1 h 30 min vorher“ – statt „48 h vor der Deadline“.
 */
fun formatOffset(minutes: Int, words: OffsetWords): String = when {
    minutes == 0 -> words.atTime
    minutes % 1440 == 0 -> (minutes / 1440).let { d -> if (d == 1) words.oneDay else words.days.format(d) }
    else -> words.before.format(de.todoplaner.core.logic.formatDuration(minutes))
}

/** Wörter für die Beschreibung einer Wiederholung. */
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
)

private val weekdayShort = listOf("Mo", "Di", "Mi", "Do", "Fr", "Sa", "So")

/** Kurztext wie „Täglich“, „Alle 2 Wochen · Mo, Mi“, „Monatlich am 15.“, „… ab Erledigung“. */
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
                else head + " · " + days.joinToString(", ") { weekdayShort[it - 1] }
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

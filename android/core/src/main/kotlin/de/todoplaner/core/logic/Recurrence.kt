package de.todoplaner.core.logic

import de.todoplaner.core.model.Freq
import de.todoplaner.core.model.Recurrence
import de.todoplaner.core.model.RecurrenceBasis
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.YearMonth
import java.time.temporal.ChronoUnit
import java.time.temporal.TemporalAdjusters

/*
 * Wiederholungen nach docs/LOGIC.md, Abschnitt 1.
 */

/**
 * Nächster Termin einer wiederkehrenden Aufgabe.
 *
 * @param deadlineDate bisherige Deadline `D`
 * @param completionDate Tag der Erledigung `C` (lokales Datum)
 *
 * Robustheit (nicht im Vertrag geregelt, solche Daten sind ohnehin schemawidrig):
 * `interval` < 1 zählt als 1, `monthDay` wird auf 1–31 begrenzt, Wochentage außerhalb 1–7
 * werden ignoriert.
 */
fun nextOccurrence(recurrence: Recurrence, deadlineDate: LocalDate, completionDate: LocalDate): LocalDate {
    val interval = recurrence.interval.coerceAtLeast(1).toLong()

    if (recurrence.basis == RecurrenceBasis.COMPLETION) {
        // Ab Erledigung: weekdays und monthDay werden ignoriert. java.time kürzt Monatsenden
        // und den 29.02. von selbst auf den letzten gültigen Tag.
        return when (recurrence.freq) {
            Freq.DAILY -> completionDate.plusDays(interval)
            Freq.WEEKLY -> completionDate.plusWeeks(interval)
            Freq.MONTHLY -> completionDate.plusMonths(interval)
            Freq.YEARLY -> completionDate.plusYears(interval)
        }
    }

    // Fester Rhythmus: frühester Termin des Rhythmus, der nach T = max(D, C) liegt.
    val d = deadlineDate
    val t = maxOf(deadlineDate, completionDate)
    val day = (recurrence.monthDay ?: d.dayOfMonth).coerceIn(1, 31)

    fun clampedDay(ym: YearMonth): LocalDate = ym.atDay(minOf(day, ym.lengthOfMonth()))

    return when (recurrence.freq) {
        Freq.DAILY -> {
            val k = ChronoUnit.DAYS.between(d, t) / interval + 1
            d.plusDays(k * interval)
        }

        Freq.WEEKLY -> {
            val days = recurrence.weekdays.filter { it in 1..7 }.distinct().sorted()
                .ifEmpty { listOf(d.dayOfWeek.value) }
            val week0 = d.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY))
            val weekT = t.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY))
            val j0 = ChronoUnit.WEEKS.between(week0, weekT) / interval
            generateSequence(j0) { it + 1 }
                .flatMap { j ->
                    val weekStart = week0.plusWeeks(j * interval)
                    days.asSequence().map { weekStart.plusDays(it - 1L) }
                }
                .first { it > t }
        }

        Freq.MONTHLY -> {
            val ym0 = YearMonth.from(d)
            val j0 = ChronoUnit.MONTHS.between(ym0, YearMonth.from(t)) / interval
            generateSequence(j0) { it + 1 }
                .map { j -> clampedDay(ym0.plusMonths(j * interval)) }
                .first { it > t }
        }

        Freq.YEARLY -> {
            val ym0 = YearMonth.from(d)
            val j0 = (t.year - d.year).toLong() / interval
            generateSequence(j0) { it + 1 }
                .map { j -> clampedDay(ym0.plusYears(j * interval)) }
                .first { it > t }
        }
    }
}

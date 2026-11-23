package de.todoplaner.core.logic

import de.todoplaner.core.model.DataSnapshot
import java.time.LocalDate
import java.time.ZoneId

/** Ergebnis von [dayLoad] (docs/LOGIK.md, Abschnitt 10). */
data class DayLoad(val plannedMin: Int, val capacityMin: Int, val over: Boolean)

/**
 * Tagesauslastung nach docs/LOGIK.md, Abschnitt 10: Summe der Überlappung aller gültigen Zeitblöcke
 * (nicht gelöscht, `endAt > startAt`, Aufgabe vorhanden und nicht gelöscht) mit dem lokalen Tag [day]
 * in [zone]. Erst Millisekunden addieren, dann einmal auf ganze Minuten abrunden.
 */
fun dayLoad(data: DataSnapshot, day: LocalDate, zone: ZoneId): DayLoad {
    val dayStart = day.atStartOfDay(zone).toInstant().toEpochMilli()
    val dayEnd = day.plusDays(1).atStartOfDay(zone).toInstant().toEpochMilli()
    val liveTasks = data.tasks.filter { !it.deleted }.mapTo(HashSet()) { it.id }
    var sumMs = 0L
    for (b in data.timeBlocks) {
        if (b.deleted || b.taskId !in liveTasks) continue
        val start = b.startAt.toEpochMilli()
        val end = b.endAt.toEpochMilli()
        if (end <= start) continue
        val overlap = minOf(end, dayEnd) - maxOf(start, dayStart)
        if (overlap > 0) sumMs += overlap
    }
    val plannedMin = (sumMs / 60_000L).toInt()
    val capacityMin = resolveSettings(data.settings).dailyCapacityMin
    return DayLoad(plannedMin, capacityMin, capacityMin > 0 && plannedMin > capacityMin)
}

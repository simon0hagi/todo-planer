package de.todoplaner.core.logic

import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.model.NotificationEntry
import de.todoplaner.core.model.ReminderKind
import de.todoplaner.core.model.Settings
import de.todoplaner.core.model.SettingsValues
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.ZoneId

/*
 * Erinnerungen (docs/LOGIC.md, Abschnitt 3), Einstellungen und Datumshilfen.
 */

/** Lokales Datum des Zeitpunkts [instant] in [zone]. */
fun localDate(instant: Instant, zone: ZoneId): LocalDate = instant.atZone(zone).toLocalDate()

/**
 * Wirksame Einstellungen: fehlender Datensatz oder fehlendes Feld → Vorgabe aus DATA-MODEL.md.
 *
 * LOGIC.md Abschnitt 9: Ein gelöschter Datensatz zählt wie ein fehlender. Werte außerhalb des
 * erlaubten Bereichs (nur durch schemawidrige Daten möglich) → Vorgabe.
 */
fun resolveSettings(settings: Settings?): SettingsValues {
    val defaults = SettingsValues()
    if (settings == null || settings.deleted) return defaults
    return SettingsValues(
        dailyCapacityMin = settings.dailyCapacityMin?.takeIf { it in 0..1440 } ?: defaults.dailyCapacityMin,
        defaultBlockMin = settings.defaultBlockMin?.takeIf { it in 5..1440 } ?: defaults.defaultBlockMin,
        weekStart = settings.weekStart?.takeIf { it == 1 || it == 7 } ?: defaults.weekStart,
        defaultReminderTime = settings.defaultReminderTime ?: defaults.defaultReminderTime,
        plannerStartHour = settings.plannerStartHour?.takeIf { it in 0..23 } ?: defaults.plannerStartHour,
        purgeMonths = settings.purgeMonths?.takeIf { it in 1..120 } ?: defaults.purgeMonths,
        defaultReminderAllDayMin = settings.defaultReminderAllDayMin?.takeIf { it in REMINDER_SETTING_RANGE }
            ?: defaults.defaultReminderAllDayMin,
        defaultReminderTimedMin = settings.defaultReminderTimedMin?.takeIf { it in REMINDER_SETTING_RANGE }
            ?: defaults.defaultReminderTimedMin,
    )
}

/** Wert der Einstellungen für „aus“ bei der Standard-Erinnerung (W17). */
const val REMINDER_OFF = -1

/** Erlaubte Werte der beiden Einstellungen zur Standard-Erinnerung (DATENMODELL `settings`). */
val REMINDER_SETTING_RANGE = -1..40_320

/**
 * Abstand der Standard-Erinnerung (`beforeDeadline`, `offsetMin`) für eine Deadline – LOGIC.md 19.
 * Ohne Deadline oder bei „aus“ (−1): `null`.
 */
fun defaultReminderOffset(settings: SettingsValues, deadlineDate: LocalDate?, deadlineTime: LocalTime?): Int? {
    if (deadlineDate == null) return null
    val value = if (deadlineTime == null) settings.defaultReminderAllDayMin else settings.defaultReminderTimedMin
    return value.takeIf { it != REMINDER_OFF }
}

/** Lokale Datum-Uhrzeit → Zeitpunkt; Sommerzeit nach LOGIC.md Abschnitt 3 (Lücke: später, doppelt: erste). */
internal fun localToInstant(date: LocalDate, time: LocalTime, zone: ZoneId): Instant =
    LocalDateTime.of(date, time).atZone(zone).toInstant()

/**
 * Alle Erinnerungen, die im Zeitraum `now < fireAt ≤ now + horizonDays × 24 h` feuern,
 * sortiert nach `fireAt`, dann `key`.
 *
 * Annahmen (im Vertrag nicht geregelt, nur bei schemawidrigen Daten relevant):
 * `absolute` ohne `at` und relative Arten ohne `offsetMin` liefern keinen Eintrag.
 * Ein negativer Horizont liefert eine leere Liste.
 */
fun computeNotifications(
    data: DataSnapshot,
    now: Instant,
    horizonDays: Int,
    zone: ZoneId,
): List<NotificationEntry> {
    if (horizonDays < 0) return emptyList()
    val end = now.plus(Duration.ofHours(24L * horizonDays))
    val tasks = data.tasks.associateBy { it.id }
    val settings = resolveSettings(data.settings)
    val blocksByTask = data.timeBlocks.filter { !it.deleted }.groupBy { it.taskId }

    val result = ArrayList<NotificationEntry>()
    for (reminder in data.reminders) {
        if (reminder.deleted) continue
        val task = tasks[reminder.taskId] ?: continue
        if (!task.isOpen()) continue

        when (reminder.kind) {
            ReminderKind.ABSOLUTE -> {
                val at = reminder.at ?: continue
                result += NotificationEntry(reminder.id, task.id, at)
            }

            ReminderKind.BEFORE_DEADLINE -> {
                val offset = reminder.offsetMin ?: continue
                val date = task.deadlineDate ?: continue
                val time = task.deadlineTime ?: settings.defaultReminderTime
                val fireAt = localToInstant(date, time, zone).minus(Duration.ofMinutes(offset.toLong()))
                result += NotificationEntry(reminder.id, task.id, fireAt)
            }

            ReminderKind.BEFORE_BLOCK -> {
                val offset = reminder.offsetMin ?: continue
                // LOGIC.md 21: a checked-off block gets no reminder.
                for (block in blocksByTask[task.id].orEmpty().filter { it.doneAt == null }) {
                    val fireAt = block.startAt.minus(Duration.ofMinutes(offset.toLong()))
                    result += NotificationEntry("${reminder.id}:${block.id}", task.id, fireAt)
                }
            }
        }
    }

    return result
        .filter { it.fireAt > now && it.fireAt <= end }
        .sortedWith(compareBy<NotificationEntry> { it.fireAt }.thenBy { it.key })
}

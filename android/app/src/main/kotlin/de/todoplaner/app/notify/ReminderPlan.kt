package de.todoplaner.app.notify

import de.todoplaner.core.logic.computeNotifications
import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.model.Task
import java.time.Duration
import java.time.Instant
import java.time.ZoneId

/*
 * Reine Planungslogik für Android-Benachrichtigungen (AP10): welche Alarme gesetzt, welche
 * abgebrochen werden, ob ein ausgelöster Alarm noch gilt. Kein Android-Code, damit alles auf der
 * JVM testbar ist. Quelle der Erinnerungszeiten ist allein `computeNotifications` (LOGIK.md 3).
 */

/** Grenzen der Planung (PLAN.md „Benachrichtigungen“). */
object PlanLimits {
    /** So viele Alarme höchstens gleichzeitig (AlarmManager erlaubt je App etwa 500). */
    const val MAX_ALARMS = 60

    /** Horizont für `computeNotifications`. */
    const val HORIZON_DAYS = 30

    /** „Später“ zeigt dieselbe Erinnerung nach dieser Zeit erneut. */
    val SNOOZE: Duration = Duration.ofHours(1)

    /**
     * Ein Alarm, der so viel zu spät kommt (Gerät aus, Doze ohne exakte Erlaubnis), wird noch
     * gezeigt; ältere Erinnerungen gelten als verpasst. Gilt auch für „Später“ nach einem Neustart.
     */
    val MAX_LATENESS: Duration = Duration.ofHours(12)

    /** So viel zu früh darf ein Alarm kommen (ungenaue Alarme), ohne verworfen zu werden. */
    val EARLY_TOLERANCE: Duration = Duration.ofMinutes(1)

    /** Spätestens nach dieser Zeit wird ohne sonstigen Anlass neu geplant (Horizont rollt weiter). */
    val REFRESH_INTERVAL: Duration = Duration.ofHours(24)
}

enum class AlarmKind(val prefix: String) {
    /** Erinnerung aus `computeNotifications`. */
    REMINDER("r"),

    /** „Später (1 h)“ – nur lokal auf diesem Gerät. */
    SNOOZE("s"),
}

/**
 * Ein zu setzender Alarm. [key] ist der Schlüssel aus `computeNotifications` (bei [AlarmKind.SNOOZE]
 * der der ursprünglichen Erinnerung); [id] unterscheidet Erinnerung und „Später“ desselben Schlüssels.
 */
data class AlarmSpec(val kind: AlarmKind, val key: String, val taskId: String, val fireAt: Instant) {
    val id: String get() = alarmId(kind, key)
    val requestCode: Int get() = requestCodeFor(id)
}

fun alarmId(kind: AlarmKind, key: String): String = "${kind.prefix}/$key"

/** Gegenstück zu [alarmId]; `null` bei unbekanntem Aufbau. */
fun parseAlarmId(id: String): Pair<AlarmKind, String>? {
    val slash = id.indexOf('/')
    if (slash <= 0 || slash == id.length - 1) return null
    val kind = AlarmKind.entries.firstOrNull { it.prefix == id.substring(0, slash) } ?: return null
    return kind to id.substring(slash + 1)
}

/**
 * Stabiler Request-Code aus der Alarm-id (FNV-1a über UTF-16, auf 31 Bit). Derselbe Schlüssel
 * ergibt auf jedem Gerät und nach jedem Neustart denselben Code.
 *
 * Eindeutig muss er nicht sein: Die Identität des PendingIntent hängt zusätzlich an der Daten-
 * Adresse, die die volle id enthält. Zwei Schlüssel mit gleichem Code überschreiben sich also nicht.
 */
fun requestCodeFor(id: String): Int {
    var hash = 0x811C9DC5.toInt()
    for (c in id) {
        hash = hash xor c.code
        hash *= 0x01000193
    }
    return hash and 0x7FFFFFFF
}

/** „Später“, lokal gespeichert. [createdAt]: wann „Später“ gedrückt wurde. */
data class Snooze(val key: String, val taskId: String, val fireAt: Instant, val createdAt: Instant)

/**
 * Ist die Aufgabe seit [since] „erledigt“ im Sinne der Benachrichtigungen? Wahr, wenn es sie nicht
 * (mehr) gibt, sie gelöscht oder erledigt ist, oder – bei Wiederholungen, die offen bleiben – seit
 * [since] ein `completion`-Eintrag dazugekommen ist.
 */
fun isTaskSettledSince(data: DataSnapshot, taskId: String, since: Instant): Boolean {
    val task: Task = data.tasks.firstOrNull { it.id == taskId } ?: return true
    if (task.deleted || task.completedAt != null) return true
    return data.completions.any { !it.deleted && it.taskId == taskId && !it.completedAt.isBefore(since) }
}

/** id der Erinnerung zu einem Schlüssel (`beforeBlock`: Teil vor dem `:`). */
fun reminderIdOf(key: String): String = key.substringBefore(':')

/**
 * Gilt ein „Später“ noch? Nein, wenn die Aufgabe inzwischen erledigt/gelöscht ist, die Erinnerung
 * gelöscht wurde oder der Zeitpunkt mehr als [PlanLimits.MAX_LATENESS] zurückliegt.
 */
fun isSnoozeValid(data: DataSnapshot, snooze: Snooze, now: Instant): Boolean {
    if (snooze.fireAt.isBefore(now.minus(PlanLimits.MAX_LATENESS))) return false
    if (isTaskSettledSince(data, snooze.taskId, snooze.createdAt)) return false
    val reminder = data.reminders.firstOrNull { it.id == reminderIdOf(snooze.key) } ?: return false
    return !reminder.deleted && reminder.taskId == snooze.taskId
}

/**
 * Die zu setzenden Alarme: Erinnerungen im Horizont und gültige „Später“, zusammen höchstens
 * [limit], die frühesten zuerst (Gleichstand: id). Ein „Später“ in der Vergangenheit (nach einem
 * Neustart) bleibt drin; AlarmManager löst ihn sofort aus.
 */
fun planAlarms(
    data: DataSnapshot,
    snoozes: List<Snooze>,
    now: Instant,
    zone: ZoneId,
    limit: Int = PlanLimits.MAX_ALARMS,
    horizonDays: Int = PlanLimits.HORIZON_DAYS,
): List<AlarmSpec> {
    val reminders = computeNotifications(data, now, horizonDays, zone)
        .map { AlarmSpec(AlarmKind.REMINDER, it.key, it.taskId, it.fireAt) }
    val snoozed = snoozes.filter { isSnoozeValid(data, it, now) }
        .map { AlarmSpec(AlarmKind.SNOOZE, it.key, it.taskId, it.fireAt) }
    return (reminders + snoozed)
        .distinctBy { it.id }
        .sortedWith(compareBy<AlarmSpec> { it.fireAt }.thenBy { it.id })
        .take(limit.coerceAtLeast(0))
}

/** Bisher gesetzte Alarme, die nicht mehr im Plan stehen → abbrechen. */
fun alarmsToCancel(previousIds: Set<String>, plan: List<AlarmSpec>): Set<String> =
    previousIds - plan.mapTo(HashSet()) { it.id }

/**
 * Gilt die Erinnerung [key] beim Auslösen um [now] noch? Neu gerechnet aus dem aktuellen Bestand:
 * Aufgabe offen, Erinnerung (und ggf. Zeitblock) nicht gelöscht, und ihr Zeitpunkt liegt nicht
 * mehr als [PlanLimits.EARLY_TOLERANCE] in der Zukunft (sonst wurde sie verschoben und hat schon
 * einen neuen Alarm) und nicht mehr als [PlanLimits.MAX_LATENESS] zurück.
 */
fun isReminderDue(data: DataSnapshot, key: String, now: Instant, zone: ZoneId): Boolean {
    val from = now.minus(PlanLimits.MAX_LATENESS)
    val until = now.plus(PlanLimits.EARLY_TOLERANCE)
    // Horizont 1 Tag ab `from` reicht über `until` hinaus (12 h + 1 min < 24 h).
    return computeNotifications(data, from, 1, zone).any { it.key == key && !it.fireAt.isAfter(until) }
}

/** Eine gerade sichtbare Benachrichtigung dieser App. */
data class ShownNotification(val tag: String, val taskId: String, val postedAt: Instant)

/** Sichtbare Benachrichtigungen, deren Aufgabe inzwischen erledigt oder gelöscht ist → entfernen. */
fun obsoleteNotifications(shown: List<ShownNotification>, data: DataSnapshot): List<ShownNotification> =
    shown.filter { isTaskSettledSince(data, it.taskId, it.postedAt) }

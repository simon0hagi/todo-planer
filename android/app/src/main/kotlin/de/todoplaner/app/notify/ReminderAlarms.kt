package de.todoplaner.app.notify

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import de.todoplaner.core.model.DataSnapshot
import java.time.Instant
import java.time.ZoneId

/**
 * Setzt und bricht Alarme im [AlarmManager] nach [planAlarms].
 *
 * Alarmart: `setExactAndAllowWhileIdle` (RTC_WAKEUP) – pünktlich auch im Doze-Modus, ohne das
 * Wecker-Symbol und den „nächsten Wecker“ auf dem Sperrbildschirm, die `setAlarmClock` zeigen
 * würde (das ist für echte Wecker gedacht und verdrängt dort den Wecker des Nutzers). Ohne
 * Erlaubnis für exakte Alarme: `setAndAllowWhileIdle` (kann sich verspäten).
 *
 * Identität eines Alarms: Aktion + Daten-Adresse `todoplaner-alarm://fire/<id>` + Empfänger.
 * Der Request-Code ([requestCodeFor]) ist stabil, muss aber nicht eindeutig sein.
 */
class ReminderAlarms(
    private val context: Context,
    private val store: NotifyStore,
) {
    private val alarmManager: AlarmManager = context.getSystemService(AlarmManager::class.java)

    /** Ergebnis einer Neuplanung (für Tests und Diagnose). */
    data class Result(val planned: List<AlarmSpec>, val cancelled: Set<String>, val exact: Boolean)

    /** Exakte Alarme erlaubt? Vor Android 12 immer. */
    fun canScheduleExact(): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarmManager.canScheduleExactAlarms()

    /**
     * Plant alle Alarme neu: nicht mehr gültige „Später“ fallen weg, nicht mehr geplante Alarme
     * werden abgebrochen, alle geplanten (neu) gesetzt, dazu der Alarm für die nächste Neuplanung.
     * Alles erneut zu setzen (höchstens 61 Aufrufe) hält es einfach und repariert Alarme, die das
     * System verworfen hat (Neustart, Zeitänderung, „Beenden erzwingen“).
     */
    @Synchronized
    fun reschedule(data: DataSnapshot, now: Instant, zone: ZoneId): Result {
        val snoozes = store.snoozes()
        val validSnoozes = snoozes.filter { isSnoozeValid(data, it, now) }
        if (validSnoozes.size != snoozes.size) store.setSnoozes(validSnoozes)

        val plan = planAlarms(data, validSnoozes, now, zone)
        val cancel = alarmsToCancel(store.scheduledIds(), plan)
        cancel.forEach(::cancelAlarm)

        val exact = canScheduleExact()
        plan.forEach { setAlarm(it, exact) }
        setRefresh(now)
        store.setScheduledIds(plan.mapTo(HashSet()) { it.id })
        return Result(plan, cancel, exact)
    }

    /** „Später“ vormerken und sofort als Alarm setzen (die nächste Neuplanung übernimmt ihn). */
    @Synchronized
    fun snooze(key: String, taskId: String, now: Instant): AlarmSpec {
        val updated = withSnooze(store.snoozes(), key, taskId, now)
        store.setSnoozes(updated)
        val spec = AlarmSpec(AlarmKind.SNOOZE, key, taskId, now.plus(PlanLimits.SNOOZE))
        setAlarm(spec, canScheduleExact())
        store.setScheduledIds(store.scheduledIds() + spec.id)
        return spec
    }

    /** Ein „Später“ ist ausgelöst worden: aus der Ablage nehmen. */
    @Synchronized
    fun consumeSnooze(key: String): Snooze? {
        val all = store.snoozes()
        val found = all.firstOrNull { it.key == key } ?: return null
        store.setSnoozes(all.filter { it.key != key })
        return found
    }

    private fun setAlarm(spec: AlarmSpec, exact: Boolean) {
        val pending = PendingIntent.getBroadcast(
            context,
            spec.requestCode,
            fireIntent(context, spec),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val at = spec.fireAt.toEpochMilli()
        if (exact) {
            try {
                alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending)
                return
            } catch (e: SecurityException) {
                // Erlaubnis gerade entzogen: ungenau weiter.
            }
        }
        alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending)
    }

    private fun cancelAlarm(id: String) {
        val pending = PendingIntent.getBroadcast(
            context,
            requestCodeFor(id),
            baseIntent(context, ACTION_FIRE, id),
            PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE,
        ) ?: return
        alarmManager.cancel(pending)
        pending.cancel()
    }

    /** Neuplanung spätestens nach [PlanLimits.REFRESH_INTERVAL]; ungenau und ohne Aufwecken. */
    private fun setRefresh(now: Instant) {
        val pending = PendingIntent.getBroadcast(
            context,
            requestCodeFor(REFRESH_ID),
            baseIntent(context, ACTION_REFRESH, REFRESH_ID),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        alarmManager.set(AlarmManager.RTC, now.plus(PlanLimits.REFRESH_INTERVAL).toEpochMilli(), pending)
    }

    companion object {
        const val ACTION_FIRE = "de.todoplaner.app.notify.FIRE"
        const val ACTION_REFRESH = "de.todoplaner.app.notify.REFRESH"
        const val EXTRA_ALARM_ID = "alarmId"
        const val EXTRA_KEY = "key"
        const val EXTRA_TASK_ID = "taskId"
        const val EXTRA_FIRE_AT = "fireAt"
        const val REFRESH_ID = "refresh"

        internal fun alarmUri(id: String): Uri =
            Uri.Builder().scheme("todoplaner-alarm").authority("fire").appendPath(id).build()

        internal fun baseIntent(context: Context, action: String, id: String): Intent =
            Intent(context, ReminderAlarmReceiver::class.java).setAction(action).setData(alarmUri(id))

        internal fun fireIntent(context: Context, spec: AlarmSpec): Intent =
            baseIntent(context, ACTION_FIRE, spec.id)
                .putExtra(EXTRA_ALARM_ID, spec.id)
                .putExtra(EXTRA_KEY, spec.key)
                .putExtra(EXTRA_TASK_ID, spec.taskId)
                .putExtra(EXTRA_FIRE_AT, spec.fireAt.toEpochMilli())
    }
}

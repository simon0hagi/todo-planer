package de.todoplaner.app.notify

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import java.time.Instant

/** Empfängt die eigenen Alarme (nicht exportiert): Erinnerung bzw. „Später“ auslösen, Neuplanung. */
class ReminderAlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val coordinator = ReminderCoordinator.of(context) ?: return
        when (intent.action) {
            ReminderAlarms.ACTION_FIRE -> {
                val (kind, key) = intent.getStringExtra(ReminderAlarms.EXTRA_ALARM_ID)?.let(::parseAlarmId) ?: return
                val taskId = intent.getStringExtra(ReminderAlarms.EXTRA_TASK_ID)?.takeIf { it.isNotEmpty() } ?: return
                val fireAt = Instant.ofEpochMilli(intent.getLongExtra(ReminderAlarms.EXTRA_FIRE_AT, System.currentTimeMillis()))
                coordinator.runInReceiver(this) { onAlarm(kind, key, taskId, fireAt) }
            }
            ReminderAlarms.ACTION_REFRESH -> coordinator.runInReceiver(this) { rescheduleNow() }
        }
    }
}

/** Aktionen aus der Benachrichtigung (nicht exportiert): „Erledigt“, „Später (1 h)“. */
class ReminderActionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val coordinator = ReminderCoordinator.of(context) ?: return
        val key = intent.getStringExtra(ReminderAlarms.EXTRA_KEY)?.takeIf { it.isNotEmpty() } ?: return
        val taskId = intent.getStringExtra(ReminderNotifier.EXTRA_TASK_ID)?.takeIf { it.isNotEmpty() } ?: return
        when (intent.action) {
            ACTION_DONE -> coordinator.runInReceiver(this) { onDone(key, taskId) }
            ACTION_SNOOZE -> coordinator.runInReceiver(this) { onSnooze(key, taskId) }
        }
    }

    companion object {
        const val ACTION_DONE = "de.todoplaner.app.notify.DONE"
        const val ACTION_SNOOZE = "de.todoplaner.app.notify.SNOOZE"
    }
}

/**
 * System-Ereignisse, nach denen neu geplant wird: Neustart (Alarme sind dann weg), Uhrzeit oder
 * Zeitzone geändert, App aktualisiert, Erlaubnis für exakte Alarme erteilt. Exportiert, weil das
 * System sendet; alle Aktionen sind geschützte System-Broadcasts, andere Apps können sie nicht senden.
 * Die Aktion wird trotzdem geprüft, und mehr als „neu planen“ geschieht nie.
 */
class SystemEventReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action !in ACTIONS) return
        val coordinator = ReminderCoordinator.of(context) ?: return
        coordinator.runInReceiver(this) { rescheduleNow() }
    }

    companion object {
        val ACTIONS = setOf(
            Intent.ACTION_BOOT_COMPLETED,
            Intent.ACTION_TIME_CHANGED,
            Intent.ACTION_TIMEZONE_CHANGED,
            Intent.ACTION_MY_PACKAGE_REPLACED,
            "android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED",
        )
    }
}

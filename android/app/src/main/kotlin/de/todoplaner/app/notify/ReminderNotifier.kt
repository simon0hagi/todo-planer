package de.todoplaner.app.notify

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import de.todoplaner.app.MainActivity
import de.todoplaner.app.R
import de.todoplaner.app.ui.format.DateWords
import de.todoplaner.core.model.DataSnapshot
import java.time.Instant
import java.time.ZoneId

/**
 * Zeigt und entfernt Benachrichtigungen im Kanal „Erinnerungen“.
 *
 * Kennung einer Benachrichtigung: Tag = Schlüssel der Erinnerung, id = [NOTIFICATION_ID]. So ersetzt
 * ein „Später“ die Benachrichtigung derselben Erinnerung, statt eine zweite zu zeigen. Die Aufgabe
 * steht in den Extras ([EXTRA_TASK_ID]), damit sich Benachrichtigungen erledigter Aufgaben finden lassen.
 */
class ReminderNotifier(private val context: Context) {
    private val compat = NotificationManagerCompat.from(context)
    private val system: NotificationManager = context.getSystemService(NotificationManager::class.java)

    /** Legt den Kanal an (mehrfach aufrufen ist harmlos; Name folgt der Sprache). */
    fun ensureChannel() {
        val channel = NotificationChannel(CHANNEL_ID, context.getString(R.string.notify_channel_name), NotificationManager.IMPORTANCE_HIGH)
        channel.description = context.getString(R.string.notify_channel_description)
        system.createNotificationChannel(channel)
    }

    /** Erlaubnis erteilt, App-Benachrichtigungen an und Kanal nicht stummgeschaltet. */
    fun canPost(): Boolean {
        if (!compat.areNotificationsEnabled()) return false
        val channel = system.getNotificationChannel(CHANNEL_ID) ?: return true
        return channel.importance != NotificationManager.IMPORTANCE_NONE
    }

    /** Zeigt die Erinnerung [key]; `false`, wenn es die Aufgabe nicht gibt oder nichts gezeigt werden darf. */
    fun show(key: String, taskId: String, data: DataSnapshot, fireAt: Instant, now: Instant, zone: ZoneId): Boolean {
        val content = describeNotification(data, key, taskId, now.atZone(zone).toLocalDate(), zone, words()) ?: return false
        if (!canPost()) return false
        ensureChannel()

        val notification = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(ContextCompat.getColor(context, R.color.notification_accent))
            .setContentTitle(content.title)
            .setContentText(content.text)
            .setSubText(content.subText)
            .setStyle(NotificationCompat.BigTextStyle().bigText(content.text))
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setWhen(fireAt.toEpochMilli())
            .setShowWhen(true)
            .setAutoCancel(true)
            .setContentIntent(openIntent(key, taskId))
            .addAction(0, context.getString(R.string.notify_action_done), actionIntent(ReminderActionReceiver.ACTION_DONE, key, taskId))
            .addAction(0, context.getString(R.string.notify_action_snooze), actionIntent(ReminderActionReceiver.ACTION_SNOOZE, key, taskId))
            .addExtras(android.os.Bundle().apply { putString(EXTRA_TASK_ID, taskId) })
            .build()
        return try {
            compat.notify(key, NOTIFICATION_ID, notification)
            true
        } catch (e: SecurityException) {
            // Erlaubnis zwischen Prüfung und Anzeige entzogen.
            false
        }
    }

    fun cancel(key: String) = compat.cancel(key, NOTIFICATION_ID)

    /** Sichtbare Benachrichtigungen dieser App aus dem Kanal „Erinnerungen“. */
    fun shown(): List<ShownNotification> = try {
        system.activeNotifications.mapNotNull { sbn ->
            val tag = sbn.tag ?: return@mapNotNull null
            if (sbn.id != NOTIFICATION_ID) return@mapNotNull null
            val taskId = sbn.notification.extras.getString(EXTRA_TASK_ID) ?: return@mapNotNull null
            ShownNotification(tag, taskId, Instant.ofEpochMilli(sbn.postTime))
        }
    } catch (e: RuntimeException) {
        emptyList()
    }

    /** Entfernt Benachrichtigungen von Aufgaben, die inzwischen erledigt oder gelöscht sind. */
    fun removeObsolete(data: DataSnapshot): List<String> =
        obsoleteNotifications(shown(), data).map { it.tag.also(::cancel) }

    private fun words() = NotificationWords(
        dates = DateWords(
            today = context.getString(R.string.date_today),
            tomorrow = context.getString(R.string.date_tomorrow),
            yesterday = context.getString(R.string.date_yesterday),
        ),
        deadline = context.getString(R.string.notify_text_deadline),
        block = context.getString(R.string.notify_text_block),
        inbox = context.getString(R.string.nav_inbox),
    )

    private fun openIntent(key: String, taskId: String): PendingIntent {
        val intent = Intent(context, MainActivity::class.java)
            .setAction(ACTION_OPEN_TASK)
            .setData(uri("open", key))
            .putExtra(EXTRA_TASK_ID, taskId)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        return PendingIntent.getActivity(
            context, requestCodeFor("o/$key"), intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    private fun actionIntent(action: String, key: String, taskId: String): PendingIntent {
        val intent = Intent(context, ReminderActionReceiver::class.java)
            .setAction(action)
            .setData(uri("action", key))
            .putExtra(ReminderAlarms.EXTRA_KEY, key)
            .putExtra(EXTRA_TASK_ID, taskId)
        return PendingIntent.getBroadcast(
            context, requestCodeFor("$action/$key"), intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    private fun uri(kind: String, key: String): Uri =
        Uri.Builder().scheme("todoplaner-notify").authority(kind).appendPath(key).build()

    companion object {
        const val CHANNEL_ID = "reminders"
        const val NOTIFICATION_ID = 1
        const val EXTRA_TASK_ID = "taskId"
        const val ACTION_OPEN_TASK = "de.todoplaner.app.OPEN_TASK"
    }
}

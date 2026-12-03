package de.todoplaner.app.notify

import android.app.NotificationChannel
import android.app.NotificationChannelGroup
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
import de.todoplaner.app.i18n.AppLocales
import de.todoplaner.app.ui.format.DateWords
import de.todoplaner.core.model.DataSnapshot
import java.time.Instant
import java.time.ZoneId

/**
 * Zeigt und entfernt Benachrichtigungen in den Kanälen „Priorität 1“ … „Priorität 4“ der Gruppe
 * „Erinnerungen“ (W18, [ReminderChannels]).
 *
 * Kennung einer Benachrichtigung: Tag = Schlüssel der Erinnerung, id = [NOTIFICATION_ID]. So ersetzt
 * ein „Später“ die Benachrichtigung derselben Erinnerung, statt eine zweite zu zeigen. Die Aufgabe
 * steht in den Extras ([EXTRA_TASK_ID]), damit sich Benachrichtigungen erledigter Aufgaben finden lassen.
 */
class ReminderNotifier(private val context: Context) {
    private val compat = NotificationManagerCompat.from(context)
    private val system: NotificationManager = context.getSystemService(NotificationManager::class.java)

    /**
     * Legt Gruppe und die vier Kanäle an und löscht den alten Kanal `reminders`. Mehrfach aufrufen
     * ist harmlos: Android ändert an bestehenden Kanälen nur Name und Beschreibung, nie die
     * Wichtigkeit, die der Nutzer gewählt hat.
     */
    fun ensureChannels() {
        val texts = localized()
        system.createNotificationChannelGroup(NotificationChannelGroup(ReminderChannels.GROUP_ID, texts.getString(R.string.notify_channel_group)))
        system.createNotificationChannels(
            ReminderChannels.ALL.map { id ->
                NotificationChannel(id, channelName(id, texts), ReminderChannels.initialImportance(id)).apply {
                    description = texts.getString(R.string.notify_channel_description)
                    group = ReminderChannels.GROUP_ID
                }
            },
        )
        if (system.getNotificationChannel(ReminderChannels.LEGACY_CHANNEL_ID) != null) {
            system.deleteNotificationChannel(ReminderChannels.LEGACY_CHANNEL_ID)
        }
    }

    /** „Priorität 1“ … „Priorität 4“ / "Priority 1" … "Priority 4" in the UI language. */
    fun channelName(channelId: String, texts: Context = localized()): String =
        texts.getString(R.string.notify_channel_priority, ReminderChannels.priorityOf(channelId))

    /**
     * Texts in the UI language (AP31). The application context follows the system language only
     * below Android 13, so every text goes through this context.
     */
    private fun localized(): Context = AppLocales.wrap(context)

    /** Zustand je Kanal in Prioritätsreihenfolge (App-Benachrichtigungen aus → alle „Aus“). */
    fun channelStates(): List<Pair<String, ChannelState>> {
        val appEnabled = compat.areNotificationsEnabled()
        return ReminderChannels.ALL.map { id ->
            id to if (!appEnabled) ChannelState.OFF else channelState(system.getNotificationChannel(id)?.importance, id)
        }
    }

    /** Erlaubnis erteilt, App-Benachrichtigungen an und nicht alle vier Kanäle aus. */
    fun canPost(): Boolean {
        if (!compat.areNotificationsEnabled()) return false
        return remindersPossible(true, ReminderChannels.ALL.map { channelState(system.getNotificationChannel(it)?.importance, it) })
    }

    /** Zeigt die Erinnerung [key]; `false`, wenn es die Aufgabe nicht gibt oder nichts gezeigt werden darf. */
    fun show(key: String, taskId: String, data: DataSnapshot, fireAt: Instant, now: Instant, zone: ZoneId): Boolean {
        val texts = localized()
        val content = describeNotification(data, key, taskId, now.atZone(zone).toLocalDate(), zone, words(texts)) ?: return false
        if (!compat.areNotificationsEnabled()) return false
        ensureChannels()
        // Kanal zur Priorität beim Anzeigen (unbekannt → P4). Ist er aus, zeigt Android ohnehin nichts.
        val channelId = ReminderChannels.forPriority(data.tasks.firstOrNull { it.id == taskId }?.priority)
        if (channelState(system.getNotificationChannel(channelId)?.importance, channelId) == ChannelState.OFF) return false

        val notification = NotificationCompat.Builder(context, channelId)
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
            .addAction(0, texts.getString(R.string.notify_action_done), actionIntent(ReminderActionReceiver.ACTION_DONE, key, taskId))
            .addAction(0, texts.getString(R.string.notify_action_snooze), actionIntent(ReminderActionReceiver.ACTION_SNOOZE, key, taskId))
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

    private fun words(texts: Context) = NotificationWords(
        dates = DateWords(
            today = texts.getString(R.string.date_today),
            tomorrow = texts.getString(R.string.date_tomorrow),
            yesterday = texts.getString(R.string.date_yesterday),
            locale = texts.resources.configuration.locales[0],
        ),
        deadline = texts.getString(R.string.notify_text_deadline),
        block = texts.getString(R.string.notify_text_block),
        inbox = texts.getString(R.string.nav_inbox),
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
        const val NOTIFICATION_ID = 1
        const val EXTRA_TASK_ID = "taskId"
        const val ACTION_OPEN_TASK = "de.todoplaner.app.OPEN_TASK"
    }
}

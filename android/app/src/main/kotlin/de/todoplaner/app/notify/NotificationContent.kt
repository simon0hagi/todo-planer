package de.todoplaner.app.notify

import de.todoplaner.app.ui.format.DateWords
import de.todoplaner.app.ui.format.formatDeadline
import de.todoplaner.app.ui.format.formatRelativeDate
import de.todoplaner.app.ui.format.formatTime
import de.todoplaner.core.model.DataSnapshot
import java.time.LocalDate
import java.time.ZoneId

/** Texte aus strings.xml, hereingereicht, damit [describeNotification] auf der JVM testbar bleibt. */
data class NotificationWords(
    val dates: DateWords,
    /** „Deadline: %1$s“ */
    val deadline: String,
    /** „Zeitblock: %1$s–%2$s“ */
    val block: String,
    /** Anzeigename für Aufgaben ohne Projekt („Eingang“). */
    val inbox: String,
)

/** Titel = Aufgabentitel; [text]: Block-Zeit, sonst Deadline, sonst Projekt; [subText]: Projekt. */
data class NotificationContent(val title: String, val text: String?, val subText: String?)

/**
 * Inhalt der Benachrichtigung für Erinnerung [key] der Aufgabe [taskId]; `null`, wenn es die
 * Aufgabe nicht gibt. Bei `beforeBlock`-Schlüsseln (`reminderId:blockId`) die Zeit des Blocks.
 */
fun describeNotification(
    data: DataSnapshot,
    key: String,
    taskId: String,
    today: LocalDate,
    zone: ZoneId,
    words: NotificationWords,
): NotificationContent? {
    val task = data.tasks.firstOrNull { it.id == taskId && !it.deleted } ?: return null
    val project = task.projectId?.let { pid -> data.projects.firstOrNull { it.id == pid && !it.deleted } }
    val projectName = project?.name ?: words.inbox

    val blockId = key.substringAfter(':', missingDelimiterValue = "").takeIf { it.isNotEmpty() }
    val block = blockId?.let { bid -> data.timeBlocks.firstOrNull { it.id == bid && !it.deleted && it.taskId == taskId } }

    val text = when {
        block != null -> {
            val start = block.startAt.atZone(zone)
            val end = block.endAt.atZone(zone)
            val startText = "${formatRelativeDate(start.toLocalDate(), today, words.dates)} ${formatTime(start.toLocalTime())}"
            words.block.format(startText, formatTime(end.toLocalTime()))
        }
        task.deadlineDate != null ->
            words.deadline.format(formatDeadline(task.deadlineDate!!, task.deadlineTime, today, words.dates))
        else -> null
    }
    return NotificationContent(
        title = task.title,
        text = text ?: projectName,
        subText = if (text != null) projectName else null,
    )
}

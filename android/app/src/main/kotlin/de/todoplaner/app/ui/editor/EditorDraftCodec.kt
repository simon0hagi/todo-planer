package de.todoplaner.app.ui.editor

import de.todoplaner.core.model.Freq
import de.todoplaner.core.model.Recurrence
import de.todoplaner.core.model.RecurrenceBasis
import de.todoplaner.core.model.ReminderKind
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime

/**
 * Entwurf des Editors als Text für den gesicherten Zustand der Activity (Prozess-Neustart).
 * Nur geräte-lokal und kurzlebig; ein unlesbarer Stand wird verworfen (`null`), dann gilt die
 * Vorbelegung.
 */
internal object EditorDraftCodec {
    private val json = Json { ignoreUnknownKeys = true }

    fun encode(draft: EditorDraft): String = json.encodeToString(Saved.serializer(), Saved.from(draft))

    fun decode(text: String): EditorDraft? = runCatching { json.decodeFromString(Saved.serializer(), text).toDraft() }.getOrNull()

    @Serializable
    private data class Saved(
        val title: String,
        val description: String,
        val priority: Int,
        val projectId: String? = null,
        val sectionId: String? = null,
        val labelIds: List<String> = emptyList(),
        val deadlineDate: String? = null,
        val deadlineTime: String? = null,
        val startDate: String? = null,
        val durationMin: Int? = null,
        val recurrence: SavedRecurrence? = null,
        val reminders: List<SavedReminder> = emptyList(),
        val subtasks: List<SavedSubtask> = emptyList(),
        val recurrenceTouched: Boolean = false,
        val defaultReminderId: String? = null,
        val defaultReminderOffset: Int? = null,
        val defaultReminderDismissed: Boolean = false,
    ) {
        fun toDraft() = EditorDraft(
            title = title,
            description = description,
            priority = priority.coerceIn(1, 4),
            projectId = projectId,
            sectionId = sectionId,
            labelIds = labelIds,
            deadlineDate = deadlineDate?.let(LocalDate::parse),
            deadlineTime = deadlineTime?.let(LocalTime::parse),
            startDate = startDate?.let(LocalDate::parse),
            durationMin = durationMin,
            recurrence = recurrence?.toRecurrence(),
            reminders = reminders.map { it.toDraft() },
            subtasks = subtasks.map { SubtaskDraft(it.id, it.title, it.done, it.isNew) },
            recurrenceTouched = recurrenceTouched,
            defaultReminder = DefaultReminderState(defaultReminderId, defaultReminderOffset, defaultReminderDismissed),
        )

        companion object {
            fun from(d: EditorDraft) = Saved(
                title = d.title,
                description = d.description,
                priority = d.priority,
                projectId = d.projectId,
                sectionId = d.sectionId,
                labelIds = d.labelIds,
                deadlineDate = d.deadlineDate?.toString(),
                deadlineTime = d.deadlineTime?.toString(),
                startDate = d.startDate?.toString(),
                durationMin = d.durationMin,
                recurrence = d.recurrence?.let {
                    SavedRecurrence(it.freq.json, it.interval, it.weekdays, it.monthDay, it.basis.json)
                },
                reminders = d.reminders.map { SavedReminder(it.id, it.kind.json, it.at?.toString(), it.offsetMin, it.isNew) },
                subtasks = d.subtasks.map { SavedSubtask(it.id, it.title, it.done, it.isNew) },
                recurrenceTouched = d.recurrenceTouched,
                defaultReminderId = d.defaultReminder.id,
                defaultReminderOffset = d.defaultReminder.offset,
                defaultReminderDismissed = d.defaultReminder.dismissed,
            )
        }
    }

    @Serializable
    private data class SavedRecurrence(val freq: String, val interval: Int, val weekdays: List<Int>, val monthDay: Int?, val basis: String) {
        fun toRecurrence() = Recurrence(
            freq = Freq.entries.first { it.json == freq },
            interval = interval,
            weekdays = weekdays,
            monthDay = monthDay,
            basis = RecurrenceBasis.entries.first { it.json == basis },
        )
    }

    @Serializable
    private data class SavedReminder(val id: String, val kind: String, val at: String?, val offsetMin: Int?, val isNew: Boolean) {
        fun toDraft() = ReminderDraft(
            id = id,
            kind = ReminderKind.entries.first { it.json == kind },
            at = at?.let(Instant::parse),
            offsetMin = offsetMin,
            isNew = isNew,
        )
    }

    @Serializable
    private data class SavedSubtask(val id: String, val title: String, val done: Boolean, val isNew: Boolean)
}

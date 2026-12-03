package de.todoplaner.core.model

import kotlinx.serialization.json.JsonObject
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime

/*
 * Verbindliche Typen zum Datenmodell (docs/DATA-MODEL.md, spec/schema/records.schema.json).
 * Gegenstück zu web/src/core/model.ts. Änderungen nur durch den Orchestrator.
 *
 * JSON-Namen stehen in docs/DATA-MODEL.md; das Lesen und Schreiben von JSON (mit Erhalt
 * unbekannter Felder) ist Aufgabe des Codecs aus AP5, nicht dieser Klassen.
 */

/** Gemeinsame Felder jedes Datensatzes. [type] ist der JSON-Wert des Feldes `type`. */
sealed interface Record {
    val type: String
    val id: String
    val createdAt: Instant
    val updatedAt: Instant
    val deleted: Boolean

    /**
     * Nur bei gelöschten Datensätzen: id des Datensatzes, dessen Löschen diesen mitgenommen hat;
     * beim selbst gelöschten die eigene id (seit AP20, LOGIC.md 5 und 14). `null` bei nicht
     * gelöschten und bei älteren Löschungen.
     */
    val deletedWith: String?
}

/** Farbschlüssel aus docs/UI-GUIDE.md. Unbekannte Werte werden wie `gray` dargestellt. */
val COLOR_KEYS: List<String> =
    listOf("red", "orange", "yellow", "green", "teal", "blue", "violet", "pink", "gray")

enum class ViewMode(val json: String) { LIST("list"), BOARD("board") }

data class Project(
    override val id: String,
    override val createdAt: Instant,
    override val updatedAt: Instant,
    override val deleted: Boolean = false,
    val name: String,
    val color: String,
    val sortOrder: Double,
    val archived: Boolean = false,
    val viewMode: ViewMode = ViewMode.LIST,
    override val deletedWith: String? = null,
) : Record {
    override val type: String get() = TYPE

    companion object {
        const val TYPE = "project"
    }
}

data class Section(
    override val id: String,
    override val createdAt: Instant,
    override val updatedAt: Instant,
    override val deleted: Boolean = false,
    val projectId: String,
    val name: String,
    val sortOrder: Double,
    override val deletedWith: String? = null,
) : Record {
    override val type: String get() = TYPE

    companion object {
        const val TYPE = "section"
    }
}

enum class Freq(val json: String) { DAILY("daily"), WEEKLY("weekly"), MONTHLY("monthly"), YEARLY("yearly") }

enum class RecurrenceBasis(val json: String) { DEADLINE("deadline"), COMPLETION("completion") }

data class Recurrence(
    val freq: Freq,
    val interval: Int,
    /** 1 = Montag … 7 = Sonntag; nur bei [Freq.WEEKLY]. */
    val weekdays: List<Int> = emptyList(),
    val monthDay: Int? = null,
    val basis: RecurrenceBasis,
)

data class Task(
    override val id: String,
    override val createdAt: Instant,
    override val updatedAt: Instant,
    override val deleted: Boolean = false,
    val title: String,
    val description: String = "",
    /** 1 ist die höchste Priorität, 4 der Normalfall. */
    val priority: Int = 4,
    /** `null` = Eingang. */
    val projectId: String? = null,
    val sectionId: String? = null,
    /** Unteraufgabe von …; nur eine Ebene. */
    val parentId: String? = null,
    val labelIds: List<String> = emptyList(),
    val deadlineDate: LocalDate? = null,
    val deadlineTime: LocalTime? = null,
    /** „Sichtbar ab“ (W5, seit 1.1.0): vor diesem Tag fehlt die Aufgabe in den Arbeitslisten (LOGIC.md 16). */
    val startDate: LocalDate? = null,
    val durationMin: Int? = null,
    val recurrence: Recurrence? = null,
    val completedAt: Instant? = null,
    val sortOrder: Double = 0.0,
    override val deletedWith: String? = null,
) : Record {
    override val type: String get() = TYPE

    companion object {
        const val TYPE = "task"
    }
}

data class Label(
    override val id: String,
    override val createdAt: Instant,
    override val updatedAt: Instant,
    override val deleted: Boolean = false,
    val name: String,
    val color: String,
    override val deletedWith: String? = null,
) : Record {
    override val type: String get() = TYPE

    companion object {
        const val TYPE = "label"
    }
}

enum class ReminderKind(val json: String) {
    ABSOLUTE("absolute"),
    BEFORE_DEADLINE("beforeDeadline"),
    BEFORE_BLOCK("beforeBlock"),
}

data class Reminder(
    override val id: String,
    override val createdAt: Instant,
    override val updatedAt: Instant,
    override val deleted: Boolean = false,
    val taskId: String,
    val kind: ReminderKind,
    val at: Instant? = null,
    val offsetMin: Int? = null,
    override val deletedWith: String? = null,
) : Record {
    override val type: String get() = TYPE

    companion object {
        const val TYPE = "reminder"
    }
}

data class TimeBlock(
    override val id: String,
    override val createdAt: Instant,
    override val updatedAt: Instant,
    override val deleted: Boolean = false,
    val taskId: String,
    val startAt: Instant,
    val endAt: Instant,
    override val deletedWith: String? = null,
    /** Block checked off (W25, LOGIC.md 21); `null` = open. Does not affect the task. */
    val doneAt: Instant? = null,
) : Record {
    override val type: String get() = TYPE

    companion object {
        const val TYPE = "timeBlock"
    }
}

data class Completion(
    override val id: String,
    override val createdAt: Instant,
    override val updatedAt: Instant,
    override val deleted: Boolean = false,
    val taskId: String,
    val completedAt: Instant,
    val deadlineDate: LocalDate? = null,
    override val deletedWith: String? = null,
) : Record {
    override val type: String get() = TYPE

    companion object {
        const val TYPE = "completion"
    }
}

enum class LabelMode(val json: String) { ANY("any"), ALL("all") }

enum class DeadlineCriterion(val json: String) {
    NONE("none"), OVERDUE("overdue"), TODAY("today"), NEXT7("next7"), NEXT30("next30"), ANY("any"),
}

enum class ScheduledCriterion(val json: String) { YES("yes"), NO("no") }

/** `null` bedeutet jeweils „keine Einschränkung“. */
data class FilterCriteria(
    val priorities: List<Int>? = null,
    /** Projekt-ids; der Text `inbox` steht für den Eingang. */
    val projectIds: List<String>? = null,
    val labelIds: List<String>? = null,
    val labelMode: LabelMode? = null,
    val deadline: DeadlineCriterion? = null,
    val scheduled: ScheduledCriterion? = null,
)

data class Filter(
    override val id: String,
    override val createdAt: Instant,
    override val updatedAt: Instant,
    override val deleted: Boolean = false,
    val name: String,
    val color: String,
    val sortOrder: Double,
    val criteria: FilterCriteria = FilterCriteria(),
    override val deletedWith: String? = null,
) : Record {
    override val type: String get() = TYPE

    companion object {
        const val TYPE = "filter"
    }
}

data class Template(
    override val id: String,
    override val createdAt: Instant,
    override val updatedAt: Instant,
    override val deleted: Boolean = false,
    val name: String,
    val content: JsonObject,
    override val deletedWith: String? = null,
) : Record {
    override val type: String get() = TYPE

    companion object {
        const val TYPE = "template"
    }
}

/** Die tatsächlich wirksamen Einstellungen (Vorgaben eingesetzt). */
data class SettingsValues(
    val dailyCapacityMin: Int = 480,
    val defaultBlockMin: Int = 60,
    /** 1 = Montag, 7 = Sonntag. */
    val weekStart: Int = 1,
    val defaultReminderTime: LocalTime = LocalTime.of(9, 0),
    val plannerStartHour: Int = 6,
    /** Frist fürs Aufräumen in Monaten zu 30 Tagen (AP21, SYNC.md „Aufräumen“), 1–120. */
    val purgeMonths: Int = 6,
    /** Standard-Erinnerung bei Deadline ohne Uhrzeit, Minuten vor `defaultReminderTime`; −1 = aus (W17, LOGIC.md 19). */
    val defaultReminderAllDayMin: Int = 1440,
    /** Standard-Erinnerung bei Deadline mit Uhrzeit, Minuten vorher; −1 = aus (W17). */
    val defaultReminderTimedMin: Int = 60,
)

/** Der eine Einstellungs-Datensatz (id ist immer [ID]); `null` bedeutet „Vorgabe“. */
data class Settings(
    override val createdAt: Instant,
    override val updatedAt: Instant,
    override val deleted: Boolean = false,
    val dailyCapacityMin: Int? = null,
    val defaultBlockMin: Int? = null,
    val weekStart: Int? = null,
    val defaultReminderTime: LocalTime? = null,
    val plannerStartHour: Int? = null,
    val purgeMonths: Int? = null,
    val defaultReminderAllDayMin: Int? = null,
    val defaultReminderTimedMin: Int? = null,
    override val deletedWith: String? = null,
) : Record {
    override val id: String get() = ID
    override val type: String get() = TYPE

    companion object {
        const val TYPE = "settings"
        const val ID = "settings"
    }
}

/**
 * Der gesamte Datenbestand im Arbeitsspeicher, **einschließlich gelöschter Datensätze**
 * (`deleted = true`) – die Logik filtert selbst. [settings] ist `null`, solange es den Datensatz
 * nicht gibt.
 */
data class DataSnapshot(
    val projects: List<Project> = emptyList(),
    val sections: List<Section> = emptyList(),
    val tasks: List<Task> = emptyList(),
    val labels: List<Label> = emptyList(),
    val reminders: List<Reminder> = emptyList(),
    val timeBlocks: List<TimeBlock> = emptyList(),
    val completions: List<Completion> = emptyList(),
    val filters: List<Filter> = emptyList(),
    val templates: List<Template> = emptyList(),
    val settings: Settings? = null,
)

/** Ergebnis von `computeNotifications`. */
data class NotificationEntry(val key: String, val taskId: String, val fireAt: Instant)

data class TodayView(val overdue: List<String>, val today: List<String>)

data class UpcomingDay(val date: LocalDate, val taskIds: List<String>)

data class ProjectViewTask(val taskId: String, val subtaskIds: List<String>)

/** [sectionId] `null` = Aufgaben ohne Abschnitt (steht immer an erster Stelle, auch wenn leer). */
data class ProjectViewSection(val sectionId: String?, val tasks: List<ProjectViewTask>)

data class ProjectView(val sections: List<ProjectViewSection>)

/** Art eines Eintrags der Erledigt-Ansicht (LOGIC.md 13). */
enum class CompletedKind(val json: String) { TASK("task"), COMPLETION("completion") }

/** Gruppe eines Eintrags der Erledigt-Ansicht (LOGIC.md 13). */
enum class CompletedGroup(val json: String) { TODAY("today"), YESTERDAY("yesterday"), WEEK("week"), OLDER("older") }

/**
 * Eintrag der Erledigt-Ansicht (`completedView`, LOGIC.md 13): eine erledigte Aufgabe
 * ([CompletedKind.TASK], [id] = [taskId]) oder ein Verlaufseintrag einer wiederkehrenden Aufgabe
 * ([CompletedKind.COMPLETION], [id] = id des `completion`-Datensatzes).
 */
data class CompletedEntry(
    val kind: CompletedKind,
    val id: String,
    val taskId: String,
    val at: Instant,
    val group: CompletedGroup,
)

/** Art eines Eintrags im Papierkorb (LOGIC.md 14). */
enum class TrashKind(val json: String) { TASK("task"), PROJECT("project") }

/** Eintrag des Papierkorbs (`trashView`, LOGIC.md 14): eine gelöschte Wurzel; [deletedAt] = ihr `updatedAt`. */
data class TrashEntry(val kind: TrashKind, val id: String, val deletedAt: Instant)

/** Glied einer Löschgruppe (`deletionGroup`, LOGIC.md 14). */
data class RecordRef(val type: String, val id: String)

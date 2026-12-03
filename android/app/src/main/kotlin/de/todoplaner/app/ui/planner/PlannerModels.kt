package de.todoplaner.app.ui.planner

import de.todoplaner.app.domain.planner.BlockSegment
import de.todoplaner.app.domain.planner.PlannerMode
import de.todoplaner.app.domain.planner.TrayGroup
import de.todoplaner.app.domain.planner.TraySort
import de.todoplaner.app.domain.planner.daySegments
import de.todoplaner.app.domain.planner.gridStartHour
import de.todoplaner.app.domain.planner.groupCandidates
import de.todoplaner.app.domain.planner.minuteOfDay
import de.todoplaner.app.domain.planner.newBlockMinutes
import de.todoplaner.app.domain.planner.planningCandidates
import de.todoplaner.app.domain.planner.visibleDays
import de.todoplaner.core.logic.DayLoad
import de.todoplaner.core.logic.dayLoad
import de.todoplaner.core.logic.resolveSettings
import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.model.Project
import de.todoplaner.core.model.Section
import de.todoplaner.core.model.Task
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId

/** Ein Stück eines Zeitblocks an einem Tag, mit dem, was der Block von seiner Aufgabe zeigt. */
data class BlockUi(
    val segment: BlockSegment,
    val title: String,
    val priority: Int,
    val completed: Boolean,
    /** Lokale Uhrzeit des Blockbeginns (auch wenn dieses Segment die Fortsetzung am Folgetag ist). */
    val blockStartMin: Int,
    /** Echte Dauer des ganzen Blocks in Minuten. */
    val blockDurationMin: Int,
    /** W25: the block itself is checked off (`doneAt` set). */
    val done: Boolean = false,
    /** W27: where the task comes from (project · section or Inbox). */
    val origin: BlockOrigin = BlockOrigin(null, null, null),
) {
    val blockId: String get() = segment.block.id
    val taskId: String get() = segment.block.taskId

    /** Schlüssel für Compose: ein Block kann an zwei Tagen je ein Segment haben. */
    val key: String get() = "${segment.block.id}@${segment.dayIndex}"
}

/**
 * W27: origin of a block's task. [projectName] `null` = Inbox (display text, AP31); [sectionName]
 * only with a project; [color] = project color key. Names are user data as stored.
 */
data class BlockOrigin(val projectName: String?, val sectionName: String?, val color: String?) {
    val inbox: Boolean get() = projectName == null

    /** „Projekt · Abschnitt“, without a section only the project; `null` for the Inbox. */
    val label: String? get() = projectName?.let { p -> sectionName?.let { "$p · $it" } ?: p }
}

/**
 * W27: origin of [task] from its own record (also for subtasks, like the tray). An unknown or
 * deleted project counts as Inbox (like `inboxView`); a section only counts if it exists, is not
 * deleted and belongs to that project.
 */
fun blockOrigin(task: Task, projects: Map<String, Project>, sections: Map<String, Section>): BlockOrigin {
    val project = task.projectId?.let(projects::get) ?: return BlockOrigin(null, null, null)
    val section = task.sectionId?.let(sections::get)?.takeIf { it.projectId == project.id }
    return BlockOrigin(project.name, section?.name, project.color)
}

/** Deadline einer offenen Aufgabe an einem angezeigten Tag; [minute] `null` = ohne Uhrzeit. */
data class DeadlineUi(
    val taskId: String,
    val title: String,
    val priority: Int,
    val dayIndex: Int,
    val minute: Int?,
)

/** Zeile der Einplan-Liste. */
data class CandidateUi(
    val taskId: String,
    val title: String,
    val priority: Int,
    val deadlineDate: LocalDate?,
    val deadlineTime: LocalTime?,
    val overdue: Boolean,
    /** Länge eines neuen Blocks für diese Aufgabe (Restzeit bzw. Dauer/Vorgabe, W10). */
    val blockMin: Int,
    /** Unteraufgabe direkt unter ihrer Elternaufgabe (eingerückt, AP27 W7). */
    val indent: Boolean = false,
    /** Titel der fehlenden Elternaufgabe als Vorsatz („Umzug › Kartons“). */
    val parentTitle: String? = null,
    /** Ordner: Projektname, `null` = Eingang. */
    val folderName: String? = null,
    /** Farbschlüssel des Projekts, `null` beim Eingang. */
    val folderColor: String? = null,
    /** Restzeit in Minuten (W10), `null` ohne `durationMin`. */
    val remainingMin: Int? = null,
    /** W24: local start of the missed block (date and time), `null` if the task is not missed. */
    val missedDate: LocalDate? = null,
    val missedTime: LocalTime? = null,
) {
    val missed: Boolean get() = missedDate != null
}

data class PlannerUiState(
    val mode: PlannerMode,
    val days: List<LocalDate>,
    val today: LocalDate,
    /** Lokale Uhrzeit von „jetzt“ als Minute des Tages (für die Jetzt-Linie und das erste Scrollen). */
    val nowMinute: Int,
    /** Erste Stunde des Rasters. */
    val startHour: Int,
    val blocks: List<BlockUi>,
    /** Deadlines mit Uhrzeit: Linie im Raster. */
    val timedDeadlines: List<DeadlineUi>,
    /** Deadlines ohne Uhrzeit je Tag: Markierung im Tageskopf. */
    val dayDeadlines: List<List<DeadlineUi>>,
    /** Verplante Zeit und Kapazität je angezeigtem Tag (LOGIC.md 10). */
    val dayLoads: List<DayLoad>,
    val candidates: List<CandidateUi>,
    /** Sortierung der Ablage (W7). */
    val traySort: TraySort,
    /** Ablage in Gruppen nach Ordner und Abschnitt (AP28); `null` bei Suche (flache Liste). */
    val trayGroups: List<TrayGroup<CandidateUi>>? = null,
    /** Zugeklappte Gruppen (Schlüssel `inbox`, Projekt- bzw. Abschnitts-id), je Gerät gemerkt. */
    val trayCollapsed: Set<String> = emptySet(),
    val query: String,
    val defaultBlockMin: Int,
    val weekStart: Int,
    val plannerStartHour: Int,
) {
    /** Spalte des heutigen Tages, falls er angezeigt wird. */
    val todayIndex: Int? get() = days.indexOf(today).takeIf { it >= 0 }
    val segments: List<BlockSegment> get() = blocks.map { it.segment }
}

/**
 * Baut den Zustand des Planers. Gezeigt werden Blöcke, deren Aufgabe es gibt (nicht gelöscht;
 * Unteraufgabe: Elternaufgabe nicht gelöscht) – Blöcke erledigter Aufgaben blasser
 * (UI-LEITFADEN „Planer“). Deadlines nur von sichtbaren (offenen) Aufgaben.
 */
fun buildPlannerState(
    data: DataSnapshot,
    today: LocalDate,
    now: Instant,
    zone: ZoneId,
    mode: PlannerMode,
    anchor: LocalDate,
    query: String,
    traySort: TraySort = TraySort.DEADLINE,
    trayCollapsed: Set<String> = emptySet(),
): PlannerUiState {
    val settings = resolveSettings(data.settings)
    val days = visibleDays(anchor, mode, settings.weekStart)
    val tasks = data.tasks.associateBy { it.id }

    fun exists(task: Task): Boolean {
        if (task.deleted) return false
        val parent = task.parentId ?: return true
        return tasks[parent]?.deleted == false
    }

    fun open(task: Task): Boolean {
        if (!exists(task) || task.completedAt != null) return false
        val parent = task.parentId ?: return true
        return tasks[parent]?.completedAt == null
    }

    val projects = data.projects.filter { !it.deleted }.associateBy { it.id }
    val sections = data.sections.filter { !it.deleted }.associateBy { it.id }
    val blocks = daySegments(data.timeBlocks.filter { block -> tasks[block.taskId]?.let(::exists) == true }, days, zone)
        .map { segment ->
            val task = tasks.getValue(segment.block.taskId)
            BlockUi(
                segment = segment,
                title = task.title,
                priority = task.priority,
                completed = task.completedAt != null,
                blockStartMin = minuteOfDay(segment.block.startAt, zone),
                blockDurationMin = Duration.between(segment.block.startAt, segment.block.endAt).toMinutes().toInt(),
                done = segment.block.doneAt != null,
                origin = blockOrigin(task, projects, sections),
            )
        }

    val deadlines = tasks.values
        .filter { open(it) && it.deadlineDate in days }
        .sortedWith(compareBy<Task>({ it.deadlineTime ?: LocalTime.MAX }, { it.priority }, { it.sortOrder }, { it.id }))
        .map { task ->
            DeadlineUi(
                taskId = task.id,
                title = task.title,
                priority = task.priority,
                dayIndex = days.indexOf(task.deadlineDate),
                minute = task.deadlineTime?.let { it.hour * 60 + it.minute },
            )
        }
    val timed = deadlines.filter { it.minute != null }

    val raw = planningCandidates(data, today, days, zone, query, traySort, now)
    val candidates = raw.map { candidate ->
        val task = candidate.task
        val project = task.projectId?.let(projects::get)
        val missedStart = candidate.missed?.startAt?.atZone(zone)
        CandidateUi(
            taskId = task.id,
            title = task.title,
            priority = task.priority,
            deadlineDate = task.deadlineDate,
            deadlineTime = task.deadlineTime,
            overdue = task.deadlineDate?.isBefore(today) == true,
            blockMin = newBlockMinutes(data, task.id, settings.defaultBlockMin, now),
            indent = candidate.indent,
            parentTitle = candidate.parentTitle,
            folderName = project?.name,
            folderColor = project?.color,
            remainingMin = candidate.remainingMin,
            missedDate = missedStart?.toLocalDate(),
            missedTime = missedStart?.toLocalTime()?.withSecond(0)?.withNano(0),
        )
    }
    // AP28 (W15): ohne Suchtext in Gruppen nach Ordner und Abschnitt; mit Suchtext flach.
    val uiById = candidates.associateBy { it.taskId }
    val trayGroups = if (query.isBlank()) groupCandidates(data, raw).map { group -> group.mapItems { uiById.getValue(it.task.id) } } else null

    return PlannerUiState(
        mode = mode,
        days = days,
        today = today,
        nowMinute = minuteOfDay(now, zone),
        startHour = gridStartHour(settings.plannerStartHour, blocks.map { it.segment.startMin } + timed.map { it.minute!! }),
        blocks = blocks,
        timedDeadlines = timed,
        dayDeadlines = days.indices.map { index -> deadlines.filter { it.dayIndex == index && it.minute == null } },
        dayLoads = days.map { dayLoad(data, it, zone) },
        candidates = candidates,
        traySort = traySort,
        trayGroups = trayGroups,
        trayCollapsed = trayCollapsed,
        query = query,
        defaultBlockMin = settings.defaultBlockMin,
        weekStart = settings.weekStart,
        plannerStartHour = settings.plannerStartHour,
    )
}

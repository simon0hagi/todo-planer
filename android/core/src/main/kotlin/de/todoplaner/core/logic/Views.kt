package de.todoplaner.core.logic

import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.model.ProjectView
import de.todoplaner.core.model.ProjectViewSection
import de.todoplaner.core.model.ProjectViewTask
import de.todoplaner.core.model.Task
import de.todoplaner.core.model.TodayView
import de.todoplaner.core.model.UpcomingDay
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId

/*
 * Ansichten nach docs/LOGIK.md, Abschnitt 4, mit den Robustheitsregeln aus DATENMODELL.md.
 *
 * Vergleiche: ids als Text nach UTF-16-Codeeinheiten (wie `<` in JavaScript), `sortOrder` als
 * Zahl, wobei -0.0 und 0.0 gleich sind (wie in JavaScript).
 */

/** offen = nicht gelöscht und nicht erledigt. */
internal fun Task.isOpen(): Boolean = !deleted && completedAt == null

/** Vergleicht zwei Zahlen so wie `a - b` in JavaScript (-0.0 == 0.0). */
internal fun compareNumbers(a: Double, b: Double): Int = if (a < b) -1 else if (a > b) 1 else 0

/** Aufgaben nach id (bei doppelten ids gewinnt die letzte) und Sichtbarkeit. */
internal class TaskIndex(tasks: List<Task>) {
    val byId: Map<String, Task> = tasks.associateBy { it.id }

    /** Sichtbar = offen und, falls Unteraufgabe, die Elternaufgabe existiert und ist offen. */
    fun isVisible(task: Task): Boolean {
        if (!task.isOpen()) return false
        val parentId = task.parentId ?: return true
        return byId[parentId]?.isOpen() == true
    }

    fun visibleTasks(): List<Task> = byId.values.filter(::isVisible)

    /** Sichtbar und am Tag [day] gestartet (LOGIK.md 16). */
    fun visibleStartedTasks(day: LocalDate): List<Task> =
        byId.values.filter { isVisible(it) && isStarted(it, it.parentId?.let(byId::get), day) }
}

/**
 * Gestartet am Tag [day] (LOGIK.md 16, „Sichtbar ab“): `startDate` fehlt oder ist ≤ [day], und bei
 * einer Unteraufgabe ist auch die Elternaufgabe [parent] gestartet (fehlt sie, entscheidet allein
 * die Aufgabe).
 */
fun isStarted(task: Task, parent: Task?, day: LocalDate): Boolean {
    fun own(t: Task) = t.startDate.let { it == null || it <= day }
    if (!own(task)) return false
    return task.parentId == null || parent == null || own(parent)
}

/** priority, sortOrder, id – der gemeinsame Schluss aller Sortierungen. */
private val byPrioritySortOrderId: Comparator<Task> = Comparator { a, b ->
    a.priority.compareTo(b.priority).takeIf { it != 0 }
        ?: compareNumbers(a.sortOrder, b.sortOrder).takeIf { it != 0 }
        ?: a.id.compareTo(b.id)
}

private val bySortOrderId: Comparator<Task> = Comparator { a, b ->
    compareNumbers(a.sortOrder, b.sortOrder).takeIf { it != 0 } ?: a.id.compareTo(b.id)
}

/**
 * Aufgaben, deren `deadlineDate` = [day] ist oder die einen Zeitblock an [day] haben.
 * Sortiert nach Uhrzeit (frühester Blockbeginn an [day], sonst `deadlineTime` falls Deadline an
 * [day]; ohne Uhrzeit zuletzt), `priority`, `sortOrder`, `id`.
 */
fun dayView(data: DataSnapshot, day: LocalDate, zone: ZoneId): List<String> =
    dayViewOf(TaskIndex(data.tasks), data, day, zone, startedOn = null)

/** [startedOn]: nur Aufgaben, die an diesem Tag gestartet sind (LOGIK.md 16); `null` = alle. */
private fun dayViewOf(index: TaskIndex, data: DataSnapshot, day: LocalDate, zone: ZoneId, startedOn: LocalDate?): List<String> {
    // LOGIK.md 9: Von mehreren Blöcken am Tag zählt der früheste nach Zeitpunkt; verglichen wird
    // dann dessen lokale Uhrzeit (doppelte Herbststunde: gleiche Uhrzeit gilt als gleich).
    val firstBlockStart = HashMap<String, Instant>()
    for (block in data.timeBlocks) {
        if (block.deleted) continue
        if (block.startAt.atZone(zone).toLocalDate() != day) continue
        firstBlockStart.merge(block.taskId, block.startAt, ::minOf)
    }
    val blockTimes: Map<String, LocalTime> = firstBlockStart.mapValues { it.value.atZone(zone).toLocalTime() }

    data class Entry(val task: Task, val time: LocalTime?)

    val candidates = if (startedOn == null) index.visibleTasks() else index.visibleStartedTasks(startedOn)
    val entries = candidates
        .filter { it.deadlineDate == day || it.id in blockTimes }
        .map { task -> Entry(task, blockTimes[task.id] ?: task.deadlineTime.takeIf { task.deadlineDate == day }) }

    val byTime = Comparator<Entry> { a, b ->
        when {
            a.time == null && b.time == null -> 0
            a.time == null -> 1
            b.time == null -> -1
            else -> a.time.compareTo(b.time)
        }
    }
    return entries
        .sortedWith(byTime.then { a, b -> byPrioritySortOrderId.compare(a.task, b.task) })
        .map { it.task.id }
}

/**
 * `overdue`: sichtbare Aufgaben mit `deadlineDate` < [today], nach `deadlineDate`, `priority`,
 * `sortOrder`, `id`. `today`: [dayView] für [today] ohne die überfälligen Aufgaben. Beide nur mit
 * Aufgaben, die am Tag [today] gestartet sind (LOGIK.md 16).
 */
fun todayView(data: DataSnapshot, today: LocalDate, zone: ZoneId): TodayView {
    val index = TaskIndex(data.tasks)
    val overdue = index.visibleStartedTasks(today)
        .filter { val d = it.deadlineDate; d != null && d < today }
        .sortedWith(compareBy<Task> { it.deadlineDate }.then(byPrioritySortOrderId))
        .map { it.id }
    val overdueSet = overdue.toSet()
    val todayIds = dayViewOf(index, data, today, zone, startedOn = today).filter { it !in overdueSet }
    return TodayView(overdue = overdue, today = todayIds)
}

/**
 * [days] aufeinander folgende Tage ab [from], je [dayView]; leere Tage sind enthalten. Nur Aufgaben,
 * die am Tag [from] gestartet sind (LOGIK.md 16): Demnächst zeigt, was jetzt schon dran ist.
 */
fun upcomingView(data: DataSnapshot, from: LocalDate, days: Int, zone: ZoneId): List<UpcomingDay> {
    if (days <= 0) return emptyList()
    val index = TaskIndex(data.tasks)
    return (0 until days).map { i ->
        val date = from.plusDays(i.toLong())
        UpcomingDay(date, dayViewOf(index, data, date, zone, startedOn = from))
    }
}

/**
 * Sichtbare Aufgaben ohne Elternaufgabe mit `projectId: null` oder unbekanntem/gelöschtem
 * Projekt, nach `sortOrder`, `id`. (Archivierte Projekte zählen als vorhanden.) Nur am Tag [today]
 * gestartete Aufgaben (LOGIK.md 16).
 */
fun inboxView(data: DataSnapshot, today: LocalDate): List<String> {
    val liveProjects = data.projects.filter { !it.deleted }.map { it.id }.toSet()
    return TaskIndex(data.tasks).visibleStartedTasks(today)
        .filter { it.parentId == null && (it.projectId == null || it.projectId !in liveProjects) }
        .sortedWith(bySortOrderId)
        .map { it.id }
}

/**
 * Projektansicht: zuerst „ohne Abschnitt“ (`sectionId = null`, immer vorhanden), dann die nicht
 * gelöschten Abschnitte des Projekts nach `sortOrder`, `id`. Je Abschnitt die sichtbaren Aufgaben
 * des Projekts ohne Elternaufgabe nach `sortOrder`, `id`, darunter ihre sichtbaren Unteraufgaben
 * nach `sortOrder`, `id`.
 *
 * Annahmen (im Vertrag nicht geregelt):
 * - Ist das Projekt unbekannt oder gelöscht, enthält die Ansicht nur den leeren Abschnitt „ohne
 *   Abschnitt“ (seine Aufgaben stehen dann im Eingang).
 * - Eine Aufgabe, deren `sectionId` unbekannt, gelöscht oder einem anderen Projekt zugeordnet
 *   ist, steht unter „ohne Abschnitt“.
 * - Unteraufgaben stehen unter ihrer Elternaufgabe, unabhängig von ihrem eigenen
 *   `projectId`/`sectionId`.
 */
fun projectView(data: DataSnapshot, projectId: String): ProjectView {
    val project = data.projects.lastOrNull { it.id == projectId }
    if (project == null || project.deleted) {
        return ProjectView(listOf(ProjectViewSection(null, emptyList())))
    }

    val sections = data.sections
        .filter { !it.deleted && it.projectId == projectId }
        .associateBy { it.id }
        .values
        .sortedWith { a, b -> compareNumbers(a.sortOrder, b.sortOrder).takeIf { it != 0 } ?: a.id.compareTo(b.id) }
    val sectionIds = sections.map { it.id }.toSet()

    val index = TaskIndex(data.tasks)
    val visible = index.visibleTasks()
    val subtasksByParent = visible.filter { it.parentId != null }.groupBy { it.parentId!! }
    val topLevel = visible.filter { it.parentId == null && it.projectId == projectId }

    fun entry(task: Task) = ProjectViewTask(
        taskId = task.id,
        subtaskIds = subtasksByParent[task.id].orEmpty().sortedWith(bySortOrderId).map { it.id },
    )

    val bySection = topLevel.groupBy { task -> task.sectionId?.takeIf { it in sectionIds } }
    fun tasksOf(sectionId: String?) = bySection[sectionId].orEmpty().sortedWith(bySortOrderId).map(::entry)

    return ProjectView(
        listOf(ProjectViewSection(null, tasksOf(null))) +
            sections.map { ProjectViewSection(it.id, tasksOf(it.id)) },
    )
}

/** Schlüssel des Eingangs in [folderCounts]. */
const val INBOX_COUNT_KEY = "inbox"

/**
 * Zahl offener Aufgaben je Ordner (LOGIK.md 20, W19): sichtbare, am Tag [today] gestartete Aufgaben
 * ohne Elternaufgabe. Schlüssel `inbox` (ohne bzw. mit unbekanntem/gelöschtem Projekt, wie
 * [inboxView]) oder die Projekt-id; archivierte Projekte zählen für sich. Ordner mit 0 fehlen.
 */
fun folderCounts(data: DataSnapshot, today: LocalDate): Map<String, Int> {
    val liveProjects = data.projects.filter { !it.deleted }.map { it.id }.toSet()
    val counts = LinkedHashMap<String, Int>()
    for (t in TaskIndex(data.tasks).visibleStartedTasks(today)) {
        if (t.parentId != null) continue
        val key = t.projectId?.takeIf { it in liveProjects } ?: INBOX_COUNT_KEY
        counts[key] = (counts[key] ?: 0) + 1
    }
    return counts
}

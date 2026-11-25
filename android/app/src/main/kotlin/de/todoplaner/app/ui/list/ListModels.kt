package de.todoplaner.app.ui.list

import de.todoplaner.app.domain.SortMode
import de.todoplaner.app.domain.bySortOrder
import de.todoplaner.app.domain.comparatorFor
import de.todoplaner.app.domain.isStartedOn
import de.todoplaner.app.domain.isVisible
import de.todoplaner.app.domain.labelView
import de.todoplaner.app.domain.searchTasks
import de.todoplaner.app.domain.visibleFrom
import de.todoplaner.core.logic.filterView
import de.todoplaner.core.logic.inboxView
import de.todoplaner.core.logic.projectView
import de.todoplaner.core.logic.resolveSettings
import de.todoplaner.core.logic.todayView
import de.todoplaner.core.logic.upcomingView
import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.model.FilterCriteria
import de.todoplaner.core.model.Task
import de.todoplaner.core.model.ViewMode
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.ZoneId

/** Welche Liste gezeigt wird. */
sealed interface ListSpec {
    data object Today : ListSpec
    data object Inbox : ListSpec
    data class Upcoming(val days: Int = 14) : ListSpec
    data class Project(val projectId: String) : ListSpec
    data class Label(val labelId: String) : ListSpec
    data class Filter(val filterId: String) : ListSpec
    data object Search : ListSpec

    val supportsSorting: Boolean get() = this is Inbox || this is Project || this is Label || this is Filter || this is Search
    val supportsManualOrder: Boolean get() = this is Inbox || this is Project
}

data class LabelChipUi(val name: String, val color: String)

data class TaskRowUi(
    /** Schlüssel in der Liste (eine Aufgabe kann in „Demnächst“ mehrfach vorkommen). */
    val key: String,
    val id: String,
    val title: String,
    val priority: Int,
    val completed: Boolean,
    val deadlineDate: LocalDate?,
    val deadlineTime: LocalTime?,
    val overdue: Boolean,
    /** Nächster (oder heutiger) Zeitblock, lokal. */
    val blockStart: LocalDateTime?,
    /** `null` = keine Projektangabe zeigen. */
    val projectLabel: ProjectLabel?,
    val labels: List<LabelChipUi>,
    val recurring: Boolean,
    val subtasksDone: Int,
    val subtasksTotal: Int,
    val isSubtask: Boolean,
    val indented: Boolean,
    val hasChildren: Boolean,
    val collapsed: Boolean,
    /** Geschwistergruppe für manuelles Umsortieren; `null` = nicht umsortierbar. */
    val groupKey: String?,
    val canMoveUp: Boolean,
    val canMoveDown: Boolean,
    /**
     * „Sichtbar ab“ (W5): Tag, ab dem die noch nicht gestartete Aufgabe in den Arbeitslisten
     * erscheint; `null` = schon gestartet (oder erledigt). Die Zeile ist dann blass mit „ab …“.
     */
    val startsOn: LocalDate? = null,
    /** Beschreibungsauszug unter dem Titel (W13); `null` = keine Beschreibung. */
    val excerpt: Excerpt? = null,
)

/** Projektangabe in der Zeile; [name] `null` = Eingang. */
data class ProjectLabel(val name: String?, val color: String?)

enum class HeaderKind { OVERDUE, TODAY, DAY, SECTION }

sealed interface ListItem {
    val key: String

    data class Header(
        override val key: String,
        val kind: HeaderKind,
        val date: LocalDate? = null,
        val sectionId: String? = null,
        val name: String? = null,
        val count: Int = 0,
        val collapsed: Boolean = false,
        val canMoveUp: Boolean = false,
        val canMoveDown: Boolean = false,
    ) : ListItem

    data class Row(val task: TaskRowUi) : ListItem {
        override val key: String get() = task.key
    }

    /** Platz zum Anlegen eines Abschnitts am Ende der Projektansicht. */
    data object AddSection : ListItem {
        override val key: String get() = "add-section"
    }
}

data class ProjectInfo(
    val id: String,
    val name: String,
    val color: String,
    val archived: Boolean,
    val viewMode: ViewMode = ViewMode.LIST,
)

data class LabelInfo(val id: String, val name: String, val color: String)

data class FilterInfo(val id: String, val name: String, val color: String, val criteria: FilterCriteria)

data class ListUiState(
    val spec: ListSpec,
    val today: LocalDate,
    val items: List<ListItem> = emptyList(),
    /** Keine einzige Aufgabe in der Ansicht. */
    val isEmpty: Boolean = true,
    val sortMode: SortMode = SortMode.MANUAL,
    val project: ProjectInfo? = null,
    val label: LabelInfo? = null,
    val filter: FilterInfo? = null,
    /** Projekt, Label bzw. Filter gibt es nicht (mehr). */
    val missing: Boolean = false,
    val query: String = "",
    /** Suche: „Erledigte einbeziehen“ (gilt nur für die laufende Suche, AP22). */
    val includeDone: Boolean = false,
    /** Wochenbeginn aus den Einstellungen (für „Nächste Woche“). */
    val weekStart: Int = 1,
) {
    /** Archiviertes Projekt: nur lesbar (kein Abhaken, Umsortieren, Anlegen, Ändern). */
    val readOnly: Boolean get() = project?.archived == true
}

/** Baut den Zustand einer Liste aus dem Datenbestand (rein, für Tests). */
fun buildListState(
    spec: ListSpec,
    data: DataSnapshot,
    today: LocalDate,
    zone: ZoneId,
    now: Instant,
    sortMode: SortMode,
    collapsed: Set<String>,
    query: String,
    includeDone: Boolean = false,
): ListUiState {
    val ctx = RowContext(data, today, zone, now)
    val effectiveSort = if (spec.supportsSorting) sortMode else SortMode.MANUAL
    var manual = spec.supportsManualOrder && effectiveSort == SortMode.MANUAL
    val items = ArrayList<ListItem>()
    var taskCount = 0
    var project: ProjectInfo? = null
    var label: LabelInfo? = null
    var filter: FilterInfo? = null
    var missing = false

    fun addRows(ids: List<String>, showProject: Boolean, keyPrefix: String = "") {
        ids.forEach { id ->
            val task = ctx.byId[id] ?: return@forEach
            items += ListItem.Row(ctx.row(task, showProject, keyPrefix = keyPrefix))
            taskCount++
        }
    }

    /** Aufgaben einer Gruppe mit ihren Unteraufgaben (eingerückt, auf-/zuklappbar). */
    fun addTree(topLevel: List<Task>, groupKey: String?, showProject: Boolean, startedOnly: Boolean = false) {
        val sorted = topLevel.sortedWith(comparatorFor(effectiveSort))
        sorted.forEachIndexed { index, task ->
            val children = ctx.visibleChildren(task.id, startedOnly).sortedWith(comparatorFor(effectiveSort))
            val isCollapsed = task.id in collapsed
            items += ListItem.Row(
                ctx.row(
                    task, showProject,
                    hasChildren = children.isNotEmpty(), collapsed = isCollapsed,
                    groupKey = groupKey?.takeIf { manual },
                    canMoveUp = manual && groupKey != null && index > 0,
                    canMoveDown = manual && groupKey != null && index < sorted.lastIndex,
                ),
            )
            taskCount++
            if (!isCollapsed) {
                children.forEachIndexed { ci, child ->
                    items += ListItem.Row(
                        ctx.row(
                            child, showProject = false, indented = true,
                            groupKey = "p:${task.id}".takeIf { manual },
                            canMoveUp = manual && ci > 0, canMoveDown = manual && ci < children.lastIndex,
                        ),
                    )
                }
            }
        }
    }

    when (spec) {
        ListSpec.Today -> {
            val view = todayView(data, today, zone)
            if (view.overdue.isNotEmpty()) {
                items += ListItem.Header("h-overdue", HeaderKind.OVERDUE, count = view.overdue.size)
                addRows(view.overdue, showProject = true)
            }
            if (view.today.isNotEmpty() || view.overdue.isNotEmpty()) {
                items += ListItem.Header("h-today", HeaderKind.TODAY, date = today, count = view.today.size)
            }
            addRows(view.today, showProject = true)
        }

        ListSpec.Inbox -> {
            val ids = inboxView(data, today)
            // Wie der Eingang selbst: noch nicht gestartete Unteraufgaben fehlen (LOGIK.md 16).
            addTree(ids.mapNotNull { ctx.byId[it] }, groupKey = "inbox", showProject = false, startedOnly = true)
        }

        is ListSpec.Upcoming -> {
            upcomingView(data, today, spec.days, zone).forEach { day ->
                items += ListItem.Header("h-${day.date}", HeaderKind.DAY, date = day.date, count = day.taskIds.size)
                addRows(day.taskIds, showProject = true, keyPrefix = "${day.date}/")
            }
        }

        is ListSpec.Project -> {
            val p = data.projects.lastOrNull { it.id == spec.projectId }
            if (p == null || p.deleted) {
                missing = true
            } else {
                project = ProjectInfo(p.id, p.name, p.color, p.archived, p.viewMode)
                // Archiviert = nur lesbar: keine Umsortier-Gruppen, keine Abschnitt-Verschiebungen, kein „Abschnitt hinzufügen“.
                if (p.archived) manual = false
                val view = projectView(data, p.id)
                val sectionsById = data.sections.associateBy { it.id }
                val realSections = view.sections.filter { it.sectionId != null }
                view.sections.forEach { section ->
                    val sectionId = section.sectionId
                    val top = section.tasks.mapNotNull { ctx.byId[it.taskId] }
                    if (sectionId != null) {
                        val index = realSections.indexOf(section)
                        val headerKey = "s:$sectionId"
                        val isCollapsed = headerKey in collapsed
                        items += ListItem.Header(
                            key = "h-$sectionId", kind = HeaderKind.SECTION, sectionId = sectionId,
                            name = sectionsById[sectionId]?.name, count = top.size, collapsed = isCollapsed,
                            canMoveUp = !p.archived && index > 0, canMoveDown = !p.archived && index < realSections.lastIndex,
                        )
                        if (isCollapsed) {
                            taskCount += top.size
                            return@forEach
                        }
                    }
                    addTree(top, groupKey = "s:${sectionId ?: "-"}", showProject = false)
                }
                if (!p.archived) items += ListItem.AddSection
            }
        }

        is ListSpec.Label -> {
            val l = data.labels.lastOrNull { it.id == spec.labelId }
            if (l == null || l.deleted) {
                missing = true
            } else {
                label = LabelInfo(l.id, l.name, l.color)
                val ids = labelView(data, l.id, today)
                val tasks = ids.mapNotNull { ctx.byId[it] }.sortedWith(comparatorFor(effectiveSort))
                addRows(tasks.map { it.id }, showProject = true)
            }
        }

        is ListSpec.Filter -> {
            val f = data.filters.lastOrNull { it.id == spec.filterId }
            if (f == null || f.deleted) {
                missing = true
            } else {
                filter = FilterInfo(f.id, f.name, f.color, f.criteria)
                // filterView liefert sortOrder, id (= „Eigene Reihenfolge“), LOGIK.md 11.
                val tasks = filterView(data, f.criteria, today, now).mapNotNull { ctx.byId[it] }.sortedWith(comparatorFor(effectiveSort))
                addRows(tasks.map { it.id }, showProject = true)
            }
        }

        ListSpec.Search -> {
            // Wie die Website: Erledigte nur mit „Erledigte einbeziehen“, dann hinter den offenen;
            // je Teil die gewählte Sortierung, ohne Wahl sortOrder, id (Vorgaben für AP22).
            addRows(searchTasks(data, query, includeDone, comparatorFor(effectiveSort)), showProject = true)
        }
    }

    return ListUiState(
        spec = spec, today = today, items = items, isEmpty = taskCount == 0, sortMode = effectiveSort,
        project = project, label = label, filter = filter, missing = missing, query = query,
        includeDone = includeDone,
        weekStart = resolveSettings(data.settings).weekStart,
    )
}

/** Hilfsdaten zum Bauen der Zeilen. */
private class RowContext(val data: DataSnapshot, val today: LocalDate, val zone: ZoneId, val now: Instant) {
    val byId: Map<String, Task> = data.tasks.associateBy { it.id }
    private val liveProjects = data.projects.filter { !it.deleted }.associateBy { it.id }
    private val liveLabels = data.labels.filter { !it.deleted }.associateBy { it.id }
    private val childrenByParent: Map<String, List<Task>> =
        data.tasks.filter { !it.deleted && it.parentId != null }.groupBy { it.parentId!! }
    private val blocksByTask = data.timeBlocks.filter { !it.deleted }.groupBy { it.taskId }

    fun visibleChildren(parentId: String, startedOnly: Boolean = false): List<Task> =
        childrenByParent[parentId].orEmpty()
            .filter { isVisible(it, byId) && (!startedOnly || isStartedOn(it, byId, today)) }
            .sortedWith(bySortOrder)

    /** Frühester Block, der heute oder später endet. */
    private fun nextBlock(taskId: String): LocalDateTime? {
        val startOfToday = today.atStartOfDay(zone).toInstant()
        return blocksByTask[taskId].orEmpty()
            .filter { it.endAt.isAfter(startOfToday) }
            .minByOrNull { it.startAt }
            ?.startAt?.atZone(zone)?.toLocalDateTime()
    }

    fun row(
        task: Task,
        showProject: Boolean,
        indented: Boolean = false,
        hasChildren: Boolean = false,
        collapsed: Boolean = false,
        groupKey: String? = null,
        canMoveUp: Boolean = false,
        canMoveDown: Boolean = false,
        keyPrefix: String = "",
    ): TaskRowUi {
        val children = childrenByParent[task.id].orEmpty()
        val project = task.projectId?.let { liveProjects[it] }
        return TaskRowUi(
            key = keyPrefix + task.id,
            id = task.id,
            title = task.title,
            priority = task.priority.coerceIn(1, 4),
            completed = task.completedAt != null,
            deadlineDate = task.deadlineDate,
            deadlineTime = task.deadlineTime?.takeIf { task.deadlineDate != null },
            overdue = task.completedAt == null && task.deadlineDate?.isBefore(today) == true,
            blockStart = nextBlock(task.id),
            projectLabel = if (showProject && task.parentId == null) ProjectLabel(project?.name, project?.color) else null,
            labels = task.labelIds.mapNotNull { liveLabels[it] }.map { LabelChipUi(it.name, it.color) },
            recurring = task.recurrence != null && task.deadlineDate != null,
            subtasksDone = children.count { it.completedAt != null },
            subtasksTotal = children.size,
            isSubtask = task.parentId != null,
            indented = indented,
            hasChildren = hasChildren,
            collapsed = collapsed,
            groupKey = groupKey,
            canMoveUp = canMoveUp,
            canMoveDown = canMoveDown,
            startsOn = if (task.completedAt != null) null else visibleFrom(task, byId, today),
            excerpt = descriptionExcerpt(task.description, ExcerptPlace.LIST),
        )
    }
}

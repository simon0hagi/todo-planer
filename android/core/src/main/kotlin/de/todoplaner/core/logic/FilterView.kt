package de.todoplaner.core.logic

import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.model.DeadlineCriterion
import de.todoplaner.core.model.FilterCriteria
import de.todoplaner.core.model.LabelMode
import de.todoplaner.core.model.ScheduledCriterion
import de.todoplaner.core.model.Task
import java.time.Instant
import java.time.LocalDate

/*
 * Gespeicherte Filter (O6) – docs/LOGIC.md Abschnitt 11.
 *
 * Kandidaten sind alle sichtbaren Aufgaben (auch Unteraufgaben und Aufgaben in archivierten
 * Projekten). Jedes vorhandene Feld von `criteria` schränkt ein (UND); ein fehlendes Feld und eine
 * leere Liste schränken nicht ein. Ergebnis nach `sortOrder`, dann `id`.
 */

/** Der Text in `projectIds`, der für den Eingang steht. */
const val INBOX_CRITERION: String = "inbox"

private fun DeadlineCriterion.matches(task: Task, today: LocalDate): Boolean {
    val d = task.deadlineDate
    return when (this) {
        DeadlineCriterion.NONE -> d == null
        DeadlineCriterion.ANY -> d != null
        DeadlineCriterion.OVERDUE -> d != null && d < today
        DeadlineCriterion.TODAY -> d == today
        DeadlineCriterion.NEXT7 -> d != null && d >= today && d <= today.plusDays(6)
        DeadlineCriterion.NEXT30 -> d != null && d >= today && d <= today.plusDays(29)
    }
}

fun filterView(data: DataSnapshot, criteria: FilterCriteria, today: LocalDate, now: Instant): List<String> {
    val priorities = criteria.priorities?.takeIf { it.isNotEmpty() }?.toSet()
    val projectIds = criteria.projectIds?.takeIf { it.isNotEmpty() }?.toSet()
    val labelIds = criteria.labelIds?.takeIf { it.isNotEmpty() }
    val labelAll = criteria.labelMode == LabelMode.ALL
    val deadline = criteria.deadline
    val scheduled = criteria.scheduled

    val liveProjects = data.projects.filter { !it.deleted }.map { it.id }.toSet()
    fun inInbox(t: Task) = t.projectId == null || t.projectId !in liveProjects

    val scheduledIds: Set<String>? = scheduled?.let {
        // LOGIC.md 21: checked-off blocks (doneAt set) do not count as scheduled.
        data.timeBlocks.filter { !it.deleted && it.doneAt == null && it.endAt > now }.map { it.taskId }.toSet()
    }

    // LOGIC.md 16: Kandidaten sind nur am Tag [today] gestartete sichtbare Aufgaben.
    return TaskIndex(data.tasks).visibleStartedTasks(today)
        .filter { t ->
            (priorities == null || t.priority in priorities) &&
                (
                    projectIds == null ||
                        (t.projectId != null && t.projectId in projectIds) ||
                        (INBOX_CRITERION in projectIds && inInbox(t))
                    ) &&
                (
                    labelIds == null ||
                        if (labelAll) labelIds.all { it in t.labelIds } else labelIds.any { it in t.labelIds }
                    ) &&
                (deadline == null || deadline.matches(t, today)) &&
                (
                    scheduledIds == null ||
                        (t.id in scheduledIds) == (scheduled == ScheduledCriterion.YES)
                    )
        }
        .sortedWith { a, b -> compareNumbers(a.sortOrder, b.sortOrder).takeIf { it != 0 } ?: a.id.compareTo(b.id) }
        .map { it.id }
}

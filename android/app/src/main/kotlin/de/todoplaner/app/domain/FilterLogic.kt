package de.todoplaner.app.domain

import de.todoplaner.core.logic.INBOX_CRITERION
import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.model.DeadlineCriterion
import de.todoplaner.core.model.Filter
import de.todoplaner.core.model.FilterCriteria
import de.todoplaner.core.model.LabelMode
import de.todoplaner.core.model.ScheduledCriterion

/*
 * Gespeicherte Filter (O6, AP15): Entwurf im Editor ↔ `criteria`, Vorbelegung neuer Aufgaben.
 * Gleiche Regeln wie web/src/features/filters/criteria.ts:
 * - Nicht gesetzte Kriterien werden weggelassen, leere Listen nie gespeichert.
 * - `labelMode` steht genau dann in `criteria`, wenn Labels gewählt sind.
 * - ids werden wörtlich übernommen; gelöschte Projekte/Labels bleiben, bis man sie entfernt.
 */

object FilterLimits {
    const val NAME = 60
}

data class FilterDraft(
    val name: String = "",
    val color: String = "violet",
    val priorities: List<Int> = emptyList(),
    /** Projekt-ids und `inbox`. */
    val projectIds: List<String> = emptyList(),
    val labelIds: List<String> = emptyList(),
    val labelMode: LabelMode = LabelMode.ANY,
    /** `null` = egal. */
    val deadline: DeadlineCriterion? = null,
    /** `null` = egal. */
    val scheduled: ScheduledCriterion? = null,
)

fun draftFromFilter(filter: Filter?): FilterDraft {
    val c = filter?.criteria ?: FilterCriteria()
    return FilterDraft(
        name = filter?.name.orEmpty(),
        color = filter?.color ?: "violet",
        priorities = c.priorities.orEmpty(),
        projectIds = c.projectIds.orEmpty(),
        labelIds = c.labelIds.orEmpty(),
        labelMode = if (c.labelMode == LabelMode.ALL) LabelMode.ALL else LabelMode.ANY,
        deadline = c.deadline,
        scheduled = c.scheduled,
    )
}

/** Nur gesetzte Kriterien; Prioritäten aufsteigend, Listen ohne Doppel. */
fun criteriaFromDraft(draft: FilterDraft): FilterCriteria {
    val labels = draft.labelIds.distinct().takeIf { it.isNotEmpty() }
    return FilterCriteria(
        priorities = draft.priorities.distinct().sorted().takeIf { it.isNotEmpty() },
        projectIds = draft.projectIds.distinct().takeIf { it.isNotEmpty() },
        labelIds = labels,
        labelMode = draft.labelMode.takeIf { labels != null },
        deadline = draft.deadline,
        scheduled = draft.scheduled,
    )
}

fun <T> List<T>.toggled(value: T): List<T> = if (value in this) this - value else this + value

/** Vorbelegung für „Aufgabe hinzufügen“ aus einem Filter. */
data class FilterPrefill(val projectId: String? = null, val labelId: String? = null, val priority: Int? = null)

/**
 * Nur eindeutige Angaben: genau ein Projekt bzw. Eingang, genau ein Label, genau eine Priorität.
 * Ein archiviertes, gelöschtes oder unbekanntes Projekt bzw. Label wird nicht vorbelegt.
 */
fun prefillFromCriteria(criteria: FilterCriteria, data: DataSnapshot): FilterPrefill {
    val projectId = criteria.projectIds?.singleOrNull()
        ?.takeIf { id -> id != INBOX_CRITERION && data.projects.any { it.id == id && !it.deleted && !it.archived } }
    val labelId = criteria.labelIds?.singleOrNull()?.takeIf { id -> data.labels.any { it.id == id && !it.deleted } }
    val priority = criteria.priorities?.singleOrNull()?.takeIf { it in 1..4 }
    return FilterPrefill(projectId, labelId, priority)
}

/** Nicht gelöschte Filter nach `sortOrder`, dann `id`. */
fun sortedFilters(data: DataSnapshot): List<Filter> =
    data.filters.filter { !it.deleted }
        .distinctBy { it.id }
        .sortedWith { a, b ->
            (if (a.sortOrder < b.sortOrder) -1 else if (a.sortOrder > b.sortOrder) 1 else 0).takeIf { it != 0 } ?: a.id.compareTo(b.id)
        }

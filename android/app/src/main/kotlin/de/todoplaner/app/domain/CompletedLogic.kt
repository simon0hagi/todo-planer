package de.todoplaner.app.domain

import de.todoplaner.app.ui.list.Excerpt
import de.todoplaner.app.ui.list.ExcerptPlace
import de.todoplaner.app.ui.list.descriptionExcerpt
import de.todoplaner.core.logic.INBOX_CRITERION
import de.todoplaner.core.logic.completedView
import de.todoplaner.core.logic.resolveSettings
import de.todoplaner.core.model.CompletedGroup
import de.todoplaner.core.model.CompletedKind
import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.model.Project
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime

/*
 * Erledigt-Ansicht (O17, UI-LEITFADEN „Vorgaben für AP19“): Aufbereitung von `completedView` für
 * die Oberfläche – Projektwahl, Gruppenüberschriften, Zeilen und seitenweises Anzeigen.
 */

/** Einträge je Seite; kurz vor dem Ende kommt die nächste Seite dazu. */
const val COMPLETED_PAGE_SIZE: Int = 50

/** Eintrag der Projektwahl: [value] `null` = alle Projekte, [INBOX_CRITERION] = Eingang, sonst Projekt-id. */
data class ProjectChoice(val value: String?, val name: String?, val archived: Boolean = false)

/** „Alle Projekte“, „Eingang“, Projekte nach Reihenfolge, archivierte am Ende; gelöschte fehlen. */
fun projectChoices(projects: List<Project>): List<ProjectChoice> {
    val live = projects.filter { !it.deleted }.distinctBy { it.id }
        .sortedWith { a, b -> a.sortOrder.compareTo(b.sortOrder).takeIf { it != 0 } ?: a.id.compareTo(b.id) }
    return listOf(ProjectChoice(null, null), ProjectChoice(INBOX_CRITERION, null)) +
        live.filter { !it.archived }.map { ProjectChoice(it.id, it.name) } +
        live.filter { it.archived }.map { ProjectChoice(it.id, it.name, archived = true) }
}

/** Eine Zeile: erledigte Aufgabe ([CompletedKind.TASK]) oder Verlauf einer wiederkehrenden Aufgabe. */
data class CompletedRowUi(
    val kind: CompletedKind,
    val entryId: String,
    val taskId: String,
    val title: String,
    val priority: Int,
    /** Erledigungszeit in der Zone des Geräts. */
    val at: ZonedDateTime,
    val group: CompletedGroup,
    /** `null` = Eingang. */
    val projectName: String?,
    val projectColor: String?,
    val parentTitle: String?,
    /** Nur Verlauf: die erledigte Fälligkeit. */
    val dueWas: LocalDate?,
    /** Beschreibungsauszug (W13). */
    val excerpt: Excerpt? = null,
) {
    val key: String get() = kind.json + ":" + entryId
    val isHistory: Boolean get() = kind == CompletedKind.COMPLETION
}

sealed interface CompletedItem {
    val key: String

    data class Header(val group: CompletedGroup) : CompletedItem {
        override val key: String get() = "h:" + group.json
    }

    data class Row(val row: CompletedRowUi) : CompletedItem {
        override val key: String get() = row.key
    }
}

data class CompletedUiState(
    val today: LocalDate,
    val choices: List<ProjectChoice>,
    /** Wirksame Wahl; ein gelöschtes Projekt fällt auf „alle“ zurück. */
    val filter: String?,
    val items: List<CompletedItem>,
    val total: Int,
    val shown: Int,
) {
    val hasMore: Boolean get() = shown < total
    val isEmpty: Boolean get() = total == 0
}

fun buildCompletedState(
    data: DataSnapshot,
    today: LocalDate,
    zone: ZoneId,
    requestedFilter: String?,
    pages: Int,
): CompletedUiState {
    val choices = projectChoices(data.projects)
    val filter = requestedFilter?.takeIf { f -> choices.any { it.value == f } }
    val weekStart = resolveSettings(data.settings).weekStart
    val entries = completedView(data, today, zone, weekStart, filter)
    val shownEntries = entries.take(pages.coerceAtLeast(1) * COMPLETED_PAGE_SIZE)

    val tasks = data.tasks.filter { !it.deleted }.associateBy { it.id }
    val projects = data.projects.filter { !it.deleted }.associateBy { it.id }
    val completions = data.completions.filter { !it.deleted }.associateBy { it.id }

    val items = ArrayList<CompletedItem>(shownEntries.size + 4)
    var lastGroup: CompletedGroup? = null
    for (e in shownEntries) {
        val task = tasks[e.taskId] ?: continue
        if (e.group != lastGroup) {
            items += CompletedItem.Header(e.group)
            lastGroup = e.group
        }
        val project = task.projectId?.let(projects::get)
        items += CompletedItem.Row(
            CompletedRowUi(
                kind = e.kind,
                entryId = e.id,
                taskId = task.id,
                title = task.title,
                priority = task.priority,
                at = e.at.atZone(zone),
                group = e.group,
                projectName = project?.name,
                projectColor = project?.color,
                parentTitle = task.parentId?.let(tasks::get)?.title,
                dueWas = if (e.kind == CompletedKind.COMPLETION) completions[e.id]?.deadlineDate else null,
                excerpt = descriptionExcerpt(task.description, ExcerptPlace.LIST),
            ),
        )
    }
    return CompletedUiState(today, choices, filter, items, total = entries.size, shown = shownEntries.size)
}

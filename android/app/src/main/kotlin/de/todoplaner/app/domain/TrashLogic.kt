package de.todoplaner.app.domain

import de.todoplaner.core.logic.deletionGroup
import de.todoplaner.core.logic.restoreCascade
import de.todoplaner.core.logic.trashView
import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.model.Project
import de.todoplaner.core.model.Record
import de.todoplaner.core.model.RecordRef
import de.todoplaner.core.model.Task
import de.todoplaner.core.model.TrashKind
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime

/*
 * Papierkorb (O18, UI-LEITFADEN „Vorgaben für AP20“): Aufbereitung von `trashView` für die
 * Oberfläche. Gegenstück zu web/src/features/trash/logic.ts.
 */

/** Einträge je Seite; kurz vor dem Ende kommt die nächste Seite dazu (wie „Erledigt“). */
const val TRASH_PAGE_SIZE: Int = 50

/** Eine Zeile des Papierkorbs. */
data class TrashRowUi(
    val kind: TrashKind,
    val id: String,
    /** Titel der Aufgabe bzw. Name des Projekts. */
    val title: String,
    val deletedAt: ZonedDateTime,
    /** Nur Aufgaben: Projektname, `null` = Eingang (auch bei gelöschtem Projekt). */
    val projectName: String?,
    val projectColor: String?,
    /** Nur Unteraufgaben: Titel der Elternaufgabe, falls bekannt. */
    val parentTitle: String?,
    /** Aufgabe: Unteraufgaben in der Gruppe; Projekt: Aufgaben in der Gruppe. */
    val count: Int,
) {
    val key: String get() = kind.json + ":" + id
}

data class TrashUiState(
    val today: LocalDate,
    val rows: List<TrashRowUi>,
    val total: Int,
    /** ids aller Einträge (auch nicht angezeigter) für „Papierkorb leeren“. */
    val allIds: List<String>,
) {
    val shown: Int get() = rows.size
    val hasMore: Boolean get() = shown < total
    val isEmpty: Boolean get() = total == 0
}

fun buildTrashState(data: DataSnapshot, now: Instant, today: LocalDate, zone: ZoneId, pages: Int): TrashUiState {
    val entries = trashView(data, now)
    val tasks = HashMap<String, Task>().apply { data.tasks.forEach { putIfAbsent(it.id, it) } }
    val projects = HashMap<String, Project>().apply { data.projects.forEach { putIfAbsent(it.id, it) } }
    val rows = entries.take(pages.coerceAtLeast(1) * TRASH_PAGE_SIZE).mapNotNull { e ->
        val group = deletionGroup(data, e.id)
        val groupTasks = group.filter { it.type == Task.TYPE }.map { it.id }.toSet()
        when (e.kind) {
            TrashKind.PROJECT -> {
                val p = projects[e.id] ?: return@mapNotNull null
                TrashRowUi(e.kind, e.id, p.name, e.deletedAt.atZone(zone), null, p.color, null, groupTasks.size)
            }
            TrashKind.TASK -> {
                val t = tasks[e.id] ?: return@mapNotNull null
                val project = t.projectId?.let(projects::get)?.takeIf { !it.deleted }
                TrashRowUi(
                    kind = e.kind,
                    id = e.id,
                    title = t.title,
                    deletedAt = e.deletedAt.atZone(zone),
                    projectName = project?.name,
                    projectColor = project?.color,
                    parentTitle = t.parentId?.let(tasks::get)?.title,
                    count = data.tasks.count { it.parentId == t.id && it.id in groupTasks },
                )
            }
        }
    }
    return TrashUiState(today, rows, entries.size, entries.map { it.id })
}

/** Änderungen für „Wiederherstellen“ und, falls die Elternaufgabe mitkommt, ihr Titel (für die Meldung). */
data class RestorePlan(val changes: List<Record>, val parentTitle: String?)

fun restorePlan(data: DataSnapshot, id: String): RestorePlan {
    val changes = restoreCascade(data, id)
    val root = data.tasks.firstOrNull { it.id == id && it.deleted }
    val parent = root?.parentId?.let { pid -> changes.firstOrNull { it is Task && it.id == pid } as Task? }
    return RestorePlan(changes, parent?.title)
}

/** Alle Datensätze der Gruppen der genannten Einträge, jeder einmal (für „Endgültig löschen“/„Leeren“). */
fun purgeRefs(data: DataSnapshot, ids: List<String>): List<RecordRef> =
    ids.flatMap { deletionGroup(data, it) }.distinct()

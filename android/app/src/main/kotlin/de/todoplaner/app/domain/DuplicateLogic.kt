package de.todoplaner.app.domain

import de.todoplaner.core.logic.duplicateTask
import de.todoplaner.core.logic.needsRenumber
import de.todoplaner.core.logic.renumber
import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.model.Record
import de.todoplaner.core.model.Task
import java.time.Instant

/** Kopie einer Aufgabe für die Oberfläche (AP27, W9): Änderungen und die id der Kopie. */
data class Duplicate(val copyId: String, val changes: List<Record>)

private fun sameGroup(a: Task, b: Task): Boolean =
    if (a.parentId != null || b.parentId != null) a.parentId == b.parentId
    else a.projectId == b.projectId && a.sectionId == b.sectionId

/**
 * `duplicateTask` aus dem Kern (LOGIK.md 17); ist zwischen Original und Nachbar kein Platz mehr,
 * wird die Gruppe mit der Kopie hinter dem Original neu nummeriert (LOGIK.md 6). Unbekannte oder
 * gelöschte Aufgabe → `null`.
 */
fun duplicateChanges(data: DataSnapshot, id: String, now: Instant, newId: () -> String): Duplicate? {
    var copyId: String? = null
    val changes = duplicateTask(data, id, now) { newId().also { if (copyId == null) copyId = it } }
    val copyKey = copyId ?: return null
    if (changes.isEmpty()) return null
    val original = data.tasks.first { it.id == id && !it.deleted }
    val group = data.tasks.filter { !it.deleted && sameGroup(it, original) }.sortedWith(compareBy({ it.sortOrder }, { it.id }))
    val at = group.indexOfFirst { it.id == id }
    val next = group.getOrNull(at + 1)
    if (!needsRenumber(original.sortOrder, next?.sortOrder)) return Duplicate(copyKey, changes)

    val copy = changes.first { it.id == copyKey } as Task
    val ordered = group.subList(0, at + 1) + copy + group.subList(at + 1, group.size)
    val values = renumber(ordered.size)
    val byId = LinkedHashMap<String, Record>()
    changes.forEach { byId[it.id] = it }
    ordered.forEachIndexed { i, t ->
        val value = values[i]
        if (t.id == copyKey) byId[t.id] = copy.copy(sortOrder = value)
        else if (t.sortOrder != value) byId[t.id] = t.copy(sortOrder = value, updatedAt = now)
    }
    return Duplicate(copyKey, byId.values.toList())
}

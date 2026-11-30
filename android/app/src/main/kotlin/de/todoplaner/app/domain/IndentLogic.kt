package de.todoplaner.app.domain

import de.todoplaner.core.logic.needsRenumber
import de.todoplaner.core.logic.renumber
import de.todoplaner.core.logic.sortOrderBetween
import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.model.Task

/**
 * Zur Unteraufgabe bzw. Hauptaufgabe machen (AP27, W14), Gegenstück zu `web/src/features/tasks/indent.ts`.
 *
 * Nur eine Ebene (DATENMODELL): Eine Aufgabe mit eigenen Unteraufgaben lässt sich nicht einrücken,
 * Elternaufgabe kann nur eine Hauptaufgabe sein. Beim Einrücken übernimmt die Aufgabe `projectId`
 * und `sectionId` der neuen Elternaufgabe und kommt ans Ende ihrer Unteraufgaben; beim Ausrücken
 * bleiben Projekt und Abschnitt, sie steht direkt hinter der bisherigen Elternaufgabe (LOGIC.md 6).
 */
const val INDENT_DP = 32

enum class DragLevel { SAME, CHILD, MAIN }

private val byOrder = compareBy<Task>({ it.sortOrder }, { it.id })

private fun DataSnapshot.live(id: String?): Task? = id?.let { key -> tasks.firstOrNull { it.id == key && !it.deleted } }

private fun DataSnapshot.hasChildren(id: String): Boolean = tasks.any { !it.deleted && it.parentId == id }

/** Ebene beim Ziehen aus der waagerechten Verschiebung [dx] (in dp). */
fun dragLevel(dx: Float, isSubtask: Boolean, canIndent: Boolean): DragLevel = when {
    !isSubtask && canIndent && dx >= INDENT_DP -> DragLevel.CHILD
    isSubtask && dx <= -INDENT_DP -> DragLevel.MAIN
    else -> DragLevel.SAME
}

/** Nur Hauptaufgaben ohne eigene (nicht gelöschte) Unteraufgaben lassen sich einrücken. */
fun canIndent(data: DataSnapshot, id: String): Boolean {
    val task = data.live(id) ?: return false
    return task.parentId == null && !data.hasChildren(id)
}

/** „Unteraufgabe von …“: offene Hauptaufgaben desselben Ordners, ohne die Aufgabe selbst. */
fun parentCandidates(data: DataSnapshot, id: String): List<Task> {
    val task = data.live(id) ?: return emptyList()
    if (!canIndent(data, id)) return emptyList()
    return data.tasks
        .filter { !it.deleted && it.id != id && it.parentId == null && it.completedAt == null && it.projectId == task.projectId }
        .sortedWith(byOrder)
}

/** Elternaufgabe beim Einrücken unter [aboveId] (Zeile direkt über der Einfügestelle). */
fun parentFor(data: DataSnapshot, aboveId: String): Task? {
    val above = data.live(aboveId) ?: return null
    return if (above.parentId == null) above else data.live(above.parentId)
}

/** [id] wird letzte Unteraufgabe von [parentId]; leer, wenn nicht erlaubt. */
fun makeSubtaskChanges(data: DataSnapshot, id: String, parentId: String): List<Task> {
    val task = data.live(id) ?: return emptyList()
    val parent = data.live(parentId) ?: return emptyList()
    if (parent.id == id || parent.parentId != null || !canIndent(data, id)) return emptyList()
    val last = data.tasks.filter { !it.deleted && it.parentId == parent.id }.sortedWith(byOrder).lastOrNull()
    return listOf(
        task.copy(
            parentId = parent.id,
            projectId = parent.projectId,
            sectionId = parent.sectionId,
            sortOrder = sortOrderBetween(last?.sortOrder, null),
        ),
    )
}

/** Unteraufgabe [id] wird Hauptaufgabe direkt hinter ihrer bisherigen Elternaufgabe. */
fun makeMainTaskChanges(data: DataSnapshot, id: String): List<Task> {
    val task = data.live(id) ?: return emptyList()
    if (task.parentId == null) return emptyList()
    val parent = data.live(task.parentId)
    val group = data.tasks
        .filter { !it.deleted && it.id != id && it.parentId == null && it.projectId == task.projectId && it.sectionId == task.sectionId }
        .sortedWith(byOrder)
    val at = if (parent != null) group.indexOfFirst { it.id == parent.id } else group.lastIndex
    val before = group.getOrNull(at)
    val after = group.getOrNull(at + 1)
    val moved = task.copy(parentId = null)
    if (!needsRenumber(before?.sortOrder, after?.sortOrder)) {
        return listOf(moved.copy(sortOrder = sortOrderBetween(before?.sortOrder, after?.sortOrder)))
    }
    val ordered = group.subList(0, at + 1) + moved + group.subList(at + 1, group.size)
    val values = renumber(ordered.size)
    return ordered.mapIndexedNotNull { i, t ->
        if (t.id == id || t.sortOrder != values[i]) t.copy(sortOrder = values[i]) else null
    }
}

package de.todoplaner.app.ui.board

import de.todoplaner.app.domain.Ordered
import de.todoplaner.app.domain.reorder
import de.todoplaner.core.logic.needsRenumber
import de.todoplaner.core.logic.projectView
import de.todoplaner.core.logic.renumber
import de.todoplaner.core.logic.sortOrderBetween
import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.model.Section
import de.todoplaner.core.model.Task

/*
 * Kanban-Board einer Projektansicht (O5, AP14) – reine Logik ohne Oberfläche, gleichlautend mit
 * web/src/features/board/logic.ts.
 *
 * Spalten = „Ohne Abschnitt“ und die Abschnitte nach `sortOrder` (aus `projectView`), Karten =
 * offene Aufgaben ohne Elternaufgabe nach `sortOrder`, `id`. Verschieben ändert `sectionId` und
 * `sortOrder` (LOGIK.md 6); Unteraufgaben übernehmen den neuen Abschnitt (DATENMODELL.md).
 */

/** Eine Spalte; [sectionId] `null` = „Ohne Abschnitt“ ([section] dann ebenfalls `null`). */
data class BoardColumn(val sectionId: String?, val section: Section?, val tasks: List<Task>)

/**
 * Alle Spalten in Anzeige-Reihenfolge. „Ohne Abschnitt“ erscheint, wenn dort Aufgaben liegen,
 * wenn das Projekt keine Abschnitte hat oder wenn [showEmptyUnsectioned] gesetzt ist (Ablage
 * beim Ziehen, Auswahl bei „Verschieben nach …“).
 */
fun buildBoard(data: DataSnapshot, projectId: String, showEmptyUnsectioned: Boolean = false): List<BoardColumn> {
    val view = projectView(data, projectId)
    val tasks = data.tasks.associateBy { it.id }
    val sections = data.sections.filter { !it.deleted }.associateBy { it.id }
    val columns = view.sections.mapNotNull { group ->
        val list = group.tasks.mapNotNull { tasks[it.taskId] }
        val sectionId = group.sectionId
        if (sectionId == null) BoardColumn(null, null, list)
        else sections[sectionId]?.let { BoardColumn(it.id, it, list) }
    }
    val first = columns.firstOrNull()
    return if (first != null && first.sectionId == null && first.tasks.isEmpty() && columns.size > 1 && !showEmptyUnsectioned) {
        columns.drop(1)
    } else {
        columns
    }
}

/** Ziel beim Verschieben: Spalte und Platz in der Zielspalte **ohne** die verschobene Karte; [index] `null` = ans Ende. */
data class CardTarget(val sectionId: String?, val index: Int?)

private fun List<BoardColumn>.columnOf(taskId: String): BoardColumn? = firstOrNull { c -> c.tasks.any { it.id == taskId } }

/**
 * Geänderte Datensätze, wenn die Karte [taskId] an [target] rückt. [columns] sind die Spalten mit
 * „Ohne Abschnitt“. Unbekannte Karte oder Spalte bzw. keine Änderung → leere Liste.
 */
fun moveCardChanges(data: DataSnapshot, columns: List<BoardColumn>, taskId: String, target: CardTarget): List<Task> {
    val from = columns.columnOf(taskId) ?: return emptyList()
    val moved = from.tasks.first { it.id == taskId }
    val to = columns.firstOrNull { it.sectionId == target.sectionId } ?: return emptyList()

    if (to === from) {
        val index = target.index ?: (from.tasks.size - 1)
        val byId = from.tasks.associateBy { it.id }
        return reorder(from.tasks.map { Ordered(it.id, it.sortOrder) }, taskId, index)
            .map { (id, order) -> byId.getValue(id).copy(sortOrder = order) }
    }

    val rest = to.tasks
    val index = (target.index ?: rest.size).coerceIn(0, rest.size)
    val before = rest.getOrNull(index - 1)?.sortOrder
    val after = rest.getOrNull(index)?.sortOrder
    val changes = ArrayList<Task>()
    if (needsRenumber(before, after)) {
        val ordered = rest.toMutableList().apply { add(index, moved) }
        val values = renumber(ordered.size)
        ordered.forEachIndexed { i, t ->
            val order = values[i]
            if (t.id == taskId) changes += t.copy(sectionId = target.sectionId, sortOrder = order)
            else if (t.sortOrder != order) changes += t.copy(sortOrder = order)
        }
    } else {
        changes += moved.copy(sectionId = target.sectionId, sortOrder = sortOrderBetween(before, after))
    }

    // Unteraufgaben ziehen mit (auch erledigte), soweit sie nicht schon passen.
    data.tasks.filter { !it.deleted && it.parentId == taskId }
        .filter { it.sectionId != target.sectionId || it.projectId != moved.projectId }
        .forEach { changes += it.copy(projectId = moved.projectId, sectionId = target.sectionId) }
    return changes
}

/** Ziel für „Nach oben/unten“ innerhalb der eigenen Spalte; am Rand → `null`. */
fun stepTarget(columns: List<BoardColumn>, taskId: String, delta: Int): CardTarget? {
    val column = columns.columnOf(taskId) ?: return null
    val j = column.tasks.indexOfFirst { it.id == taskId } + delta
    if (j !in column.tasks.indices) return null
    return CardTarget(column.sectionId, j)
}

/** Ändert das Ziel nichts an der Lage der Karte? */
fun isNoOp(columns: List<BoardColumn>, taskId: String, target: CardTarget): Boolean {
    val from = columns.columnOf(taskId) ?: return false
    if (from.sectionId != target.sectionId) return false
    val i = from.tasks.indexOfFirst { it.id == taskId }
    return (target.index ?: (from.tasks.size - 1)).coerceIn(0, from.tasks.size - 1) == i
}

/** Neuer Platz (1-basiert) und Anzahl in der Zielspalte, für Ansage und Rückgängig-Leiste. */
data class MovePlace(val sameColumn: Boolean, val position: Int, val count: Int)

fun movePlace(columns: List<BoardColumn>, taskId: String, target: CardTarget): MovePlace {
    val to = columns.firstOrNull { it.sectionId == target.sectionId }
    val inside = to?.tasks?.any { it.id == taskId } == true
    val count = (to?.tasks?.size ?: 0) + if (inside) 0 else 1
    val position = target.index?.coerceIn(0, count - 1)?.plus(1) ?: count
    return MovePlace(inside, position, count)
}

/** Lage einer Spalte und ihrer Karten (beliebiges, aber gemeinsames Koordinatensystem). */
data class Box(val left: Float, val top: Float, val right: Float, val bottom: Float)

data class ColumnGeometry(val sectionId: String?, val bounds: Box, val cards: List<Pair<String, Box>>)

/**
 * Ziel unter dem Finger: die Spalte, die waagerecht am nächsten liegt, und darin der Platz nach
 * den Kartenmitten oberhalb des Fingers (ohne die gezogene Karte).
 */
fun targetAt(columns: List<ColumnGeometry>, x: Float, y: Float, draggedId: String): CardTarget? {
    val best = columns.minByOrNull { c ->
        when {
            x < c.bounds.left -> c.bounds.left - x
            x > c.bounds.right -> x - c.bounds.right
            else -> 0f
        }
    } ?: return null
    val index = best.cards.count { (id, box) -> id != draggedId && (box.top + box.bottom) / 2f < y }
    return CardTarget(best.sectionId, index)
}

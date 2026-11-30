package de.todoplaner.app.domain

import de.todoplaner.core.logic.isStarted
import de.todoplaner.core.logic.needsRenumber
import de.todoplaner.core.logic.renumber
import de.todoplaner.core.logic.sortOrderBetween
import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.model.Task
import java.time.LocalDate
import java.util.Locale

/*
 * Ergänzende Logik der Oberfläche, die es in :core (LOGIC.md) nicht gibt:
 * Label-Ansicht, Suche, Sortier-Optionen, Umsortieren einer Geschwisterliste.
 * Gemeldet im Abschlussbericht von AP7.
 */

/** offen = nicht gelöscht und nicht erledigt. */
fun Task.isOpen(): Boolean = !deleted && completedAt == null

/** Sichtbar nach LOGIC.md: offen und, falls Unteraufgabe, Elternaufgabe vorhanden und offen. */
fun isVisible(task: Task, byId: Map<String, Task>): Boolean {
    if (!task.isOpen()) return false
    val parentId = task.parentId ?: return true
    return byId[parentId]?.isOpen() == true
}

/** Am Tag [day] gestartet („Sichtbar ab“, LOGIC.md 16); die Elternaufgabe kommt aus [byId]. */
fun isStartedOn(task: Task, byId: Map<String, Task>, day: LocalDate): Boolean =
    isStarted(task, task.parentId?.let(byId::get), day)

/**
 * Tag, ab dem eine am Tag [today] noch nicht gestartete Aufgabe sichtbar wird: der spätere von
 * eigenem Start und Start der Elternaufgabe. `null`, wenn sie schon gestartet ist.
 */
fun visibleFrom(task: Task, byId: Map<String, Task>, today: LocalDate): LocalDate? {
    val parent = task.parentId?.let(byId::get)
    return listOfNotNull(task.startDate, parent?.startDate).filter { it > today }.maxOrNull()
}

private fun compareIds(a: String, b: String): Int = a.compareTo(b)

/** Nach Deadline (Datum, Uhrzeit; ohne zuletzt), dann Priorität, sortOrder, id. */
val byDeadline: Comparator<Task> = Comparator { a, b ->
    val ad = a.deadlineDate
    val bd = b.deadlineDate
    when {
        ad == null && bd != null -> return@Comparator 1
        ad != null && bd == null -> return@Comparator -1
        ad != null && bd != null && ad != bd -> return@Comparator ad.compareTo(bd)
    }
    val at = a.deadlineTime
    val bt = b.deadlineTime
    when {
        at == null && bt != null -> return@Comparator 1
        at != null && bt == null -> return@Comparator -1
        at != null && bt != null && at != bt -> return@Comparator at.compareTo(bt)
    }
    a.priority.compareTo(b.priority).takeIf { it != 0 }
        ?: compareSortOrder(a.sortOrder, b.sortOrder).takeIf { it != 0 }
        ?: compareIds(a.id, b.id)
}

/** Nach Priorität (1 zuerst), dann Deadline, sortOrder, id. */
val byPriority: Comparator<Task> = Comparator { a, b ->
    a.priority.compareTo(b.priority).takeIf { it != 0 } ?: byDeadline.compare(a, b)
}

/** Nach sortOrder, id (manuelle Reihenfolge). */
val bySortOrder: Comparator<Task> = Comparator { a, b ->
    compareSortOrder(a.sortOrder, b.sortOrder).takeIf { it != 0 } ?: compareIds(a.id, b.id)
}

/** Wie `a - b` in JavaScript: -0.0 und 0.0 sind gleich (anders als `Double.compareTo`). */
private fun compareSortOrder(a: Double, b: Double): Int = if (a < b) -1 else if (a > b) 1 else 0

enum class SortMode { MANUAL, PRIORITY, DEADLINE }

fun comparatorFor(mode: SortMode): Comparator<Task> = when (mode) {
    SortMode.MANUAL -> bySortOrder
    SortMode.PRIORITY -> byPriority
    SortMode.DEADLINE -> byDeadline
}

/**
 * Label-Ansicht: sichtbare Aufgaben mit [labelId] aus allen Projekten, nach Deadline sortiert.
 * Gelöschtes oder unbekanntes Label → leer. Wie Filter ohne am Tag [today] noch nicht gestartete
 * Aufgaben (UI-LEITFADEN „Vorgaben für AP25“).
 */
fun labelView(data: DataSnapshot, labelId: String, today: LocalDate): List<String> {
    val label = data.labels.lastOrNull { it.id == labelId }
    if (label == null || label.deleted) return emptyList()
    val byId = data.tasks.associateBy { it.id }
    return byId.values
        .filter { isVisible(it, byId) && isStartedOn(it, byId, today) && labelId in it.labelIds }
        .sortedWith(byDeadline)
        .map { it.id }
}

/**
 * Suche in Titel und Beschreibung (ohne Groß-/Kleinschreibung), wie auf der Website
 * (UI-LEITFADEN, Vorgaben für AP22). Leere Suche → leer.
 *
 * - Ohne [includeDone] nur sichtbare Aufgaben (offen, Elternaufgabe vorhanden und offen).
 * - Mit [includeDone] zusätzlich die übrigen nicht gelöschten Treffer, deren Elternaufgabe (falls
 *   vorhanden) noch da und nicht gelöscht ist. Sie stehen hinter den sichtbaren, so bleibt die
 *   Liste ohne Erledigte der Anfang der Liste mit Erledigten.
 *
 * Beide Teile sind nach [order] sortiert, ohne Wahl nach sortOrder, id (Festlegungen nach AP7).
 */
fun searchTasks(
    data: DataSnapshot,
    query: String,
    includeDone: Boolean = false,
    order: Comparator<Task> = bySortOrder,
): List<String> {
    val needle = query.trim().lowercase(Locale.ROOT)
    if (needle.isEmpty()) return emptyList()
    val byId = data.tasks.associateBy { it.id }
    val (open, rest) = byId.values
        .filter { task ->
            !task.deleted &&
                (task.parentId == null || byId[task.parentId]?.deleted == false) &&
                (task.title.lowercase(Locale.ROOT).contains(needle) ||
                    task.description.lowercase(Locale.ROOT).contains(needle))
        }
        .partition { isVisible(it, byId) }
    val hits = if (includeDone) open.sortedWith(order) + rest.sortedWith(order) else open.sortedWith(order)
    return hits.map { it.id }
}

/** Ein Element mit Reihenfolge, z. B. Aufgabe, Projekt oder Abschnitt. */
data class Ordered(val id: String, val sortOrder: Double)

/**
 * Verschiebt [movedId] innerhalb der (bereits sortierten) Liste [siblings] an die Stelle
 * [toIndex] (Index im Ergebnis). Liefert die
 * neuen `sortOrder`-Werte der geänderten Elemente: normalerweise nur das verschobene, bei zu
 * kleinem Abstand die ganze Liste neu durchnummeriert (LOGIC.md, Abschnitt 6).
 */
fun reorder(siblings: List<Ordered>, movedId: String, toIndex: Int): Map<String, Double> {
    val moved = siblings.firstOrNull { it.id == movedId } ?: return emptyMap()
    val others = siblings.filter { it.id != movedId }
    val index = toIndex.coerceIn(0, others.size)
    val currentIndex = siblings.indexOf(moved)
    if (currentIndex == index) return emptyMap()
    val before = others.getOrNull(index - 1)?.sortOrder
    val after = others.getOrNull(index)?.sortOrder
    if (needsRenumber(before, after)) {
        val newOrder = others.toMutableList().apply { add(index, moved) }
        val values = renumber(newOrder.size)
        return newOrder.mapIndexed { i, item -> item.id to values[i] }
            .filter { (id, value) -> siblings.first { it.id == id }.sortOrder != value }
            .toMap()
    }
    return mapOf(movedId to sortOrderBetween(before, after))
}

/** `sortOrder` für ein neues Element am Ende der Liste. */
fun sortOrderAtEnd(existing: List<Double>): Double = sortOrderBetween(existing.maxOrNull(), null)

/** Geschwister einer Aufgabe für die manuelle Reihenfolge (offene, sichtbare Aufgaben). */
fun siblingsOf(data: DataSnapshot, task: Task): List<Task> {
    val byId = data.tasks.associateBy { it.id }
    val liveProjects = data.projects.filter { !it.deleted }.map { it.id }.toSet()
    val liveSections = data.sections.filter { !it.deleted }.associateBy { it.id }
    fun projectKey(t: Task) = t.projectId?.takeIf { it in liveProjects }
    fun sectionKey(t: Task): String? {
        val project = projectKey(t) ?: return null
        val section = t.sectionId?.let { liveSections[it] } ?: return null
        return section.id.takeIf { section.projectId == project }
    }
    return byId.values
        .filter { isVisible(it, byId) }
        .filter { other ->
            if (task.parentId != null) {
                other.parentId == task.parentId
            } else {
                other.parentId == null && projectKey(other) == projectKey(task) && sectionKey(other) == sectionKey(task)
            }
        }
        .sortedWith(bySortOrder)
}

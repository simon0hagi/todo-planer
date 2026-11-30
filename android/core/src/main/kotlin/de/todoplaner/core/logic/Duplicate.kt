package de.todoplaner.core.logic

import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.model.Record
import de.todoplaner.core.model.Reminder
import de.todoplaner.core.model.Task
import java.time.Instant

/*
 * Kopie einer Aufgabe nach docs/LOGIC.md, Abschnitt 17 (W9, AP27).
 */

private val taskOrder = compareBy<Task> { it.sortOrder }.thenBy { it.id }

/** Gleiche Gruppe wie in [projectView]: gleiche `parentId`, ohne Elternaufgabe gleiches Projekt und gleicher Abschnitt. */
private fun sameGroup(a: Task, b: Task): Boolean =
    if (a.parentId != null || b.parentId != null) {
        a.parentId == b.parentId
    } else {
        a.projectId == b.projectId && a.sectionId == b.sectionId
    }

/**
 * Legt eine Kopie der Aufgabe [id] samt offener Kopien ihrer nicht gelöschten Unteraufgaben und
 * Erinnerungen an. Zeitblöcke und Verlaufseinträge werden nicht kopiert. Unbekannte oder gelöschte
 * [id] → leere Liste. Ergebnis nach `type`, dann `id` sortiert; neue Datensätze haben
 * `createdAt = updatedAt = now`.
 *
 * Die `sortOrder` der Kopie liegt zwischen Original und nächstem Nachbarn derselben Gruppe; meldet
 * [needsRenumber] für dieses Paar, nummeriert der Aufrufer die Gruppe neu (LOGIC.md 6).
 *
 * ids aus [newId] nacheinander: Aufgabe, Unteraufgaben nach `sortOrder`, `id`, dann Erinnerungen
 * (erst die der Aufgabe, dann je Unteraufgabe, jeweils nach `id`).
 */
fun duplicateTask(data: DataSnapshot, id: String, now: Instant, newId: () -> String): List<Record> {
    val original = data.tasks.firstOrNull { it.id == id && !it.deleted } ?: return emptyList()

    val next = data.tasks
        .filter { !it.deleted && it.id != original.id && sameGroup(it, original) && it.sortOrder > original.sortOrder }
        .minWithOrNull(taskOrder)
    val copy = original.copy(
        id = newId(),
        createdAt = now,
        updatedAt = now,
        deleted = false,
        deletedWith = null,
        completedAt = null,
        sortOrder = sortOrderBetween(original.sortOrder, next?.sortOrder),
    )

    val children = if (original.parentId == null) {
        data.tasks.filter { !it.deleted && it.parentId == original.id && it.id != original.id }.sortedWith(taskOrder)
    } else {
        emptyList()
    }
    val childCopies = children.map { child ->
        child to child.copy(
            id = newId(),
            createdAt = now,
            updatedAt = now,
            deleted = false,
            deletedWith = null,
            parentId = copy.id,
            projectId = copy.projectId,
            sectionId = copy.sectionId,
            completedAt = null,
        )
    }

    val reminders = mutableListOf<Reminder>()
    fun copyReminders(from: String, to: String) {
        data.reminders.filter { !it.deleted && it.taskId == from }.sortedBy { it.id }.forEach { r ->
            reminders += r.copy(id = newId(), createdAt = now, updatedAt = now, deleted = false, deletedWith = null, taskId = to)
        }
    }
    copyReminders(original.id, copy.id)
    childCopies.forEach { (child, childCopy) -> copyReminders(child.id, childCopy.id) }

    val all: List<Record> = listOf(copy) + childCopies.map { it.second } + reminders
    return all.sortedWith(compareBy<Record> { it.type }.thenBy { it.id })
}

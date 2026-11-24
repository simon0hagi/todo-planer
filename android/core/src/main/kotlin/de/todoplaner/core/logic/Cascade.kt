package de.todoplaner.core.logic

import de.todoplaner.core.model.Completion
import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.model.Filter
import de.todoplaner.core.model.Label
import de.todoplaner.core.model.Project
import de.todoplaner.core.model.Record
import de.todoplaner.core.model.Reminder
import de.todoplaner.core.model.Section
import de.todoplaner.core.model.Settings
import de.todoplaner.core.model.Task
import de.todoplaner.core.model.Template
import de.todoplaner.core.model.TimeBlock

/*
 * Löschen mit Folgen nach docs/LOGIK.md, Abschnitt 5, und der Tabelle in DATENMODELL.md.
 */

/**
 * Alle Datensätze, die sich durch das Löschen von [id] ändern, in ihrer neuen Fassung. Der
 * Datensatz selbst steht an erster Stelle (mit `deleted = true`), danach die Folgen nach `type`,
 * dann `id` sortiert. Schon gelöschte Datensätze werden nicht geliefert; unbekannte oder schon
 * gelöschte [id] → leere Liste. `updatedAt` bleibt unverändert (setzt die Datenhaltung).
 * Jeder gelöschte Datensatz im Ergebnis trägt `deletedWith` = [id] (seit AP20).
 *
 * - Projekt: seine Abschnitte, seine Aufgaben (mit deren Folgen)
 * - Abschnitt: seine Aufgaben bekommen `sectionId = null`
 * - Aufgabe: ihre Unteraufgaben (mit deren Folgen), Erinnerungen, Zeitblöcke
 *   (`completion`-Datensätze bleiben als Verlauf unberührt)
 * - Label: die id wird aus `labelIds` der Aufgaben entfernt
 * - alle anderen Arten: nur der Datensatz selbst
 *
 * Gesucht wird in dieser Reihenfolge: Projekte, Abschnitte, Aufgaben, Labels, Erinnerungen,
 * Zeitblöcke, Verlauf, Filter, Vorlagen, Einstellungen (ids sind eigentlich überall eindeutig).
 */
fun deleteCascade(data: DataSnapshot, id: String): List<Record> {
    val target: Record = findRecord(data, id) ?: return emptyList()
    if (target.deleted) return emptyList()

    val changed = LinkedHashMap<Pair<String, String>, Record>()
    // Jeder auf `deleted = true` gesetzte Datensatz merkt sich, wessen Löschen ihn mitnahm (LOGIK.md 5, 14).
    fun put(record: Record) {
        changed[record.type to record.id] = if (record.deleted) withDeletion(record, true, id) else record
    }

    fun deleteTask(task: Task) {
        if ((Task.TYPE to task.id) in changed) return // schützt vor Zyklen in parentId
        put(task.copy(deleted = true))
        data.tasks.filter { !it.deleted && it.parentId == task.id }.forEach(::deleteTask)
        data.reminders.filter { !it.deleted && it.taskId == task.id }.forEach { put(it.copy(deleted = true)) }
        data.timeBlocks.filter { !it.deleted && it.taskId == task.id }.forEach { put(it.copy(deleted = true)) }
    }

    when (target) {
        is Project -> {
            put(target.copy(deleted = true))
            data.sections.filter { !it.deleted && it.projectId == id }.forEach { put(it.copy(deleted = true)) }
            data.tasks.filter { !it.deleted && it.projectId == id }.forEach(::deleteTask)
        }

        is Section -> {
            put(target.copy(deleted = true))
            data.tasks.filter { !it.deleted && it.sectionId == id }.forEach { put(it.copy(sectionId = null)) }
        }

        is Task -> deleteTask(target)

        is Label -> {
            put(target.copy(deleted = true))
            data.tasks.filter { !it.deleted && id in it.labelIds }
                .forEach { task -> put(task.copy(labelIds = task.labelIds.filter { it != id })) }
        }

        else -> put(markDeleted(target))
    }

    val self = changed.remove(target.type to target.id)!!
    val rest = changed.values.sortedWith(compareBy<Record> { it.type }.thenBy { it.id })
    return listOf(self) + rest
}

private fun findRecord(data: DataSnapshot, id: String): Record? =
    data.projects.firstOrNull { it.id == id }
        ?: data.sections.firstOrNull { it.id == id }
        ?: data.tasks.firstOrNull { it.id == id }
        ?: data.labels.firstOrNull { it.id == id }
        ?: data.reminders.firstOrNull { it.id == id }
        ?: data.timeBlocks.firstOrNull { it.id == id }
        ?: data.completions.firstOrNull { it.id == id }
        ?: data.filters.firstOrNull { it.id == id }
        ?: data.templates.firstOrNull { it.id == id }
        ?: data.settings?.takeIf { it.id == id }

/** Kopie mit `deleted = true`; `deletedWith` bleibt. */
internal fun markDeleted(record: Record): Record = withDeletion(record, true, record.deletedWith)

/** Kopie mit [deleted] und [deletedWith] (LOGIK.md 5 und 14). */
fun withDeletion(record: Record, deleted: Boolean, deletedWith: String?): Record = when (record) {
    is Project -> record.copy(deleted = deleted, deletedWith = deletedWith)
    is Section -> record.copy(deleted = deleted, deletedWith = deletedWith)
    is Task -> record.copy(deleted = deleted, deletedWith = deletedWith)
    is Label -> record.copy(deleted = deleted, deletedWith = deletedWith)
    is Reminder -> record.copy(deleted = deleted, deletedWith = deletedWith)
    is TimeBlock -> record.copy(deleted = deleted, deletedWith = deletedWith)
    is Completion -> record.copy(deleted = deleted, deletedWith = deletedWith)
    is Filter -> record.copy(deleted = deleted, deletedWith = deletedWith)
    is Template -> record.copy(deleted = deleted, deletedWith = deletedWith)
    is Settings -> record.copy(deleted = deleted, deletedWith = deletedWith)
}

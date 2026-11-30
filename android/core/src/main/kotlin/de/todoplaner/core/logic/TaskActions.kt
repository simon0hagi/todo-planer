package de.todoplaner.core.logic

import de.todoplaner.core.model.Completion
import de.todoplaner.core.model.Record
import de.todoplaner.core.model.Task
import java.time.Instant
import java.time.ZoneId
import java.time.temporal.ChronoUnit

/*
 * Erledigen und Wiederöffnen nach docs/LOGIC.md, Abschnitt 2.
 *
 * Wie alle Funktionen der Logik setzen diese `updatedAt` NICHT – das macht die Datenhaltung beim
 * Speichern (Repository.write). Geänderte Datensätze behalten also ihr bisheriges `updatedAt`;
 * der neue `completion`-Datensatz bekommt `createdAt = updatedAt = jetzt`.
 */

/**
 * Erledigt [task] und liefert alle geänderten bzw. neuen Datensätze in der Reihenfolge
 * Aufgabe, Unteraufgaben (in der Reihenfolge von [subtasks]), `completion`.
 *
 * - Ohne Wiederholung: `completedAt = now` bei der Aufgabe und allen offenen Unteraufgaben.
 * - Mit Wiederholung (und vorhandener Deadline): neue Deadline nach [nextOccurrence] mit dem
 *   lokalen Datum von [now] in [zone]; `completedAt` bleibt `null`, `deadlineTime` bleibt;
 *   erledigte Unteraufgaben werden wieder geöffnet; dazu ein neuer [Completion]-Datensatz mit
 *   der bisherigen Deadline und der id aus [newId]. Ein gesetztes `startDate` rückt um denselben
 *   Abstand wie die Deadline (LOGIC.md 16); ohne Wiederholung bleibt es.
 * - Ist [task] eine Unteraufgabe (`parentId` gesetzt), betrifft es nur sie selbst.
 *
 * Festlegungen aus LOGIC.md Abschnitt 9:
 * - Ist [task] nicht offen (gelöscht oder schon erledigt), ändert sich nichts → leere Liste.
 * - Eine Wiederholung ohne `deadlineDate` (schemawidrig) wird wie „ohne Wiederholung“ behandelt.
 * - Aus [subtasks] zählen nur nicht gelöschte Aufgaben mit `parentId == task.id`; unverändert
 *   bleibende Unteraufgaben werden nicht geliefert.
 */
fun completeTask(
    task: Task,
    subtasks: List<Task>,
    now: Instant,
    zone: ZoneId,
    newId: () -> String,
): List<Record> {
    if (task.deleted || task.completedAt != null) return emptyList()

    val children = if (task.parentId == null) {
        subtasks.filter { !it.deleted && it.parentId == task.id && it.id != task.id }
    } else {
        emptyList()
    }

    val recurrence = task.recurrence
    val deadline = task.deadlineDate
    if (recurrence == null || deadline == null) {
        val changedChildren = children.filter { it.completedAt == null }.map { it.copy(completedAt = now) }
        return listOf(task.copy(completedAt = now)) + changedChildren
    }

    val next = nextOccurrence(recurrence, deadline, localDate(now, zone))
    val reopenedChildren = children.filter { it.completedAt != null }.map { it.copy(completedAt = null) }
    val completion = Completion(
        id = newId(),
        createdAt = now,
        updatedAt = now,
        deleted = false,
        taskId = task.id,
        completedAt = now,
        deadlineDate = deadline,
    )
    // LOGIC.md 16: Ein gesetzter Start rückt um denselben Abstand in Tagen wie die Deadline.
    val start = task.startDate?.plusDays(ChronoUnit.DAYS.between(deadline, next))
    return listOf(task.copy(deadlineDate = next, startDate = start, completedAt = null)) + reopenedChildren + completion
}

/**
 * Öffnet [task] wieder (`completedAt = null`), nur die Aufgabe selbst. War sie nicht erledigt,
 * ändert sich nichts → leere Liste.
 */
fun reopenTask(task: Task): List<Record> =
    if (task.completedAt == null) emptyList() else listOf(task.copy(completedAt = null))

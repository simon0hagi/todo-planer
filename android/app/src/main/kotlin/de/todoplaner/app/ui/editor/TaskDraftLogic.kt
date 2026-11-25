package de.todoplaner.app.ui.editor

import de.todoplaner.app.domain.isMonthBased
import de.todoplaner.app.domain.siblingsOf
import de.todoplaner.app.domain.sortOrderAtEnd
import de.todoplaner.app.ui.nav.EditorRoute
import de.todoplaner.core.logic.deleteCascade
import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.model.Freq
import de.todoplaner.core.model.Record
import de.todoplaner.core.model.Recurrence
import de.todoplaner.core.model.Reminder
import de.todoplaner.core.model.Task
import java.time.Instant
import java.time.LocalDate

/*
 * Gemeinsamer Weg von Editor und Schnelleingabe (AP26): Vorbelegung aus der Ansicht und die zu
 * schreibenden Datensätze. Rein (bis auf die übergebenen ids), daher direkt testbar.
 */

/**
 * Entwurf einer neuen Aufgabe mit der Vorbelegung aus [route] (Projekt, Abschnitt, Label, Deadline,
 * Priorität, Titel, Beschreibung). Unbekannte oder gelöschte Werte entfallen; eine Unteraufgabe
 * ([parentId]) übernimmt Projekt und Abschnitt der Elternaufgabe.
 */
internal fun presetDraft(route: EditorRoute, data: DataSnapshot, parentId: String? = null): EditorDraft {
    val parent = parentId?.let { pid -> data.tasks.firstOrNull { it.id == pid } }
    val projectId = (parent?.projectId ?: route.projectId)
        ?.takeIf { pid -> data.projects.any { it.id == pid && !it.deleted } }
    val sectionId = (parent?.sectionId ?: route.sectionId)
        ?.takeIf { sid -> projectId != null && data.sections.any { it.id == sid && !it.deleted && it.projectId == projectId } }
    val labelIds = listOfNotNull(route.labelId?.takeIf { lid -> data.labels.any { it.id == lid && !it.deleted } })
    val deadline = route.deadline?.let { runCatching { LocalDate.parse(it) }.getOrNull() }
    val priority = route.priority?.takeIf { it in 1..4 } ?: 4
    return EditorDraft(
        title = route.title.orEmpty(),
        description = route.description.orEmpty(),
        projectId = projectId, sectionId = sectionId, labelIds = labelIds, deadlineDate = deadline, priority = priority,
    )
}

/** Unteraufgabe: kein eigenes Feld „Sichtbar ab“, ein vorhandener Wert bleibt (AP25). */
internal fun finalStartDate(parentId: String?, draft: EditorDraft, stored: Task?): LocalDate? =
    if (parentId == null) draft.startDate else stored?.startDate

/**
 * Alle zu schreibenden Datensätze für die Aufgabe [taskId] in einem Schritt: Aufgabe,
 * Unteraufgaben, Erinnerungen. Mit [stored] = `null` (neue Aufgabe) kommt sie ans Ende ihrer Gruppe.
 */
internal fun buildTaskRecords(
    taskId: String,
    parentId: String?,
    draft: EditorDraft,
    data: DataSnapshot,
    now: Instant,
): List<Record> {
    val out = LinkedHashMap<String, Record>()
    fun put(record: Record) {
        out["${record.type}:${record.id}"] = record
    }
    fun latestTask(id: String): Task? = (out["task:$id"] as? Task) ?: data.tasks.firstOrNull { it.id == id }

    val stored = data.tasks.firstOrNull { it.id == taskId }
    val parent = parentId?.let { pid -> data.tasks.firstOrNull { it.id == pid } }
    val projectId = if (parent != null) parent.projectId else draft.projectId
    val sectionId = if (parent != null) parent.sectionId else draft.sectionId?.takeIf { sid ->
        data.sections.any { it.id == sid && !it.deleted && it.projectId == projectId }
    }
    val recurrence = finalRecurrence(draft, stored)

    val base = stored ?: Task(id = taskId, createdAt = now, updatedAt = now, title = "")
    var task = base.copy(
        title = draft.title.trim(),
        description = draft.description,
        priority = draft.priority,
        projectId = projectId,
        sectionId = sectionId,
        parentId = parentId,
        labelIds = draft.labelIds,
        deadlineDate = draft.deadlineDate,
        deadlineTime = draft.deadlineTime.takeIf { draft.deadlineDate != null },
        startDate = finalStartDate(parentId, draft, stored),
        durationMin = draft.durationMin,
        recurrence = recurrence,
    )
    val moved = stored == null || stored.projectId != projectId || stored.sectionId != sectionId
    if (moved && parentId == null) {
        val siblings = siblingsOf(data, task).filter { it.id != taskId }
        task = task.copy(sortOrder = sortOrderAtEnd(siblings.map { it.sortOrder }))
    } else if (stored == null) {
        val siblings = data.tasks.filter { !it.deleted && it.parentId == parentId }
        task = task.copy(sortOrder = sortOrderAtEnd(siblings.map { it.sortOrder }))
    }
    if (task != stored) put(task)

    // Unteraufgaben ziehen mit (DATENMODELL: projectId/sectionId der Elternaufgabe übernehmen).
    val children = data.tasks.filter { !it.deleted && it.parentId == taskId }
    if (parentId == null) {
        children.filter { it.projectId != projectId || it.sectionId != sectionId }
            .forEach { put(it.copy(projectId = projectId, sectionId = sectionId)) }
    }

    // Unteraufgaben aus dem Editor
    if (parentId == null) {
        val draftIds = draft.subtasks.map { it.id }.toSet()
        children.filter { it.id !in draftIds }.forEach { removed ->
            deleteCascade(data, removed.id).forEach(::put)
        }
        var order = children.maxOfOrNull { it.sortOrder }
        draft.subtasks.forEach { sub ->
            if (sub.isNew) {
                order = sortOrderAtEnd(listOfNotNull(order))
                put(
                    Task(
                        id = sub.id, createdAt = now, updatedAt = now, title = sub.title,
                        projectId = projectId, sectionId = sectionId, parentId = taskId,
                        completedAt = if (sub.done) now else null, sortOrder = order,
                    ),
                )
            } else {
                val current = latestTask(sub.id) ?: return@forEach
                val isDone = current.completedAt != null
                if (isDone != sub.done) put(current.copy(completedAt = if (sub.done) now else null))
            }
        }
    }

    // Erinnerungen
    val storedReminders = data.reminders.filter { !it.deleted && it.taskId == taskId }
    val draftReminderIds = draft.reminders.map { it.id }.toSet()
    storedReminders.filter { it.id !in draftReminderIds }.forEach { put(it.copy(deleted = true)) }
    draft.reminders.filter { it.isNew }.forEach { r ->
        put(Reminder(id = r.id, createdAt = now, updatedAt = now, taskId = taskId, kind = r.kind, at = r.at, offsetMin = r.offsetMin))
    }
    return out.values.toList()
}

/** `weekdays` nur bei wöchentlich, `monthDay` bei monatlich/jährlich immer gesetzt (UI-LEITFADEN). */
private fun finalRecurrence(draft: EditorDraft, stored: Task?): Recurrence? {
    val r = draft.recurrence ?: return null
    val deadline = draft.deadlineDate ?: return null
    val cleaned = r.copy(
        weekdays = if (r.freq == Freq.WEEKLY) r.weekdays.filter { it in 1..7 }.distinct().sorted() else emptyList(),
        monthDay = if (r.freq.isMonthBased()) r.monthDay else null,
    )
    if (!cleaned.freq.isMonthBased()) return cleaned
    val keep = !draft.recurrenceTouched && cleaned.monthDay != null && stored?.recurrence == r
    return if (keep) cleaned else cleaned.copy(monthDay = deadline.dayOfMonth)
}

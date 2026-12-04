package de.todoplaner.app.domain

import de.todoplaner.app.data.AppClock
import de.todoplaner.core.logic.completeTask
import de.todoplaner.core.logic.deleteCascade
import de.todoplaner.core.logic.instantiateTemplate
import de.todoplaner.core.logic.isReadableTemplate
import de.todoplaner.core.logic.reopenTask
import de.todoplaner.core.logic.resolveSettings
import de.todoplaner.core.logic.templateFromProject
import de.todoplaner.core.model.Filter
import de.todoplaner.core.model.Label
import de.todoplaner.core.model.Project
import de.todoplaner.core.model.Record
import de.todoplaner.core.model.Reminder
import de.todoplaner.core.model.ReminderKind
import de.todoplaner.core.model.Section
import de.todoplaner.core.model.Task
import de.todoplaner.core.model.Template
import de.todoplaner.core.model.TimeBlock
import de.todoplaner.core.model.ViewMode
import de.todoplaner.core.repo.Repository
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime

/** Aktionen auf Aufgaben, die mehrere Ansichten und der Editor gemeinsam nutzen. */
class TaskActions(
    private val repository: Repository,
    private val undo: UndoController,
    private val clock: AppClock,
    private val newId: () -> String,
) {
    private fun task(id: String): Task? = repository.snapshot.value.tasks.firstOrNull { it.id == id && !it.deleted }

    /** Erledigt eine offene Aufgabe (bzw. öffnet eine erledigte wieder), mit Rückgängig. */
    suspend fun toggleComplete(id: String) {
        val data = repository.snapshot.value
        val task = task(id) ?: return
        if (task.completedAt != null) {
            reopen(id)
        } else {
            val subtasks = data.tasks.filter { it.parentId == id }
            undo.perform(UndoKind.COMPLETED, completeTask(task, subtasks, clock.now(), clock.zone(), newId))
        }
    }

    /**
     * Öffnet eine erledigte Aufgabe wieder, mit Rückgängig. Ist die Elternaufgabe einer
     * Unteraufgabe ebenfalls erledigt, wird sie mit geöffnet, sonst stünde die Unteraufgabe
     * unsichtbar unter einer erledigten (UI-LEITFADEN, Vorgaben für AP19). Ein Rückgängig-Schritt.
     */
    suspend fun reopen(id: String) {
        val task = task(id) ?: return
        val changes = reopenTask(task).toMutableList()
        if (changes.isEmpty()) return
        task.parentId?.let(::task)?.let { parent -> changes += reopenTask(parent) }
        undo.perform(UndoKind.REOPENED, changes)
    }

    /**
     * „Erledigt“ aus der Benachrichtigung (S4): wie Abhaken (Wiederholungen nach LOGIC.md 2), aber
     * ohne Rückgängig-Leiste, weil keine Oberfläche offen sein muss. Schon erledigte oder gelöschte
     * Aufgabe → nichts. Liefert, ob etwas geschrieben wurde.
     */
    suspend fun completeFromNotification(id: String): Boolean {
        val data = repository.snapshot.value
        val task = task(id) ?: return false
        val subtasks = data.tasks.filter { it.parentId == id }
        val changes = completeTask(task, subtasks, clock.now(), clock.zone(), newId)
        if (changes.isEmpty()) return false
        repository.write(changes)
        return true
    }

    /**
     * Neue Deadline; ohne Datum fallen Uhrzeit und Wiederholung weg (nur zusammen gültig). Nach der
     * Regel „wann“ (W17) kommt im selben Schreibvorgang die Standard-Erinnerung dazu; `true`, wenn ja.
     */
    suspend fun setDeadline(id: String, date: LocalDate?, time: LocalTime?): Boolean {
        val task = task(id) ?: return false
        val updated = if (date == null) {
            task.copy(deadlineDate = null, deadlineTime = null, recurrence = null)
        } else {
            val recurrence = task.recurrence?.let { r ->
                // monthDay folgt der neuen Deadline (UI-LEITFADEN: bei monatlich/jährlich immer setzen).
                if (r.freq.isMonthBased()) r.copy(monthDay = date.dayOfMonth) else r
            }
            task.copy(deadlineDate = date, deadlineTime = time, recurrence = recurrence)
        }
        if (updated == task) return false
        val data = repository.snapshot.value
        val now = clock.now()
        val reminder = defaultReminderFor(
            hadDeadline = task.deadlineDate != null,
            date = updated.deadlineDate,
            time = updated.deadlineTime,
            hasReminder = data.reminders.any { !it.deleted && it.taskId == id },
            settings = resolveSettings(data.settings),
        )?.let { offset ->
            Reminder(newId(), now, now, taskId = id, kind = ReminderKind.BEFORE_DEADLINE, offsetMin = offset)
        }
        repository.write(listOfNotNull(updated, reminder))
        return reminder != null
    }

    suspend fun delete(id: String) {
        undo.perform(UndoKind.TASK_DELETED, deleteCascade(repository.snapshot.value, id))
    }

    /**
     * Kopie anlegen (AP27, W9; LOGIC.md 17), ein Schreibvorgang mit Rückgängig (löscht die Kopie
     * samt mitkopierten Unteraufgaben und Erinnerungen). Liefert die id der Kopie.
     */
    suspend fun duplicate(id: String): String? {
        val result = duplicateChanges(repository.snapshot.value, id, clock.now(), newId) ?: return null
        undo.perform(UndoKind.TASK_DUPLICATED, result.changes)
        return result.copyId
    }

    /** W14: [id] wird letzte Unteraufgabe von [parentId], mit Rückgängig; [message] bekommt den Titel der Elternaufgabe. */
    suspend fun makeSubtask(id: String, parentId: String, message: (String) -> String? = { null }) {
        val data = repository.snapshot.value
        val changes = makeSubtaskChanges(data, id, parentId)
        if (changes.isEmpty()) return
        undo.perform(UndoKind.TASK_INDENTED, changes, message(task(parentId)?.title.orEmpty()))
    }

    /** W14: Unteraufgabe [id] wird Hauptaufgabe hinter ihrer bisherigen Elternaufgabe, mit Rückgängig. */
    suspend fun makeMainTask(id: String, message: String? = null) {
        undo.perform(UndoKind.TASK_INDENTED, makeMainTaskChanges(repository.snapshot.value, id), message)
    }

    // --- Zeitblöcke (Planer) ---

    private fun block(id: String): TimeBlock? =
        repository.snapshot.value.timeBlocks.firstOrNull { it.id == id && !it.deleted }

    /**
     * Legt einen Zeitblock für die Aufgabe an (eine Aufgabe kann mehrere haben), mit Rückgängig.
     * Liefert die id des Blocks oder `null`, wenn es die Aufgabe nicht gibt oder der Bereich
     * ungültig ist (`endAt` nach `startAt`, höchstens 24 h).
     */
    suspend fun scheduleBlock(taskId: String, startAt: Instant, endAt: Instant): String? {
        task(taskId) ?: return null
        if (!isValidBlockRange(startAt, endAt)) return null
        val now = clock.now()
        val id = newId()
        val block = TimeBlock(id = id, createdAt = now, updatedAt = now, taskId = taskId, startAt = startAt, endAt = endAt)
        undo.perform(UndoKind.BLOCK_SCHEDULED, listOf(block))
        return id
    }

    /** Verschiebt einen Block oder ändert seine Dauer, mit Rückgängig. */
    suspend fun moveBlock(blockId: String, startAt: Instant, endAt: Instant) {
        val block = block(blockId) ?: return
        if (!isValidBlockRange(startAt, endAt)) return
        if (block.startAt == startAt && block.endAt == endAt) return
        undo.perform(UndoKind.BLOCK_MOVED, listOf(block.copy(startAt = startAt, endAt = endAt)))
    }

    /** Entfernt einen Block (die Aufgabe bleibt), mit Rückgängig. */
    suspend fun removeBlock(blockId: String) {
        val block = block(blockId) ?: return
        undo.perform(UndoKind.BLOCK_REMOVED, listOf(block.copy(deleted = true)))
    }

    /**
     * W25 (LOGIC.md 21): checks a block off (`doneAt` = now) or reopens it (`doneAt` = `null`), with
     * Undo. The task stays untouched, even for its last block.
     */
    suspend fun toggleBlockDone(blockId: String) {
        val block = block(blockId) ?: return
        if (block.doneAt == null) {
            undo.perform(UndoKind.BLOCK_DONE, listOf(block.copy(doneAt = clock.now())))
        } else {
            undo.perform(UndoKind.BLOCK_REOPENED, listOf(block.copy(doneAt = null)))
        }
    }

    /** „Aufteilen …“ (AP27, W10): schreibt die Änderungen aus `splitBlockChanges`, mit Rückgängig. */
    suspend fun splitBlock(changes: List<Record>) {
        if (changes.isEmpty()) return
        undo.perform(UndoKind.BLOCK_SPLIT, changes)
    }

    /** Verschiebt eine Aufgabe in ihrer Geschwisterliste um [delta] Plätze (Menü „nach oben/unten“). */
    suspend fun moveBy(id: String, delta: Int) {
        val data = repository.snapshot.value
        val task = task(id) ?: return
        val siblings = siblingsOf(data, task)
        val index = siblings.indexOfFirst { it.id == id }
        if (index < 0) return
        moveTo(id, siblings.map { it.id }, index + delta)
    }

    /**
     * Setzt [id] an Position [toIndex] der Geschwisterliste [orderedIds] (Reihenfolge wie gerade
     * angezeigt, enthält [id]).
     */
    suspend fun moveTo(id: String, orderedIds: List<String>, toIndex: Int) {
        val data = repository.snapshot.value
        val byId = data.tasks.associateBy { it.id }
        val siblings = orderedIds.mapNotNull { byId[it] }
        val changes = reorder(siblings.map { Ordered(it.id, it.sortOrder) }, id, toIndex)
        if (changes.isEmpty()) return
        repository.write(changes.map { (taskId, order) -> byId.getValue(taskId).copy(sortOrder = order) })
    }
}

/** DATENMODELL `timeBlock`: `endAt` nach `startAt`, höchstens 24 h später. */
fun isValidBlockRange(startAt: Instant, endAt: Instant): Boolean =
    endAt.isAfter(startAt) && !endAt.isAfter(startAt.plus(Duration.ofHours(24)))

fun de.todoplaner.core.model.Freq.isMonthBased(): Boolean =
    this == de.todoplaner.core.model.Freq.MONTHLY || this == de.todoplaner.core.model.Freq.YEARLY

/** Projekte, Abschnitte und Labels anlegen, ändern, archivieren, löschen. */
class CatalogActions(
    private val repository: Repository,
    private val undo: UndoController,
    private val clock: AppClock,
    private val newId: () -> String,
) {
    private val data get() = repository.snapshot.value

    suspend fun createProject(name: String, color: String): String {
        val now = clock.now()
        val id = newId()
        val order = sortOrderAtEnd(data.projects.filter { !it.deleted }.map { it.sortOrder })
        repository.write(listOf(Project(id = id, createdAt = now, updatedAt = now, name = name.trim(), color = color, sortOrder = order)))
        return id
    }

    suspend fun updateProject(id: String, name: String, color: String) {
        val project = data.projects.firstOrNull { it.id == id && !it.deleted } ?: return
        repository.write(listOf(project.copy(name = name.trim(), color = color)))
    }

    suspend fun setArchived(id: String, archived: Boolean) {
        val project = data.projects.firstOrNull { it.id == id && !it.deleted } ?: return
        if (project.archived != archived) repository.write(listOf(project.copy(archived = archived)))
    }

    /** Liste oder Board (AP14); gespeichert im Projekt, also auf allen Geräten gleich. */
    suspend fun setViewMode(id: String, mode: ViewMode) {
        val project = data.projects.firstOrNull { it.id == id && !it.deleted } ?: return
        if (project.viewMode != mode) repository.write(listOf(project.copy(viewMode = mode)))
    }

    /** Hat das Projekt Abschnitte oder (auch erledigte) Aufgaben? Dann fragt die Oberfläche nach. */
    fun projectHasContent(id: String): Boolean =
        data.sections.any { !it.deleted && it.projectId == id } || data.tasks.any { !it.deleted && it.projectId == id }

    suspend fun deleteProject(id: String) =
        undo.perform(UndoKind.PROJECT_DELETED, deleteCascade(data, id))

    suspend fun moveProject(id: String, delta: Int) {
        val projects = data.projects.filter { !it.deleted }
            .sortedWith(compareBy<Project> { it.sortOrder }.thenBy { it.id })
        writeOrder(projects.map { Ordered(it.id, it.sortOrder) }, id, delta) { pid, order ->
            projects.first { it.id == pid }.copy(sortOrder = order)
        }
    }

    suspend fun createSection(projectId: String, name: String): String {
        val now = clock.now()
        val id = newId()
        val order = sortOrderAtEnd(data.sections.filter { !it.deleted && it.projectId == projectId }.map { it.sortOrder })
        repository.write(listOf(Section(id = id, createdAt = now, updatedAt = now, projectId = projectId, name = name.trim(), sortOrder = order)))
        return id
    }

    suspend fun renameSection(id: String, name: String) {
        val section = data.sections.firstOrNull { it.id == id && !it.deleted } ?: return
        repository.write(listOf(section.copy(name = name.trim())))
    }

    suspend fun deleteSection(id: String) =
        undo.perform(UndoKind.SECTION_DELETED, deleteCascade(data, id))

    suspend fun moveSection(id: String, delta: Int) {
        val section = data.sections.firstOrNull { it.id == id && !it.deleted } ?: return
        val sections = data.sections.filter { !it.deleted && it.projectId == section.projectId }
            .sortedWith(compareBy<Section> { it.sortOrder }.thenBy { it.id })
        writeOrder(sections.map { Ordered(it.id, it.sortOrder) }, id, delta) { sid, order ->
            sections.first { it.id == sid }.copy(sortOrder = order)
        }
    }

    suspend fun createLabel(name: String, color: String): String {
        val now = clock.now()
        val id = newId()
        repository.write(listOf(Label(id = id, createdAt = now, updatedAt = now, name = name.trim(), color = color)))
        return id
    }

    suspend fun updateLabel(id: String, name: String, color: String) {
        val label = data.labels.firstOrNull { it.id == id && !it.deleted } ?: return
        repository.write(listOf(label.copy(name = name.trim(), color = color)))
    }

    suspend fun deleteLabel(id: String) =
        undo.perform(UndoKind.LABEL_DELETED, deleteCascade(data, id))

    // Gespeicherte Filter (O6, AP15)

    suspend fun createFilter(draft: FilterDraft): String {
        val now = clock.now()
        val id = newId()
        val order = sortOrderAtEnd(sortedFilters(data).map { it.sortOrder })
        repository.write(
            listOf(
                Filter(
                    id = id, createdAt = now, updatedAt = now, name = draft.name.trim(), color = draft.color,
                    sortOrder = order, criteria = criteriaFromDraft(draft),
                ),
            ),
        )
        return id
    }

    suspend fun updateFilter(id: String, draft: FilterDraft) {
        val filter = data.filters.firstOrNull { it.id == id && !it.deleted } ?: return
        repository.write(listOf(filter.copy(name = draft.name.trim(), color = draft.color, criteria = criteriaFromDraft(draft))))
    }

    suspend fun deleteFilter(id: String) =
        undo.perform(UndoKind.FILTER_DELETED, deleteCascade(data, id))

    suspend fun moveFilter(id: String, delta: Int) {
        val filters = sortedFilters(data)
        writeOrder(filters.map { Ordered(it.id, it.sortOrder) }, id, delta) { fid, order ->
            filters.first { it.id == fid }.copy(sortOrder = order)
        }
    }

    // Vorlagen (O15, AP16)

    /**
     * Speichert die Struktur des Projekts als Vorlage, mit Rückgängig. Über 32 KiB − 512 Byte wird
     * nicht gespeichert (UI-LEITFADEN, Festlegungen nach AP4).
     */
    suspend fun saveTemplate(projectId: String, name: String): SaveTemplateResult {
        val content = templateFromProject(data, projectId)?.toJson() ?: return SaveTemplateResult.Missing
        if (sizeLevel(estimateTemplateBytes(name, content)) == SizeLevel.TOO_LARGE) return SaveTemplateResult.TooLarge
        val now = clock.now()
        val template = Template(id = newId(), createdAt = now, updatedAt = now, name = name.trim(), content = content)
        undo.perform(UndoKind.TEMPLATE_SAVED, listOf(template))
        return SaveTemplateResult.Saved(template.id)
    }

    /**
     * Legt aus der Vorlage ein Projekt am Ende der Projektliste an (ein Rückgängig-Schritt für
     * alles) und liefert seine id; `null`, wenn es die Vorlage nicht gibt oder ihre Version nicht
     * gelesen werden kann.
     */
    suspend fun createFromTemplate(templateId: String, name: String): String? {
        val snapshot = data
        val template = snapshot.templates.firstOrNull { it.id == templateId && !it.deleted } ?: return null
        if (!isReadableTemplate(template.content)) return null
        val order = sortOrderAtEnd(snapshot.projects.filter { !it.deleted }.map { it.sortOrder })
        val records = instantiateTemplate(template.content, name.trim(), order, snapshot.labels, clock.now(), newId)
        val project = records.filterIsInstance<Project>().firstOrNull() ?: return null
        undo.perform(UndoKind.PROJECT_FROM_TEMPLATE, records)
        return project.id
    }

    suspend fun renameTemplate(id: String, name: String) {
        val template = data.templates.firstOrNull { it.id == id && !it.deleted } ?: return
        repository.write(listOf(template.copy(name = name.trim())))
    }

    suspend fun deleteTemplate(id: String) =
        undo.perform(UndoKind.TEMPLATE_DELETED, deleteCascade(data, id))

    private suspend fun writeOrder(items: List<Ordered>, id: String, delta: Int, copy: (String, Double) -> Record) {
        val index = items.indexOfFirst { it.id == id }
        if (index < 0) return
        val changes = reorder(items, id, index + delta)
        if (changes.isNotEmpty()) repository.write(changes.map { (itemId, order) -> copy(itemId, order) })
    }
}

/** Ergebnis von [CatalogActions.saveTemplate]. */
sealed interface SaveTemplateResult {
    data class Saved(val id: String) : SaveTemplateResult
    data object TooLarge : SaveTemplateResult
    data object Missing : SaveTemplateResult
}

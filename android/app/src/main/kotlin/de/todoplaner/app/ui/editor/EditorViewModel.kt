package de.todoplaner.app.ui.editor

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import de.todoplaner.app.AppContainer
import de.todoplaner.app.data.InMemoryRepository
import de.todoplaner.app.domain.FieldError
import de.todoplaner.app.domain.Limits
import de.todoplaner.app.domain.SizeLevel
import de.todoplaner.app.domain.bySortOrder
import de.todoplaner.app.domain.codePointLength
import de.todoplaner.app.domain.sizeLevel
import de.todoplaner.app.domain.validateDescription
import de.todoplaner.app.domain.validateName
import de.todoplaner.app.ui.nav.EditorRoute
import de.todoplaner.core.logic.effectiveDuration
import de.todoplaner.core.logic.resolveSettings
import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.model.Record
import de.todoplaner.core.model.Recurrence
import de.todoplaner.core.model.ReminderKind
import de.todoplaner.core.model.Task
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime

data class ReminderDraft(
    val id: String,
    val kind: ReminderKind,
    val at: Instant? = null,
    val offsetMin: Int? = null,
    val isNew: Boolean = true,
)

data class SubtaskDraft(val id: String, val title: String, val done: Boolean, val isNew: Boolean = true)

/** Bearbeitungsstand des Editors (nur Eingaben, noch nicht gespeichert). */
data class EditorDraft(
    val title: String = "",
    val description: String = "",
    val priority: Int = 4,
    val projectId: String? = null,
    val sectionId: String? = null,
    val labelIds: List<String> = emptyList(),
    val deadlineDate: LocalDate? = null,
    val deadlineTime: LocalTime? = null,
    /** „Sichtbar ab“ (W5); nur bei Aufgaben ohne Elternaufgabe, `null` = sofort sichtbar. */
    val startDate: LocalDate? = null,
    val durationMin: Int? = null,
    val recurrence: Recurrence? = null,
    val reminders: List<ReminderDraft> = emptyList(),
    val subtasks: List<SubtaskDraft> = emptyList(),
    /** Wiederholung oder Deadline in diesem Editor geändert → `monthDay` neu setzen. */
    val recurrenceTouched: Boolean = false,
    /** Standard-Erinnerung dieser Bearbeitung (W17), siehe [applyDefaultReminder]. */
    val defaultReminder: DefaultReminderState = DefaultReminderState(),
)

enum class EditorField { TITLE, DESCRIPTION, START, LABELS, DURATION, RECURRENCE, SUBTASK }

data class Option(val id: String, val name: String, val color: String? = null)

enum class EditorMode { NEW, EDIT, MISSING }

data class EditorUiState(
    val mode: EditorMode,
    val taskId: String,
    val draft: EditorDraft,
    val isSubtask: Boolean,
    val parentTitle: String?,
    val completed: Boolean,
    val projects: List<Option>,
    val sections: List<Option>,
    val labels: List<Option>,
    /** Nur nach einem Speicherversuch gefüllt (außer zu langen Texten). */
    val errors: Map<EditorField, FieldError>,
    val today: LocalDate,
    val weekStart: Int,
    val dirty: Boolean,
    /** Länge der Beschreibung in Unicode-Codepunkten (Grenze: 10 000). */
    val descriptionLength: Int = 0,
    /** Größe der Aufgabe als JSON in Bytes (Grenze: 32 KiB je Datensatz). */
    val recordBytes: Int = 0,
    val sizeLevel: SizeLevel = SizeLevel.OK,
    /** Das Speichern wurde von der Datenhaltung abgelehnt (sollte nach der Prüfung nicht vorkommen). */
    val saveFailed: Boolean = false,
    /**
     * Summe der offenen Unteraufgaben mit Dauer (W16), die ohne eigene Dauer gilt; nur bei einer
     * gespeicherten Hauptaufgabe, sonst `null`.
     */
    val subtaskSum: Int? = null,
)

/**
 * Editor für eine neue oder bestehende Aufgabe. Gespeichert wird in einem einzigen
 * `Repository.write` (Aufgabe, Unteraufgaben, Erinnerungen).
 *
 * Mit [savedState] übersteht der Entwurf auch einen Prozess-Neustart (AP18), nicht nur das Drehen.
 */
class EditorViewModel(
    private val args: EditorRoute,
    private val container: AppContainer,
    private val savedState: SavedStateHandle? = null,
) : ViewModel() {

    private val repository = container.repository
    private val clock = container.clock

    private val existing: Task? = args.taskId?.let { id ->
        repository.snapshot.value.tasks.firstOrNull { it.id == id && !it.deleted }
    }
    private val mode = when {
        args.taskId == null -> EditorMode.NEW
        existing == null -> EditorMode.MISSING
        else -> EditorMode.EDIT
    }
    val taskId: String = args.taskId ?: container.newId()

    /** Elternaufgabe (bei neuer Unteraufgabe aus der Vorbelegung). */
    private val parentId: String? = existing?.parentId ?: args.parentId?.takeIf { pid ->
        repository.snapshot.value.tasks.any { it.id == pid && !it.deleted && it.parentId == null }
    }

    /** Rahmen der Standard-Erinnerung (W17): Deadline vor der Bearbeitung, aktuelle Einstellungen. */
    private fun reminderContext() = DefaultReminderContext(
        hadDeadline = existing?.deadlineDate != null,
        settings = resolveSettings(repository.snapshot.value.settings),
        newId = container::newId,
    )

    private val initialDraft: EditorDraft =
        existing?.let(::draftFromTask) ?: initialDefaultReminder(draftFromPresets(), reminderContext())
    private val draftFlow = MutableStateFlow(
        savedState?.get<String>(SAVED_DRAFT)?.let(EditorDraftCodec::decode) ?: quickDraft() ?: initialDraft,
    )
    private val showErrors = MutableStateFlow(false)
    private val saveFailed = MutableStateFlow(false)
    private val closedFlow = MutableStateFlow(false)

    /** Wird `true`, wenn der Editor geschlossen werden soll (gespeichert, gelöscht, erledigt). */
    val closed: StateFlow<Boolean> = closedFlow.asStateFlow()

    val state: StateFlow<EditorUiState> =
        combine(draftFlow, repository.snapshot, clock.today, showErrors, saveFailed, ::buildState)
            .stateIn(
                viewModelScope,
                SharingStarted.Eagerly,
                buildState(draftFlow.value, repository.snapshot.value, clock.today.value, showErrors.value, saveFailed.value),
            )

    private fun draftFromTask(task: Task): EditorDraft {
        val data = repository.snapshot.value
        return EditorDraft(
            title = task.title,
            description = task.description,
            priority = task.priority.coerceIn(1, 4),
            projectId = task.projectId?.takeIf { pid -> data.projects.any { it.id == pid && !it.deleted } },
            sectionId = task.sectionId?.takeIf { sid -> data.sections.any { it.id == sid && !it.deleted && it.projectId == task.projectId } },
            labelIds = task.labelIds,
            deadlineDate = task.deadlineDate,
            deadlineTime = task.deadlineTime?.takeIf { task.deadlineDate != null },
            startDate = task.startDate,
            durationMin = task.durationMin,
            recurrence = task.recurrence?.takeIf { task.deadlineDate != null },
            reminders = data.reminders.filter { !it.deleted && it.taskId == task.id }
                .map { ReminderDraft(it.id, it.kind, it.at, it.offsetMin, isNew = false) },
            subtasks = data.tasks.filter { !it.deleted && it.parentId == task.id }
                .sortedWith(bySortOrder)
                .map { SubtaskDraft(it.id, it.title, it.completedAt != null, isNew = false) },
        )
    }

    private fun draftFromPresets(): EditorDraft = presetDraft(args, repository.snapshot.value, parentId)

    /**
     * Entwurf aus der Schnelleingabe (AP26): Titel und gewählte Werte. Gegenüber der Vorbelegung
     * gilt er als geändert, damit Schließen nachfragt. Unbekannte Projekte usw. entfallen wie dort.
     */
    private fun quickDraft(): EditorDraft? {
        if (mode != EditorMode.NEW || parentId != null) return null
        val draft = args.quickDraft?.let(EditorDraftCodec::decode) ?: return null
        val data = repository.snapshot.value
        val checked = presetDraft(
            EditorRoute(projectId = draft.projectId, sectionId = draft.sectionId),
            data,
        )
        return draft.copy(
            projectId = checked.projectId,
            sectionId = checked.sectionId,
            labelIds = draft.labelIds.filter { lid -> data.labels.any { it.id == lid && !it.deleted } },
            subtasks = emptyList(),
        )
    }

    private fun buildState(draft: EditorDraft, data: DataSnapshot, today: LocalDate, show: Boolean, failed: Boolean): EditorUiState {
        val current = data.tasks.firstOrNull { it.id == taskId }
        val bytes = estimateBytes(draft, current)
        val parent = parentId?.let { pid -> data.tasks.firstOrNull { it.id == pid } }
        val projects = data.projects
            .filter { !it.deleted && (!it.archived || it.id == draft.projectId) }
            .sortedWith(compareBy({ it.sortOrder }, { it.id }))
            .map { Option(it.id, it.name, it.color) }
        val sections = data.sections
            .filter { !it.deleted && it.projectId == draft.projectId }
            .sortedWith(compareBy({ it.sortOrder }, { it.id }))
            .map { Option(it.id, it.name) }
        val labels = data.labels.filter { !it.deleted }
            .sortedBy { it.name.lowercase() }
            .map { Option(it.id, it.name, it.color) }
        val allErrors = validate(draft, bytes)
        // „Liegt nach der Deadline“ zeigt das Feld sofort (UI-LEITFADEN „Vorgaben für AP25“).
        val errors = if (show) allErrors else allErrors.filterValues { it == FieldError.TOO_LONG || it == FieldError.TOO_LARGE || it == FieldError.AFTER_DEADLINE }
        return EditorUiState(
            mode = if (mode == EditorMode.EDIT && (current == null || current.deleted)) EditorMode.MISSING else mode,
            taskId = taskId,
            draft = draft,
            isSubtask = parentId != null,
            parentTitle = parent?.title,
            completed = current?.completedAt != null,
            projects = projects,
            sections = sections,
            labels = labels,
            errors = errors,
            today = today,
            weekStart = resolveSettings(data.settings).weekStart,
            dirty = draft != initialDraft,
            descriptionLength = codePointLength(draft.description),
            recordBytes = bytes,
            sizeLevel = sizeLevel(bytes),
            saveFailed = failed,
            subtaskSum = subtaskSum(current, data),
        )
    }

    /** Summe der Unteraufgaben ohne die eigene Dauer (wie `effectiveDuration` mit `durationMin` = `null`). */
    private fun subtaskSum(current: Task?, data: DataSnapshot): Int? {
        if (current == null || current.deleted || current.parentId != null) return null
        val children = data.tasks.filter { it.parentId == current.id }
        return effectiveDuration(DataSnapshot(tasks = listOf(current.copy(durationMin = null)) + children), current.id)
    }

    /**
     * Größe, die die Aufgabe mit den Eingaben als JSON hätte. Felder, die diese App nicht kennt
     * (von neueren Versionen), sind nicht enthalten; lehnt die Datenhaltung deshalb doch ab, zeigt
     * [EditorUiState.saveFailed] das an.
     */
    private fun estimateBytes(draft: EditorDraft, stored: Task?): Int {
        val base = stored ?: Task(id = taskId, createdAt = Instant.EPOCH, updatedAt = Instant.EPOCH, title = "")
        return InMemoryRepository.recordJsonBytes(
            base.copy(
                title = draft.title.trim(),
                description = draft.description,
                projectId = draft.projectId,
                sectionId = draft.sectionId,
                parentId = parentId,
                labelIds = draft.labelIds,
                deadlineDate = draft.deadlineDate,
                deadlineTime = draft.deadlineTime.takeIf { draft.deadlineDate != null },
                startDate = finalStartDate(parentId, draft, stored),
                durationMin = draft.durationMin,
                recurrence = draft.recurrence?.takeIf { draft.deadlineDate != null },
            ),
        )
    }

    private fun validate(draft: EditorDraft, bytes: Int): Map<EditorField, FieldError> = buildMap {
        validateName(draft.title, Limits.TASK_TITLE)?.let { put(EditorField.TITLE, it) }
        validateDescription(draft.description)?.let { put(EditorField.DESCRIPTION, it) }
        // Zu viele Zeichen geht vor; sonst kann ein Text mit vielen Sonderzeichen trotzdem zu groß sein.
        if (EditorField.DESCRIPTION !in this && sizeLevel(bytes) == SizeLevel.TOO_LARGE) put(EditorField.DESCRIPTION, FieldError.TOO_LARGE)
        if (startAfterDeadline(draft)) put(EditorField.START, FieldError.AFTER_DEADLINE)
        if (draft.labelIds.size > Limits.MAX_LABELS) put(EditorField.LABELS, FieldError.TOO_MANY)
        draft.durationMin?.let { if (it !in Limits.DURATION) put(EditorField.DURATION, FieldError.OUT_OF_RANGE) }
        draft.recurrence?.let { r ->
            if (draft.deadlineDate == null) put(EditorField.RECURRENCE, FieldError.NEEDS_DEADLINE)
            else if (r.interval !in Limits.INTERVAL) put(EditorField.RECURRENCE, FieldError.OUT_OF_RANGE)
        }
        if (draft.subtasks.any { validateName(it.title, Limits.TASK_TITLE) != null }) put(EditorField.SUBTASK, FieldError.TOO_LONG)
    }

    // Eingaben

    /** Jede Änderung läuft über die Regeln der Standard-Erinnerung (W17). */
    private fun update(transform: (EditorDraft) -> EditorDraft) {
        val prev = draftFlow.value
        draftFlow.value = applyDefaultReminder(prev, transform(prev), reminderContext()).draft
        saveFailed.value = false
        savedState?.set(SAVED_DRAFT, EditorDraftCodec.encode(draftFlow.value))
    }

    fun setTitle(value: String) = update { it.copy(title = value) }
    fun setDescription(value: String) = update { it.copy(description = value) }
    fun setPriority(value: Int) = update { it.copy(priority = value.coerceIn(1, 4)) }

    fun setProject(projectId: String?) = update {
        if (it.projectId == projectId) it else it.copy(projectId = projectId, sectionId = null)
    }

    fun setSection(sectionId: String?) = update { it.copy(sectionId = sectionId) }

    fun toggleLabel(labelId: String) = update {
        when {
            labelId in it.labelIds -> it.copy(labelIds = it.labelIds - labelId)
            it.labelIds.size >= Limits.MAX_LABELS -> it
            else -> it.copy(labelIds = it.labelIds + labelId)
        }
    }

    fun setDeadline(date: LocalDate?, time: LocalTime?) = update {
        if (date == null) {
            it.copy(deadlineDate = null, deadlineTime = null, recurrence = null, recurrenceTouched = true)
        } else {
            it.copy(deadlineDate = date, deadlineTime = time, recurrenceTouched = true)
        }
    }

    /** „Sichtbar ab“ setzen oder entfernen (`null`). Die Deadline bleibt unberührt. */
    fun setStartDate(date: LocalDate?) = update { it.copy(startDate = date) }

    /** Start nach der Deadline: Speichern gesperrt. Unteraufgaben haben das Feld nicht. */
    private fun startAfterDeadline(draft: EditorDraft): Boolean {
        val start = draft.startDate ?: return false
        val deadline = draft.deadlineDate ?: return false
        return parentId == null && start > deadline
    }

    fun setDuration(minutes: Int?) = update { it.copy(durationMin = minutes) }

    /** Wiederholung setzen; ohne Deadline wird heute als Deadline gesetzt (Wiederholung braucht eine). */
    fun setRecurrence(recurrence: Recurrence?) = update {
        val deadline = if (recurrence != null && it.deadlineDate == null) clock.today.value else it.deadlineDate
        it.copy(recurrence = recurrence, deadlineDate = deadline, recurrenceTouched = true)
    }

    fun addReminder(kind: ReminderKind, at: Instant?, offsetMin: Int?): Boolean {
        val valid = when (kind) {
            ReminderKind.ABSOLUTE -> at != null
            else -> offsetMin != null && offsetMin in Limits.REMINDER_OFFSET
        }
        if (!valid) return false
        update {
            it.copy(
                reminders = it.reminders + ReminderDraft(
                    id = container.newId(), kind = kind,
                    at = at.takeIf { kind == ReminderKind.ABSOLUTE },
                    offsetMin = offsetMin.takeIf { kind != ReminderKind.ABSOLUTE },
                ),
            )
        }
        return true
    }

    fun removeReminder(id: String) = update { d -> d.copy(reminders = d.reminders.filter { it.id != id }) }

    /** Neue Unteraufgabe; liefert den Fehler, falls der Titel ungültig ist. */
    fun addSubtask(title: String): FieldError? {
        validateName(title, Limits.TASK_TITLE)?.let { return it }
        update { it.copy(subtasks = it.subtasks + SubtaskDraft(container.newId(), title.trim(), done = false)) }
        return null
    }

    fun toggleSubtask(id: String) = update { d ->
        d.copy(subtasks = d.subtasks.map { if (it.id == id) it.copy(done = !it.done) else it })
    }

    fun removeSubtask(id: String) = update { d -> d.copy(subtasks = d.subtasks.filter { it.id != id }) }

    // Speichern und weitere Aktionen

    /** Prüft und speichert; `false` bei Fehlern (diese werden dann angezeigt). */
    fun save(closeAfter: Boolean = true, then: (suspend () -> Unit)? = null): Boolean {
        val draft = draftFlow.value
        if (mode == EditorMode.MISSING) return false
        val stored = repository.snapshot.value.tasks.firstOrNull { it.id == taskId }
        if (validate(draft, estimateBytes(draft, stored)).isNotEmpty()) {
            showErrors.value = true
            return false
        }
        viewModelScope.launch {
            val records = buildRecords(draft, repository.snapshot.value, clock.now())
            try {
                if (records.isNotEmpty()) repository.write(records)
            } catch (e: IllegalArgumentException) {
                // Vertrag von Repository.write: nichts wurde geschrieben. Editor bleibt offen.
                saveFailed.value = true
                return@launch
            }
            then?.invoke()
            if (closeAfter) closedFlow.value = true
        }
        return true
    }

    /** Speichert Änderungen und erledigt die Aufgabe (bzw. öffnet sie wieder). */
    fun saveAndToggleComplete() {
        save(then = { container.taskActions.toggleComplete(taskId) })
    }

    private val copyFlow = MutableStateFlow<String?>(null)

    /** id der Kopie nach [saveAndDuplicate]; gesetzt, bevor der Editor schließt. */
    val copied: StateFlow<String?> = copyFlow

    /**
     * „Duplizieren“ im Editor-Menü (AP27, W9): speichert zuerst die Änderungen (damit nichts verloren
     * geht und die Kopie dem Gezeigten entspricht), legt dann die Kopie an und schließt.
     */
    fun saveAndDuplicate() {
        save(then = { copyFlow.value = container.taskActions.duplicate(taskId) })
    }

    fun delete() {
        if (mode == EditorMode.NEW) {
            closedFlow.value = true
            return
        }
        container.appScope.launch { container.taskActions.delete(taskId) }
        closedFlow.value = true
    }

    /** Alle zu schreibenden Datensätze in einem Schritt (rein bis auf ids); derselbe Weg wie die Schnelleingabe. */
    internal fun buildRecords(draft: EditorDraft, data: DataSnapshot, now: Instant): List<Record> =
        buildTaskRecords(taskId, parentId, draft, data, now)

    companion object {
        /** Schlüssel des Entwurfs im [SavedStateHandle]. */
        internal const val SAVED_DRAFT = "draft"

        fun titleLength(text: String) = codePointLength(text)
    }
}

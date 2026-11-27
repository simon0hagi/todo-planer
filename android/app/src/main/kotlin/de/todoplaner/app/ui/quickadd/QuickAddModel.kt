package de.todoplaner.app.ui.quickadd

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import de.todoplaner.app.AppContainer
import de.todoplaner.app.domain.FieldError
import de.todoplaner.app.domain.Limits
import de.todoplaner.app.domain.validateName
import de.todoplaner.app.ui.editor.DefaultReminderContext
import de.todoplaner.app.ui.editor.EditorDraft
import de.todoplaner.app.ui.editor.EditorDraftCodec
import de.todoplaner.app.ui.editor.Option
import de.todoplaner.app.ui.editor.ReminderDraft
import de.todoplaner.app.ui.editor.applyDefaultReminder
import de.todoplaner.app.ui.editor.buildTaskRecords
import de.todoplaner.app.ui.editor.initialDefaultReminder
import de.todoplaner.app.ui.editor.presetDraft
import de.todoplaner.app.ui.nav.EditorRoute
import de.todoplaner.core.logic.resolveSettings
import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.model.ReminderKind
import kotlinx.coroutines.launch
import java.time.LocalDate
import java.time.LocalTime

/**
 * Offene Schnelleingabe (AP26): [prefill] = Vorbelegung der Ansicht (wie bisher für den Editor),
 * [draft] = aktuelle Eingaben. Nach dem Senden geht [draft] auf die Vorbelegung zurück.
 */
data class QuickAddSession(val prefill: EditorRoute, val draft: EditorDraft)

/** Projekt mit seinen Abschnitten für die Auswahl „Projekt“ (wie im Editor, ohne archivierte). */
data class ProjectChoice(val project: Option, val sections: List<Option>)

/** Reine Regeln der Schnelleingabe; der Titel wird nicht ausgewertet (keine natürliche Spracheingabe). */
internal object QuickAddLogic {
    /**
     * Entwurf mit der Vorbelegung der Ansicht: Projekt, Abschnitt, Label, Deadline, Priorität. Bringt
     * die Vorbelegung eine Deadline mit (z. B. „Heute“), ist die Standard-Erinnerung (W17) schon gesetzt.
     */
    fun start(prefill: EditorRoute, data: DataSnapshot, newId: () -> String): EditorDraft = initialDefaultReminder(
        presetDraft(prefill.copy(taskId = null, parentId = null, title = null, description = null, quickDraft = null), data),
        reminderContext(data, newId),
    )

    /** Rahmen der Standard-Erinnerung: neue Aufgabe (keine Deadline vorher), aktuelle Einstellungen. */
    fun reminderContext(data: DataSnapshot, newId: () -> String) =
        DefaultReminderContext(hadDeadline = false, settings = resolveSettings(data.settings), newId = newId)

    /** Senden nur mit gültigem Titel (nicht leer, nicht zu lang). */
    fun canSend(draft: EditorDraft): Boolean = validateName(draft.title, Limits.TASK_TITLE) == null

    /** Fehler, der am Feld steht: nur „zu lang“; ein leerer Titel sperrt nur das Senden. */
    fun titleError(draft: EditorDraft): FieldError? =
        validateName(draft.title, Limits.TASK_TITLE)?.takeIf { it != FieldError.REQUIRED }

    /** Zeilenumbrüche im Titel werden zu Leerzeichen (ein Titel ist eine Zeile). */
    fun cleanTitle(raw: String): String = raw.replace("\r\n", " ").replace('\n', ' ').replace('\r', ' ')

    /** Eingang ([projectId] `null`) hat keine Abschnitte. */
    fun withProject(draft: EditorDraft, projectId: String?, sectionId: String?): EditorDraft =
        draft.copy(projectId = projectId, sectionId = sectionId.takeIf { projectId != null })

    /**
     * Datum (Deadline) setzen oder entfernen. Ohne Datum gibt es nur die absolute Erinnerung; eine
     * Erinnerung relativ zur Deadline bzw. zum Zeitblock entfällt dann.
     */
    fun withDeadline(draft: EditorDraft, date: LocalDate?, time: LocalTime?): EditorDraft =
        if (date == null) {
            draft.copy(deadlineDate = null, deadlineTime = null, reminders = draft.reminders.filter { it.kind == ReminderKind.ABSOLUTE })
        } else {
            draft.copy(deadlineDate = date, deadlineTime = time)
        }

    fun withPriority(draft: EditorDraft, priority: Int): EditorDraft = draft.copy(priority = priority.coerceIn(1, 4))

    /** Eine Erinnerung je Schnelleingabe; `null` entfernt sie. */
    fun withReminder(draft: EditorDraft, reminder: ReminderDraft?): EditorDraft = draft.copy(reminders = listOfNotNull(reminder))

    /** Ohne Datum nur die absolute Erinnerung (UI-LEITFADEN „Vorgaben für AP26“). */
    fun onlyAbsoluteReminder(draft: EditorDraft): Boolean = draft.deadlineDate == null

    /**
     * Ziel für den vollen Editor („+“): neue, noch nicht gespeicherte Aufgabe mit Titel und
     * gewählten Werten. Die Vorbelegung der Ansicht bleibt Grundlage, damit der Editor beim
     * Schließen nach verworfenen Eingaben fragt.
     */
    fun editorRoute(session: QuickAddSession, nonce: Long): EditorRoute = session.prefill.copy(
        taskId = null,
        parentId = null,
        title = null,
        description = null,
        quickDraft = EditorDraftCodec.encode(session.draft),
        nonce = nonce,
    )

    /** Projekte (nicht archiviert, nicht gelöscht) mit Abschnitten, jeweils nach `sortOrder`, `id`. */
    fun projectChoices(data: DataSnapshot): List<ProjectChoice> {
        val sections = data.sections.filter { !it.deleted }.groupBy { it.projectId }
        return data.projects
            .filter { !it.deleted && !it.archived }
            .sortedWith(compareBy({ it.sortOrder }, { it.id }))
            .map { p ->
                ProjectChoice(
                    Option(p.id, p.name, p.color),
                    sections[p.id].orEmpty().sortedWith(compareBy({ it.sortOrder }, { it.id })).map { Option(it.id, it.name) },
                )
            }
    }
}

/**
 * Schnelleingabe als Leiste (AP26). Lebt für die ganze Activity, damit sie das Drehen übersteht.
 * Angelegt wird über denselben Weg wie im Editor ([buildTaskRecords], ein `Repository.write`),
 * Sync und Erinnerungen folgen daraus wie bisher.
 */
class QuickAddViewModel(private val container: AppContainer) : ViewModel() {
    private val repository = container.repository

    var session by mutableStateOf<QuickAddSession?>(null)
        private set

    /** Die Datenhaltung hat abgelehnt (sollte nach der Prüfung nicht vorkommen). */
    var saveFailed by mutableStateOf(false)
        private set

    /** `false`: beim nächsten Schließen keine Animation (Wechsel in den Editor). */
    var animateClose by mutableStateOf(true)
        private set

    val isOpen: Boolean get() = session != null

    fun open(prefill: EditorRoute) {
        session = QuickAddSession(prefill, QuickAddLogic.start(prefill, repository.snapshot.value, container::newId))
        saveFailed = false
        animateClose = true
    }

    /** Schließen (Abdunklung, Zurück): Eingaben gehen verloren, ohne Nachfrage. */
    fun close() {
        session = null
    }

    /** Jede Änderung läuft über die Regeln der Standard-Erinnerung (W17), wie im Editor. */
    private fun update(transform: (EditorDraft) -> EditorDraft) {
        val s = session ?: return
        val ctx = QuickAddLogic.reminderContext(repository.snapshot.value, container::newId)
        session = s.copy(draft = applyDefaultReminder(s.draft, transform(s.draft), ctx).draft)
        saveFailed = false
    }

    fun setTitle(value: String) = update { it.copy(title = QuickAddLogic.cleanTitle(value)) }
    fun setProject(projectId: String?, sectionId: String?) = update { QuickAddLogic.withProject(it, projectId, sectionId) }
    fun setDeadline(date: LocalDate?, time: LocalTime? = null) = update { QuickAddLogic.withDeadline(it, date, time) }
    fun setPriority(priority: Int) = update { QuickAddLogic.withPriority(it, priority) }

    /** Erinnerung setzen; ungültige Angaben (wie im Editor) werden ignoriert. */
    fun setReminder(kind: ReminderKind, at: java.time.Instant?, offsetMin: Int?): Boolean {
        val draft = session?.draft ?: return false
        val valid = when (kind) {
            ReminderKind.ABSOLUTE -> at != null
            else -> !QuickAddLogic.onlyAbsoluteReminder(draft) && offsetMin != null && offsetMin in Limits.REMINDER_OFFSET
        }
        if (!valid) return false
        val reminder = ReminderDraft(
            id = container.newId(),
            kind = kind,
            at = at.takeIf { kind == ReminderKind.ABSOLUTE },
            offsetMin = offsetMin.takeIf { kind != ReminderKind.ABSOLUTE },
        )
        update { QuickAddLogic.withReminder(it, reminder) }
        return true
    }

    fun clearReminder() = update { QuickAddLogic.withReminder(it, null) }

    /**
     * Legt die Aufgabe an. Die Leiste bleibt offen: Titel leer, Werte wieder wie die Vorbelegung.
     * `false`, wenn der Titel fehlt oder zu lang ist (dann passiert nichts).
     */
    fun send(): Boolean {
        val s = session ?: return false
        if (!QuickAddLogic.canSend(s.draft)) return false
        val data = repository.snapshot.value
        val records = buildTaskRecords(container.newId(), null, s.draft, data, container.clock.now())
        session = s.copy(draft = QuickAddLogic.start(s.prefill, data, container::newId))
        viewModelScope.launch {
            try {
                repository.write(records)
            } catch (e: IllegalArgumentException) {
                // Vertrag von Repository.write: nichts geschrieben. Eingaben zurückholen.
                if (session != null) session = s
                saveFailed = true
            }
        }
        return true
    }

    /** „+“: schließt die Leiste ohne Animation und liefert das Ziel für den vollen Editor. */
    fun toEditor(nonce: Long = System.nanoTime()): EditorRoute? {
        val s = session ?: return null
        animateClose = false
        session = null
        return QuickAddLogic.editorRoute(s, nonce)
    }
}

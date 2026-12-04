package de.todoplaner.app.domain

import de.todoplaner.app.data.InMemoryRepository
import de.todoplaner.core.model.Completion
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
import de.todoplaner.core.repo.Repository
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.asSharedFlow

/** Wofür die Leiste „… · Rückgängig“ gezeigt wird. */
enum class UndoKind {
    COMPLETED, REOPENED, TASK_DELETED, PROJECT_DELETED, SECTION_DELETED, LABEL_DELETED,
    BLOCK_SCHEDULED, BLOCK_MOVED, BLOCK_REMOVED,

    /** Karte im Board verschoben (AP14). */
    TASK_MOVED,

    /** Gespeicherter Filter gelöscht (AP15). */
    FILTER_DELETED,

    /** Vorlagen (AP16). */
    TEMPLATE_SAVED, TEMPLATE_DELETED, PROJECT_FROM_TEMPLATE,

    /** Aus dem Papierkorb wiederhergestellt (AP20). */
    RESTORED,

    /** Aufgabe dupliziert (AP27, W9). */
    TASK_DUPLICATED,

    /** Block aufgeteilt (AP27, W10). */
    BLOCK_SPLIT,

    /** Zur Unteraufgabe bzw. Hauptaufgabe gemacht (AP27, W14). */
    TASK_INDENTED,

    /** Single block checked off or reopened (AP32, W25). */
    BLOCK_DONE, BLOCK_REOPENED,
}

/**
 * Eine rückgängig machbare Aktion: [revert] stellt den Zustand davor wieder her. [message]
 * ersetzt den festen Text der Art (z. B. „Verschoben nach „Erledigt“, Platz 2 von 5“).
 */
class UndoEvent(val kind: UndoKind, val revert: List<Record>, val message: String? = null)

/**
 * Schreibt Änderungen und merkt sich die vorherigen Fassungen (S7). Rückgängig schreibt diese
 * zurück (mit neuem `updatedAt`) und markiert dabei neu entstandene Datensätze (z. B. einen
 * `completion`-Eintrag) als gelöscht – siehe LOGIC.md, Abschnitt 2 und 5.
 */
class UndoController(private val repository: Repository) {
    private val eventFlow = MutableSharedFlow<UndoEvent>(extraBufferCapacity = 8)
    val events: SharedFlow<UndoEvent> = eventFlow.asSharedFlow()

    suspend fun perform(kind: UndoKind, changes: List<Record>, message: String? = null): UndoEvent? {
        if (changes.isEmpty()) return null
        val before = repository.snapshot.value
        val revert = changes.map { changed ->
            InMemoryRepository.findStored(before, changed) ?: markDeleted(changed)
        }
        repository.write(changes)
        val event = UndoEvent(kind, revert, message)
        eventFlow.emit(event)
        return event
    }

    suspend fun undo(event: UndoEvent) {
        repository.write(event.revert)
    }
}

/** Kopie mit `deleted = true` (Gegenstück zur internen Funktion in :core). */
fun markDeleted(record: Record): Record = when (record) {
    is Project -> record.copy(deleted = true)
    is Section -> record.copy(deleted = true)
    is Task -> record.copy(deleted = true)
    is Label -> record.copy(deleted = true)
    is Reminder -> record.copy(deleted = true)
    is TimeBlock -> record.copy(deleted = true)
    is Completion -> record.copy(deleted = true)
    is Filter -> record.copy(deleted = true)
    is Template -> record.copy(deleted = true)
    is Settings -> record.copy(deleted = true)
}

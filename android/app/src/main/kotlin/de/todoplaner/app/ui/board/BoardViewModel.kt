package de.todoplaner.app.ui.board

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import de.todoplaner.app.AppContainer
import de.todoplaner.app.domain.UndoKind
import de.todoplaner.app.ui.list.Excerpt
import de.todoplaner.app.ui.list.ExcerptPlace
import de.todoplaner.app.ui.list.LabelChipUi
import de.todoplaner.app.ui.list.descriptionExcerpt
import de.todoplaner.core.model.DataSnapshot
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.time.LocalDate
import java.time.LocalTime

data class BoardCardUi(
    val id: String,
    val title: String,
    val priority: Int,
    val deadlineDate: LocalDate?,
    val deadlineTime: LocalTime?,
    val overdue: Boolean,
    val labels: List<LabelChipUi>,
    val subtasksDone: Int,
    val subtasksTotal: Int,
    /** „Sichtbar ab“ (W5): Starttag einer noch nicht gestarteten Karte, sonst `null` (blass mit „ab …“). */
    val startsOn: LocalDate? = null,
    /** Beschreibungsauszug (W13), im Board bis zu vier Zeilen. */
    val excerpt: Excerpt? = null,
    /** Alle Unteraufgaben nach Reihenfolge, auch erledigte (W11: aufklappbar unter der Karte). */
    val subtasks: List<BoardSubtaskUi> = emptyList(),
)

/** Unteraufgabe unter einer aufgeklappten Karte (AP27, W11). */
data class BoardSubtaskUi(val id: String, val title: String, val priority: Int, val completed: Boolean)

/** Eine Spalte; [name] `null` = „Ohne Abschnitt“. */
data class BoardColumnUi(
    val sectionId: String?,
    val name: String?,
    val cards: List<BoardCardUi>,
    val canMoveLeft: Boolean,
    val canMoveRight: Boolean,
)

data class BoardUiState(
    /** Alle Spalten, auch ein leeres „Ohne Abschnitt“ (Ablage beim Ziehen). */
    val columns: List<BoardColumnUi>,
    /** „Ohne Abschnitt“ auch ohne Ziehen zeigen (hat Aufgaben oder das Projekt hat keine Abschnitte). */
    val showUnsectioned: Boolean,
    val today: LocalDate,
)

/** Baut den Zustand des Boards (rein, für Tests). */
fun buildBoardState(data: DataSnapshot, projectId: String, today: LocalDate): BoardUiState {
    val all = buildBoard(data, projectId, showEmptyUnsectioned = true)
    val shown = buildBoard(data, projectId)
    val labels = data.labels.filter { !it.deleted }.associateBy { it.id }
    val children = data.tasks.filter { !it.deleted && it.parentId != null }.groupBy { it.parentId!! }
    val sections = all.mapNotNull { it.section }
    val columns = all.map { column ->
        val index = column.section?.let { sections.indexOf(it) } ?: -1
        BoardColumnUi(
            sectionId = column.sectionId,
            name = column.section?.name,
            cards = column.tasks.map { task ->
                val subs = children[task.id].orEmpty().sortedWith(compareBy({ it.sortOrder }, { it.id }))
                BoardCardUi(
                    id = task.id,
                    title = task.title,
                    priority = task.priority.coerceIn(1, 4),
                    deadlineDate = task.deadlineDate,
                    deadlineTime = task.deadlineTime?.takeIf { task.deadlineDate != null },
                    overdue = task.deadlineDate?.isBefore(today) == true,
                    labels = task.labelIds.mapNotNull { labels[it] }.map { LabelChipUi(it.name, it.color) },
                    subtasksDone = subs.count { it.completedAt != null },
                    subtasksTotal = subs.size,
                    startsOn = task.startDate?.takeIf { it > today },
                    excerpt = descriptionExcerpt(task.description, ExcerptPlace.BOARD),
                    subtasks = subs.map { BoardSubtaskUi(it.id, it.title, it.priority.coerceIn(1, 4), it.completedAt != null) },
                )
            },
            canMoveLeft = index > 0,
            canMoveRight = index >= 0 && index < sections.lastIndex,
        )
    }
    return BoardUiState(columns, showUnsectioned = shown.firstOrNull()?.sectionId == null, today = today)
}

/**
 * Board eines Projekts. Verschieben schreibt mit Rückgängig; [move] nimmt den Text der Leiste
 * (zugleich Ansage für TalkBack) als Funktion, weil das ViewModel keine Texte kennt.
 */
class BoardViewModel(private val projectId: String, private val container: AppContainer) : ViewModel() {

    val state: StateFlow<BoardUiState> =
        combine(container.repository.snapshot, container.clock.today) { data, today -> buildBoardState(data, projectId, today) }
            .stateIn(
                viewModelScope,
                SharingStarted.Eagerly,
                buildBoardState(container.repository.snapshot.value, projectId, container.clock.today.value),
            )

    fun toggleComplete(taskId: String) {
        viewModelScope.launch { container.taskActions.toggleComplete(taskId) }
    }

    fun delete(taskId: String) {
        viewModelScope.launch { container.taskActions.delete(taskId) }
    }

    /** Kopie anlegen (W9); [onCopy] bekommt die id der Kopie (zum Öffnen des Editors). */
    fun duplicate(taskId: String, onCopy: (String) -> Unit) {
        viewModelScope.launch { container.taskActions.duplicate(taskId)?.let(onCopy) }
    }

    /**
     * Verschiebt die Karte an [target]. [message] bekommt den neuen Platz und den Namen der
     * Zielspalte (`null` = ohne Abschnitt).
     */
    fun move(taskId: String, target: CardTarget, message: (MovePlace, String?) -> String) {
        val data = container.repository.snapshot.value
        val columns = buildBoard(data, projectId, showEmptyUnsectioned = true)
        if (isNoOp(columns, taskId, target)) return
        val changes = moveCardChanges(data, columns, taskId, target)
        if (changes.isEmpty()) return
        val name = columns.firstOrNull { it.sectionId == target.sectionId }?.section?.name
        val text = message(movePlace(columns, taskId, target), name)
        viewModelScope.launch { container.undo.perform(UndoKind.TASK_MOVED, changes, text) }
    }

    /** „Nach oben/unten“ in der eigenen Spalte. */
    fun step(taskId: String, delta: Int, message: (MovePlace, String?) -> String) {
        val columns = buildBoard(container.repository.snapshot.value, projectId, showEmptyUnsectioned = true)
        val target = stepTarget(columns, taskId, delta) ?: return
        move(taskId, target, message)
    }
}

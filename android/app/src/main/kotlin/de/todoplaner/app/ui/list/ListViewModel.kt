package de.todoplaner.app.ui.list

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import de.todoplaner.app.AppContainer
import de.todoplaner.app.domain.SortMode
import de.todoplaner.app.domain.parentCandidates
import de.todoplaner.app.domain.parentFor
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.time.LocalDate
import java.time.LocalTime

/**
 * Eine Aufgabenliste (Heute, Eingang, Demnächst, Projekt, Label, Suche). Der Zustand wird bei
 * jeder Datenänderung und nach Mitternacht aus `Repository.snapshot` und der Logik neu berechnet.
 */
class ListViewModel(
    val spec: ListSpec,
    private val container: AppContainer,
) : ViewModel() {

    private val sortMode = MutableStateFlow(SortMode.MANUAL)
    private val collapsed = MutableStateFlow<Set<String>>(emptySet())
    /** Suchtext und „Erledigte einbeziehen“; gilt nur, solange diese Suche offen ist (AP22). */
    private val search = MutableStateFlow(SearchInput())

    private fun build(
        data: de.todoplaner.core.model.DataSnapshot,
        today: LocalDate,
        sort: SortMode,
        closed: Set<String>,
        input: SearchInput,
    ) = buildListState(
        spec, data, today, container.clock.zone(), container.clock.now(), sort, closed, input.query, input.includeDone,
    )

    val state: StateFlow<ListUiState> =
        combine(container.repository.snapshot, container.clock.today, sortMode, collapsed, search, ::build)
            .stateIn(
                viewModelScope,
                SharingStarted.Eagerly,
                build(container.repository.snapshot.value, container.clock.today.value, sortMode.value, collapsed.value, search.value),
            )

    fun setQuery(text: String) {
        search.update { it.copy(query = text) }
    }

    fun setIncludeDone(include: Boolean) {
        search.update { it.copy(includeDone = include) }
    }

    fun setSortMode(mode: SortMode) {
        sortMode.value = mode
    }

    /** Klappt Unteraufgaben (Schlüssel = Aufgaben-id) oder einen Abschnitt (`s:<id>`) auf/zu. */
    fun toggleCollapsed(key: String) {
        collapsed.update { if (key in it) it - key else it + key }
    }

    fun toggleComplete(taskId: String) {
        viewModelScope.launch { container.taskActions.toggleComplete(taskId) }
    }

    /** [onDefaultReminder]: die Standard-Erinnerung (W17) ist dazugekommen. */
    fun setDeadline(taskId: String, date: LocalDate?, time: LocalTime?, onDefaultReminder: () -> Unit = {}) {
        viewModelScope.launch { if (container.taskActions.setDeadline(taskId, date, time)) onDefaultReminder() }
    }

    fun delete(taskId: String) {
        viewModelScope.launch { container.taskActions.delete(taskId) }
    }

    /** W14: Unteraufgabe von [parentId] machen; [message] bekommt den Titel der Elternaufgabe. */
    fun makeSubtask(taskId: String, parentId: String, message: (String) -> String) {
        viewModelScope.launch { container.taskActions.makeSubtask(taskId, parentId, message) }
    }

    /** W14: Einrücken beim Ziehen unter die Zeile [aboveId] (bzw. deren Elternaufgabe). */
    fun indentUnder(taskId: String, aboveId: String, message: (String) -> String) {
        val parent = parentFor(container.repository.snapshot.value, aboveId) ?: return
        makeSubtask(taskId, parent.id, message)
    }

    fun makeMainTask(taskId: String, message: String) {
        viewModelScope.launch { container.taskActions.makeMainTask(taskId, message) }
    }

    /** Mögliche Elternaufgaben für „Unteraufgabe von …“ (W14). */
    fun parentChoices(taskId: String): List<de.todoplaner.core.model.Task> =
        parentCandidates(container.repository.snapshot.value, taskId)

    /** Kopie anlegen (W9); [onCopy] bekommt die id der Kopie (zum Öffnen des Editors). */
    fun duplicate(taskId: String, onCopy: (String) -> Unit) {
        viewModelScope.launch { container.taskActions.duplicate(taskId)?.let(onCopy) }
    }

    fun moveBy(taskId: String, delta: Int) {
        viewModelScope.launch { container.taskActions.moveBy(taskId, delta) }
    }

    /** Nach dem Ziehen: [orderedIds] ist die neue Reihenfolge der Gruppe, wie angezeigt. */
    fun dropInGroup(taskId: String, orderedIds: List<String>) {
        val target = orderedIds.indexOf(taskId)
        if (target < 0) return
        val current = state.value.items.filterIsInstance<ListItem.Row>()
            .map { it.task }
            .filter { row -> row.id in orderedIds }
            .map { it.id }
        viewModelScope.launch { container.taskActions.moveTo(taskId, current, target) }
    }

    // Projekt- und Abschnittsaktionen der Projektansicht

    fun renameProject(name: String, color: String) {
        val id = (spec as? ListSpec.Project)?.projectId ?: return
        viewModelScope.launch { container.catalogActions.updateProject(id, name, color) }
    }

    fun setArchived(archived: Boolean) {
        val id = (spec as? ListSpec.Project)?.projectId ?: return
        viewModelScope.launch { container.catalogActions.setArchived(id, archived) }
    }

    /** Liste/Board je Projekt am Handy (W23), nur auf diesem Gerät. */
    val phoneViewModes: StateFlow<Set<String>> = container.devicePrefs.boardViewModePhone

    /**
     * Liste oder Board (AP14). Breit (ab 600 dp) im Projekt gespeichert, am Handy nur lokal (W23):
     * dann bleibt `project.viewMode` unberührt.
     */
    fun setViewMode(mode: de.todoplaner.core.model.ViewMode, wide: Boolean = true) {
        val id = (spec as? ListSpec.Project)?.projectId ?: return
        if (wide) {
            viewModelScope.launch { container.catalogActions.setViewMode(id, mode) }
        } else {
            val prefs = container.devicePrefs
            prefs.setBoardViewModePhone(withPhoneViewMode(prefs.boardViewModePhone.value, id, mode))
        }
    }

    fun projectHasContent(): Boolean {
        val id = (spec as? ListSpec.Project)?.projectId ?: return false
        return container.catalogActions.projectHasContent(id)
    }

    fun deleteProject() {
        val id = (spec as? ListSpec.Project)?.projectId ?: return
        container.appScope.launch { container.catalogActions.deleteProject(id) }
    }

    fun addSection(name: String) {
        val id = (spec as? ListSpec.Project)?.projectId ?: return
        viewModelScope.launch { container.catalogActions.createSection(id, name) }
    }

    fun renameSection(sectionId: String, name: String) {
        viewModelScope.launch { container.catalogActions.renameSection(sectionId, name) }
    }

    fun moveSection(sectionId: String, delta: Int) {
        viewModelScope.launch { container.catalogActions.moveSection(sectionId, delta) }
    }

    fun deleteSection(sectionId: String) {
        viewModelScope.launch { container.catalogActions.deleteSection(sectionId) }
    }

    fun updateLabel(name: String, color: String) {
        val id = (spec as? ListSpec.Label)?.labelId ?: return
        viewModelScope.launch { container.catalogActions.updateLabel(id, name, color) }
    }

    fun deleteLabel() {
        val id = (spec as? ListSpec.Label)?.labelId ?: return
        container.appScope.launch { container.catalogActions.deleteLabel(id) }
    }

    fun updateFilter(draft: de.todoplaner.app.domain.FilterDraft) {
        val id = (spec as? ListSpec.Filter)?.filterId ?: return
        viewModelScope.launch { container.catalogActions.updateFilter(id, draft) }
    }

    fun deleteFilter() {
        val id = (spec as? ListSpec.Filter)?.filterId ?: return
        container.appScope.launch { container.catalogActions.deleteFilter(id) }
    }

    /** Vorbelegung für „Aufgabe hinzufügen“ aus dem Filter (nur eindeutige Angaben). */
    fun filterPrefill(): de.todoplaner.app.domain.FilterPrefill? {
        val criteria = state.value.filter?.criteria ?: return null
        return de.todoplaner.app.domain.prefillFromCriteria(criteria, container.repository.snapshot.value)
    }
}

private data class SearchInput(val query: String = "", val includeDone: Boolean = false)

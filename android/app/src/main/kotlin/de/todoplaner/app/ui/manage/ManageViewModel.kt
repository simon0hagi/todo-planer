package de.todoplaner.app.ui.manage

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import de.todoplaner.app.AppContainer
import de.todoplaner.app.domain.FilterDraft
import de.todoplaner.app.domain.SaveTemplateResult
import de.todoplaner.app.domain.TemplateCounts
import de.todoplaner.app.domain.sortedTemplates
import de.todoplaner.app.domain.templateCounts
import de.todoplaner.app.domain.isOpen
import de.todoplaner.app.domain.isStartedOn
import de.todoplaner.app.domain.sortedFilters
import de.todoplaner.core.logic.INBOX_COUNT_KEY
import de.todoplaner.core.logic.filterView
import de.todoplaner.core.logic.folderCounts
import de.todoplaner.core.model.FilterCriteria
import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.repo.SyncStatus
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.time.Instant
import java.time.LocalDate

data class ProjectItem(val id: String, val name: String, val color: String, val archived: Boolean, val openCount: Int)

data class LabelItem(val id: String, val name: String, val color: String, val openCount: Int)

data class FilterItem(val id: String, val name: String, val color: String, val criteria: FilterCriteria, val count: Int)

/** Vorlage in der Liste (AP16); [counts] `null` = diese Version kann sie nicht lesen. */
data class TemplateItem(val id: String, val name: String, val counts: TemplateCounts?)

data class CatalogUiState(
    val projects: List<ProjectItem> = emptyList(),
    val archivedProjects: List<ProjectItem> = emptyList(),
    val labels: List<LabelItem> = emptyList(),
    /** Gespeicherte Filter nach sortOrder, id (AP15). */
    val filters: List<FilterItem> = emptyList(),
    /** Vorlagen nach Name (AP16). */
    val templates: List<TemplateItem> = emptyList(),
    val inboxCount: Int = 0,
    val sync: SyncStatus = SyncStatus(),
)

fun buildCatalog(
    data: DataSnapshot,
    sync: SyncStatus,
    today: LocalDate = LocalDate.now(),
    now: Instant = Instant.now(),
): CatalogUiState {
    val open = data.tasks.filter { it.isOpen() }
    // Labels und Eingang zählen wie ihre Ansicht: ohne noch nicht gestartete Aufgaben (AP25).
    val byId = data.tasks.associateBy { it.id }
    val openStarted = open.filter { isStartedOn(it, byId, today) }
    val liveProjects = data.projects.filter { !it.deleted }
    // Ordner (Eingang, Projekte) zählen nach folderCounts (LOGIC.md 20, W19).
    val folders = folderCounts(data, today)
    val sorted = liveProjects.sortedWith(compareBy({ it.sortOrder }, { it.id }))
        .map { ProjectItem(it.id, it.name, it.color, it.archived, folders[it.id] ?: 0) }
    return CatalogUiState(
        projects = sorted.filter { !it.archived },
        archivedProjects = sorted.filter { it.archived },
        labels = data.labels.filter { !it.deleted }
            .sortedWith(compareBy({ it.name.lowercase() }, { it.id }))
            .map { label -> LabelItem(label.id, label.name, label.color, openStarted.count { label.id in it.labelIds }) },
        filters = sortedFilters(data).map { FilterItem(it.id, it.name, it.color, it.criteria, filterView(data, it.criteria, today, now).size) },
        templates = sortedTemplates(data).map { TemplateItem(it.id, it.name, templateCounts(it.content)) },
        inboxCount = folders[INBOX_COUNT_KEY] ?: 0,
        sync = sync,
    )
}

/** Projekte und Labels für „Mehr“ und die Verwaltungsseiten. */
class CatalogViewModel(private val container: AppContainer) : ViewModel() {
    val state: StateFlow<CatalogUiState> =
        combine(container.repository.snapshot, container.syncControl.status, container.clock.today) { data, sync, today ->
            buildCatalog(data, sync, today, container.clock.now())
        }
            .stateIn(
                viewModelScope,
                SharingStarted.Eagerly,
                buildCatalog(
                    container.repository.snapshot.value,
                    container.syncControl.status.value,
                    container.clock.today.value,
                    container.clock.now(),
                ),
            )

    private val actions get() = container.catalogActions

    /** Legt ein Projekt an und meldet die neue id (z. B. um es gleich zu öffnen). */
    fun createProject(name: String, color: String, onCreated: (String) -> Unit = {}) {
        viewModelScope.launch { onCreated(actions.createProject(name, color)) }
    }

    fun updateProject(id: String, name: String, color: String) {
        viewModelScope.launch { actions.updateProject(id, name, color) }
    }

    fun setArchived(id: String, archived: Boolean) {
        viewModelScope.launch { actions.setArchived(id, archived) }
    }

    fun moveProject(id: String, delta: Int) {
        viewModelScope.launch { actions.moveProject(id, delta) }
    }

    fun projectHasContent(id: String) = actions.projectHasContent(id)

    fun deleteProject(id: String) {
        container.appScope.launch { actions.deleteProject(id) }
    }

    fun createLabel(name: String, color: String) {
        viewModelScope.launch { actions.createLabel(name, color) }
    }

    fun updateLabel(id: String, name: String, color: String) {
        viewModelScope.launch { actions.updateLabel(id, name, color) }
    }

    fun deleteLabel(id: String) {
        container.appScope.launch { actions.deleteLabel(id) }
    }

    fun createFilter(draft: FilterDraft, onCreated: (String) -> Unit = {}) {
        viewModelScope.launch { onCreated(actions.createFilter(draft)) }
    }

    fun updateFilter(id: String, draft: FilterDraft) {
        viewModelScope.launch { actions.updateFilter(id, draft) }
    }

    fun moveFilter(id: String, delta: Int) {
        viewModelScope.launch { actions.moveFilter(id, delta) }
    }

    fun deleteFilter(id: String) {
        container.appScope.launch { actions.deleteFilter(id) }
    }

    fun filter(id: String) = container.repository.snapshot.value.filters.firstOrNull { it.id == id && !it.deleted }

    /** Legt aus der Vorlage ein Projekt an; [onCreated] bekommt seine id. */
    fun createFromTemplate(templateId: String, name: String, onCreated: (String) -> Unit = {}) {
        viewModelScope.launch { actions.createFromTemplate(templateId, name)?.let(onCreated) }
    }

    fun renameTemplate(id: String, name: String) {
        viewModelScope.launch { actions.renameTemplate(id, name) }
    }

    fun deleteTemplate(id: String) {
        container.appScope.launch { actions.deleteTemplate(id) }
    }

    fun saveTemplate(projectId: String, name: String, onResult: (SaveTemplateResult) -> Unit = {}) {
        viewModelScope.launch { onResult(actions.saveTemplate(projectId, name)) }
    }
}

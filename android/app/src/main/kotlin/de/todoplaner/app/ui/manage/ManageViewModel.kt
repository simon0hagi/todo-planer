package de.todoplaner.app.ui.manage

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import de.todoplaner.app.AppContainer
import de.todoplaner.app.domain.isOpen
import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.repo.SyncStatus
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

data class ProjectItem(val id: String, val name: String, val color: String, val archived: Boolean, val openCount: Int)

data class LabelItem(val id: String, val name: String, val color: String, val openCount: Int)

data class CatalogUiState(
    val projects: List<ProjectItem> = emptyList(),
    val archivedProjects: List<ProjectItem> = emptyList(),
    val labels: List<LabelItem> = emptyList(),
    val inboxCount: Int = 0,
    val sync: SyncStatus = SyncStatus(),
)

fun buildCatalog(data: DataSnapshot, sync: SyncStatus): CatalogUiState {
    val open = data.tasks.filter { it.isOpen() }
    val liveProjects = data.projects.filter { !it.deleted }
    val byProject = open.groupingBy { it.projectId }.eachCount()
    val sorted = liveProjects.sortedWith(compareBy({ it.sortOrder }, { it.id }))
        .map { ProjectItem(it.id, it.name, it.color, it.archived, byProject[it.id] ?: 0) }
    val liveIds = liveProjects.map { it.id }.toSet()
    return CatalogUiState(
        projects = sorted.filter { !it.archived },
        archivedProjects = sorted.filter { it.archived },
        labels = data.labels.filter { !it.deleted }
            .sortedWith(compareBy({ it.name.lowercase() }, { it.id }))
            .map { label -> LabelItem(label.id, label.name, label.color, open.count { label.id in it.labelIds }) },
        inboxCount = open.count { it.parentId == null && (it.projectId == null || it.projectId !in liveIds) },
        sync = sync,
    )
}

/** Projekte und Labels für „Mehr“ und die Verwaltungsseiten. */
class CatalogViewModel(private val container: AppContainer) : ViewModel() {
    val state: StateFlow<CatalogUiState> =
        combine(container.repository.snapshot, container.syncControl.status, ::buildCatalog)
            .stateIn(
                viewModelScope,
                SharingStarted.Eagerly,
                buildCatalog(container.repository.snapshot.value, container.syncControl.status.value),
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
}

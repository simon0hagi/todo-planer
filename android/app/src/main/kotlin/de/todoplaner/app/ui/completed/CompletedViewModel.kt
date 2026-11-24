package de.todoplaner.app.ui.completed

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import de.todoplaner.app.AppContainer
import de.todoplaner.app.domain.CompletedUiState
import de.todoplaner.app.domain.buildCompletedState
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * Erledigt-Ansicht (AP19). Der Zustand folgt dem Datenbestand (auch nach dem Abgleich), dem
 * Datum und der Projektwahl; angezeigt werden [pages] × 50 Einträge.
 */
class CompletedViewModel(private val container: AppContainer) : ViewModel() {
    private val pages = MutableStateFlow(1)

    private fun build(data: de.todoplaner.core.model.DataSnapshot, today: java.time.LocalDate, filter: String?, p: Int) =
        buildCompletedState(data, today, container.clock.zone(), filter, p)

    val state: StateFlow<CompletedUiState> =
        combine(container.repository.snapshot, container.clock.today, container.completedProjectFilter, pages, ::build)
            .stateIn(
                viewModelScope,
                SharingStarted.Eagerly,
                build(container.repository.snapshot.value, container.clock.today.value, container.completedProjectFilter.value, pages.value),
            )

    /** Neue Projektwahl; die Liste beginnt wieder mit der ersten Seite. */
    fun setFilter(value: String?) {
        container.completedProjectFilter.value = value
        pages.value = 1
    }

    /** Nächste Seite, sofern es noch mehr gibt. */
    fun loadMore() {
        if (state.value.hasMore) pages.update { it + 1 }
    }

    /** Haken: wieder öffnen (samt erledigter Elternaufgabe), mit Rückgängig. */
    fun reopen(taskId: String) {
        viewModelScope.launch { container.taskActions.reopen(taskId) }
    }
}

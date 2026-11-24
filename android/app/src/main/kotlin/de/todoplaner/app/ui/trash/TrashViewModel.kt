package de.todoplaner.app.ui.trash

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import de.todoplaner.app.AppContainer
import de.todoplaner.app.domain.TrashUiState
import de.todoplaner.app.domain.UndoKind
import de.todoplaner.app.domain.buildTrashState
import de.todoplaner.app.domain.purgeRefs
import de.todoplaner.app.domain.restorePlan
import de.todoplaner.core.model.DataSnapshot
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.time.LocalDate

/** Meldung nach „Endgültig löschen“ bzw. „Papierkorb leeren“ (ohne Rückgängig). */
enum class TrashNotice { PURGED, EMPTIED, FAILED }

/**
 * Papierkorb (AP20). Der Zustand folgt dem Datenbestand (auch nach dem Abgleich) und dem Datum;
 * angezeigt werden [pages] × 50 Einträge.
 */
class TrashViewModel(private val container: AppContainer) : ViewModel() {
    private val pages = MutableStateFlow(1)
    private val noticeFlow = MutableSharedFlow<TrashNotice>(extraBufferCapacity = 4)
    val notices: SharedFlow<TrashNotice> = noticeFlow.asSharedFlow()

    private fun build(data: DataSnapshot, today: LocalDate, p: Int) =
        buildTrashState(data, container.clock.now(), today, container.clock.zone(), p)

    val state: StateFlow<TrashUiState> =
        combine(container.repository.snapshot, container.clock.today, pages, ::build)
            .stateIn(
                viewModelScope,
                SharingStarted.Eagerly,
                build(container.repository.snapshot.value, container.clock.today.value, pages.value),
            )

    fun loadMore() {
        if (state.value.hasMore) pages.update { it + 1 }
    }

    /**
     * Holt die Gruppe zurück (ein Rückgängig-Schritt). [withParent] bildet die Meldung, wenn die
     * Elternaufgabe mitkommt („Wiederhergestellt, mit „…““).
     */
    fun restore(id: String, withParent: (String) -> String) {
        val plan = restorePlan(container.repository.snapshot.value, id)
        container.appScope.launch {
            container.undo.perform(UndoKind.RESTORED, plan.changes, plan.parentTitle?.let(withParent))
        }
    }

    /** Endgültig löschen: die Gruppen der Einträge [ids] werden zu Grabsteinen. Kein Rückgängig. */
    fun purge(ids: List<String>, emptied: Boolean = false) {
        if (ids.isEmpty()) return
        val refs = purgeRefs(container.repository.snapshot.value, ids)
        val notice = if (emptied) TrashNotice.EMPTIED else TrashNotice.PURGED
        container.appScope.launch {
            val ok = runCatching { container.repository.writeTombstones(refs) }.isSuccess
            noticeFlow.emit(if (ok) notice else TrashNotice.FAILED)
        }
    }

    /** „Papierkorb leeren“: alle Einträge aus `trashView`, auch die noch nicht angezeigten. */
    fun empty() = purge(state.value.allIds, emptied = true)
}

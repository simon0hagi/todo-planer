package de.todoplaner.data.sync

import de.todoplaner.core.repo.SyncErrorCode
import de.todoplaner.core.repo.SyncState
import de.todoplaner.core.repo.SyncStatus
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.time.Instant

/**
 * Führt die Einzelteile des Abgleich-Zustands zu [SyncStatus] zusammen. Änderungen wirken
 * sofort (kein Umweg über eine Coroutine), damit `status.value` nach jedem Schritt stimmt.
 */
internal class SyncStatusTracker {
    private val lock = Any()
    private var paired = false
    private var syncing = false
    private var pendingCount = 0
    private var lastSyncAt: Instant? = null
    private var lastError: SyncErrorCode? = null
    private var purgedBefore: Instant? = null

    private val mutable = MutableStateFlow(SyncStatus())
    val status: StateFlow<SyncStatus> = mutable.asStateFlow()

    fun setPaired(value: Boolean) = change { paired = value }

    fun setSyncing(value: Boolean) = change { syncing = value }

    fun setPending(count: Int) = change { pendingCount = count }

    fun setResult(lastSyncAt: Instant?, lastError: SyncErrorCode?) = change {
        this.lastSyncAt = lastSyncAt
        this.lastError = lastError
    }

    fun setPurgedBefore(value: Instant?) = change { purgedBefore = value }

    private inline fun change(block: () -> Unit) {
        synchronized(lock) {
            block()
            val state = when {
                !paired -> SyncState.UNPAIRED
                syncing -> SyncState.SYNCING
                lastError != null -> SyncState.ERROR
                else -> SyncState.IDLE
            }
            mutable.value = SyncStatus(state, lastSyncAt, pendingCount, lastError, purgedBefore)
        }
    }
}

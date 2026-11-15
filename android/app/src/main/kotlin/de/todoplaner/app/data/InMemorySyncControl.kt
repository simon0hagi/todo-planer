package de.todoplaner.app.data

import de.todoplaner.core.repo.PairResult
import de.todoplaner.core.repo.Pairing
import de.todoplaner.core.repo.SyncControl
import de.todoplaner.core.repo.SyncErrorCode
import de.todoplaner.core.repo.SyncState
import de.todoplaner.core.repo.SyncStatus
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn

/**
 * Platzhalter für den Abgleich (AP7): immer „nicht gekoppelt“. [pair] schlägt mit
 * [SyncErrorCode.NETWORK] fehl, weil es noch keinen Abgleich gibt (kommt mit AP6).
 * Adresse und Schlüssel werden weder gespeichert noch protokolliert.
 */
class InMemorySyncControl(
    pendingCount: StateFlow<Int>,
    scope: CoroutineScope,
) : SyncControl {

    override val status: StateFlow<SyncStatus> = pendingCount
        .map { SyncStatus(state = SyncState.UNPAIRED, pendingCount = it) }
        .stateIn(scope, SharingStarted.Eagerly, SyncStatus(pendingCount = pendingCount.value))

    override suspend fun pair(url: String, key: String): PairResult = PairResult.Failed(SyncErrorCode.NETWORK)

    override suspend fun unpair() = Unit

    override suspend fun pairing(): Pairing? = null

    override fun requestSync() = Unit
}

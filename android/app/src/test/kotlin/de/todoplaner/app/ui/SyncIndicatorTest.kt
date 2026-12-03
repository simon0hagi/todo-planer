package de.todoplaner.app.ui

import android.app.Application
import de.todoplaner.core.repo.PairResult
import de.todoplaner.core.repo.Pairing
import de.todoplaner.core.repo.SyncControl
import de.todoplaner.core.repo.SyncErrorCode
import de.todoplaner.core.repo.SyncState
import de.todoplaner.core.repo.SyncStatus
import kotlinx.coroutines.flow.MutableStateFlow
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/** Abgleich zum Testen: zählt `requestSync`. */
private class CountingSyncControl(state: SyncState) : SyncControl {
    override val status = MutableStateFlow(SyncStatus(state = state))
    var syncRequests = 0
    override suspend fun pair(url: String, key: String): PairResult = PairResult.Failed(SyncErrorCode.NETWORK)
    override suspend fun unpair() = Unit
    override suspend fun pairing(): Pairing? = null
    override fun requestSync() {
        syncRequests++
        // Wie die echte Umsetzung: der Abgleich läuft danach.
        status.value = status.value.copy(state = SyncState.SYNCING)
    }
}

/** Sync-Symbol (UI-LEITFADEN, Vorgaben für AP24, W1). */
@RunWith(RobolectricTestRunner::class)
// German texts (AP31): the test asserts the German accessible names.
@Config(application = Application::class, qualifiers = "de-rDE")
class SyncIndicatorTest {
    private var settingsOpened = 0
    private val openSettings: () -> Unit = { settingsOpened++ }

    @Test
    fun `tap while paired starts a sync and does not open settings`() {
        val sync = CountingSyncControl(SyncState.IDLE)
        onSyncIndicatorClick(sync, openSettings)
        assertEquals(1, sync.syncRequests)
        assertEquals(0, settingsOpened)
    }

    @Test
    fun `tap after an error starts a sync`() {
        val sync = CountingSyncControl(SyncState.ERROR)
        onSyncIndicatorClick(sync, openSettings)
        assertEquals(1, sync.syncRequests)
        assertEquals(0, settingsOpened)
    }

    @Test
    fun `tap while unpaired opens settings and does not sync`() {
        val sync = CountingSyncControl(SyncState.UNPAIRED)
        onSyncIndicatorClick(sync, openSettings)
        assertEquals(0, sync.syncRequests)
        assertEquals(1, settingsOpened)
    }

    @Test
    fun `no second sync while one is running`() {
        val sync = CountingSyncControl(SyncState.SYNCING)
        onSyncIndicatorClick(sync, openSettings)
        assertEquals(0, sync.syncRequests)
        assertEquals(0, settingsOpened)
    }

    @Test
    fun `double tap starts exactly one sync`() {
        val sync = CountingSyncControl(SyncState.IDLE)
        onSyncIndicatorClick(sync, openSettings)
        onSyncIndicatorClick(sync, openSettings)
        assertEquals(1, sync.syncRequests)
        assertEquals(0, settingsOpened)
    }

    @Test
    fun `action per state`() {
        assertEquals(SyncIndicatorAction.OPEN_SETTINGS, syncIndicatorAction(SyncState.UNPAIRED))
        assertEquals(SyncIndicatorAction.SYNC, syncIndicatorAction(SyncState.IDLE))
        assertEquals(SyncIndicatorAction.SYNC, syncIndicatorAction(SyncState.ERROR))
        assertEquals(SyncIndicatorAction.NOTHING, syncIndicatorAction(SyncState.SYNCING))
    }

    @Test
    fun `accessible names`() {
        val res = RuntimeEnvironment.getApplication().resources
        assertEquals("Nicht gekoppelt. Einstellungen öffnen", syncIndicatorDescription(res, SyncState.UNPAIRED))
        assertEquals("Jetzt abgleichen. Status: Abgeglichen", syncIndicatorDescription(res, SyncState.IDLE))
        assertEquals("Jetzt abgleichen. Status: Gleicht ab …", syncIndicatorDescription(res, SyncState.SYNCING))
        assertEquals("Jetzt abgleichen. Status: Abgleich fehlgeschlagen", syncIndicatorDescription(res, SyncState.ERROR))
        assertEquals("Jetzt abgleichen", res.getString(de.todoplaner.app.R.string.sync_now))
    }
}

package de.todoplaner.app.ui.settings

import de.todoplaner.app.MainDispatcherRule
import de.todoplaner.app.TestContainer
import de.todoplaner.app.data.ThemeMode
import de.todoplaner.app.domain.FieldError
import de.todoplaner.core.model.Settings
import de.todoplaner.core.repo.PairResult
import de.todoplaner.core.repo.Pairing
import de.todoplaner.core.repo.SyncControl
import de.todoplaner.core.repo.SyncErrorCode
import de.todoplaner.core.repo.SyncState
import de.todoplaner.core.repo.SyncStatus
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import java.time.LocalTime

/** Abgleich zum Testen: merkt sich die Aufrufe und antwortet wie vorgegeben. */
private class FakeSyncControl(var result: PairResult = PairResult.Ok) : SyncControl {
    override val status = MutableStateFlow(SyncStatus())
    val pairCalls = ArrayList<Pair<String, String>>()
    var stored: Pairing? = null
    var syncRequests = 0

    override suspend fun pair(url: String, key: String): PairResult {
        pairCalls += url to key
        if (result is PairResult.Ok) {
            stored = Pairing(url, key)
            status.value = SyncStatus(state = SyncState.IDLE)
        }
        return result
    }

    override suspend fun unpair() {
        stored = null
        status.value = SyncStatus()
    }

    override suspend fun pairing(): Pairing? = stored

    override fun requestSync() {
        syncRequests++
    }
}

class SettingsViewModelTest {
    @get:Rule
    val main = MainDispatcherRule()

    private val sync = FakeSyncControl()
    private val c by lazy { TestContainer(sync = sync) }

    @Test
    fun `shows the defaults and saves changed settings`() {
        val vm = SettingsViewModel(c)
        assertEquals(SettingsForm("480", "60", 1, LocalTime.of(9, 0), "6", 1440, 60), vm.state.value.form)
        assertFalse(vm.state.value.formDirty)

        vm.setCapacity("3 60x")
        vm.setBlock("45")
        vm.setWeekStart(7)
        vm.setReminderTime(LocalTime.of(8, 30))
        vm.setStartHour("7h")
        assertTrue(vm.state.value.formDirty)
        vm.saveSettings()

        val settings = c.repository.snapshot.value.settings!!
        assertEquals(360, settings.dailyCapacityMin)
        assertEquals(45, settings.defaultBlockMin)
        assertEquals(7, settings.weekStart)
        assertEquals(LocalTime.of(8, 30), settings.defaultReminderTime)
        assertEquals(7, settings.plannerStartHour)
        assertTrue(vm.state.value.saved)
        assertFalse(vm.state.value.formDirty)
    }

    @Test
    fun `values outside the allowed range are not saved`() {
        val vm = SettingsViewModel(c)
        vm.setCapacity("2000")
        vm.setBlock("")
        vm.setStartHour("24")
        assertEquals(FieldError.OUT_OF_RANGE, vm.state.value.startHourError)
        assertEquals(FieldError.OUT_OF_RANGE, vm.state.value.capacityError)
        assertEquals(FieldError.REQUIRED, vm.state.value.blockError)
        vm.saveSettings()
        assertNull(c.repository.snapshot.value.settings)
    }

    @Test
    fun `settings changed elsewhere appear while the form is untouched`() = runBlocking {
        val vm = SettingsViewModel(c)
        val now = c.clock.now()
        c.repository.write(listOf(Settings(createdAt = now, updatedAt = now, dailyCapacityMin = 300, plannerStartHour = 8)))
        assertEquals("300", vm.state.value.form.capacityText)

        // Felder, die diese Seite nicht zeigt, bleiben beim Speichern erhalten.
        vm.setBlock("30")
        vm.saveSettings()
        assertEquals(8, c.repository.snapshot.value.settings?.plannerStartHour)
    }

    @Test
    fun `purge period - default 6 months, saved immediately, other fields kept`() = runBlocking {
        val vm = SettingsViewModel(c)
        assertEquals(PurgeUi(6, listOf(1, 3, 6, 12, 24)), vm.state.value.purge)

        // Schon die Vorgabe: nichts zu schreiben.
        vm.setPurgeMonths(6)
        assertNull(c.repository.snapshot.value.settings)

        val now = c.clock.now()
        c.repository.write(listOf(Settings(createdAt = now, updatedAt = now, dailyCapacityMin = 300)))
        vm.setPurgeMonths(12)
        val settings = c.repository.snapshot.value.settings!!
        assertEquals(12, settings.purgeMonths)
        assertEquals(300, settings.dailyCapacityMin)
        assertEquals(PurgeUi(12, listOf(1, 3, 6, 12, 24), saved = true), vm.state.value.purge)

        // Ungültige Werte werden nicht gespeichert.
        vm.setPurgeMonths(0)
        vm.setPurgeMonths(121)
        assertEquals(12, c.repository.snapshot.value.settings?.purgeMonths)
    }

    @Test
    fun `purge period from another device appears as an extra option`() = runBlocking {
        val vm = SettingsViewModel(c)
        val now = c.clock.now()
        c.repository.write(listOf(Settings(createdAt = now, updatedAt = now, purgeMonths = 9)))
        assertEquals(PurgeUi(9, listOf(1, 3, 6, 9, 12, 24)), vm.state.value.purge)
        assertEquals(listOf(1, 3, 6, 12, 24, 120), SettingsViewModel.purgeMonthOptions(120))
        assertEquals(listOf(1, 3, 6, 12, 24), SettingsViewModel.purgeMonthOptions(0))
    }

    @Test
    fun `theme is a device setting`() {
        val vm = SettingsViewModel(c)
        vm.setThemeMode(ThemeMode.DARK)
        assertEquals(ThemeMode.DARK, vm.state.value.themeMode)
        assertEquals(ThemeMode.DARK, c.devicePrefs.themeMode.value)
        assertNull(c.repository.snapshot.value.settings)
    }

    @Test
    fun `pairing checks the input first`() {
        val vm = SettingsViewModel(c)
        vm.pair()
        assertEquals(FieldError.REQUIRED, vm.state.value.urlError)
        assertEquals(FieldError.REQUIRED, vm.state.value.keyError)

        vm.setUrl("http://example.org/")
        vm.setKey("abc")
        vm.pair()
        assertEquals(FieldError.INSECURE_URL, vm.state.value.urlError)
        assertNull(vm.state.value.keyError)
        assertTrue(sync.pairCalls.isEmpty())
    }

    @Test
    fun `pairing removes surrounding whitespace and clears the key afterwards`() {
        val vm = SettingsViewModel(c)
        vm.setUrl("  https://example.org/sync \n")
        vm.setKey("\tgeheimer-testwert\n")
        vm.pair()

        assertEquals(listOf("https://example.org/sync" to "geheimer-testwert"), sync.pairCalls)
        val state = vm.state.value
        assertEquals(PairMessage.Paired, state.pair.message)
        assertEquals("example.org", state.pairedHost)
        assertEquals("", state.pair.key)
        assertEquals("", state.pair.url)
        assertEquals(SyncState.IDLE, state.sync.state)

        vm.syncNow()
        assertEquals(1, sync.syncRequests)
        vm.unpair()
        assertNull(vm.state.value.pairedHost)
        assertEquals(PairMessage.Unpaired, vm.state.value.pair.message)
    }

    @Test
    fun `a failed pairing shows the error code and keeps the input`() {
        sync.result = PairResult.Failed(SyncErrorCode.AUTH)
        val vm = SettingsViewModel(c)
        vm.setUrl("http://10.0.2.2:8794/")
        vm.setKey("falsch")
        vm.pair()
        val state = vm.state.value
        assertEquals(PairMessage.Failed(SyncErrorCode.AUTH), state.pair.message)
        assertEquals("falsch", state.pair.key)
        assertFalse(state.pair.busy)
        assertNull(state.pairedHost)

        // Neue Eingabe räumt die Meldung weg.
        vm.setKey("richtig")
        assertNull(vm.state.value.pair.message)
    }

    @Test
    fun `scanning a QR code pairs directly, anything else is refused`() {
        val vm = SettingsViewModel(c)
        vm.onQrScanned("kein JSON")
        assertEquals(PairMessage.InvalidQr, vm.state.value.pair.message)
        assertTrue(sync.pairCalls.isEmpty())

        vm.onQrScanned("""{ "url": "https://example.org/sync", "key": " aus-dem-code " }""")
        assertEquals(listOf("https://example.org/sync" to "aus-dem-code"), sync.pairCalls)
        assertEquals(PairMessage.Paired, vm.state.value.pair.message)

        vm.onScanUnavailable()
        assertEquals(PairMessage.ScanUnavailable, vm.state.value.pair.message)
    }

    @Test
    fun `sync status is passed through`() {
        val vm = SettingsViewModel(c)
        sync.status.value = SyncStatus(state = SyncState.ERROR, pendingCount = 3, lastError = SyncErrorCode.NETWORK)
        assertEquals(SyncErrorCode.NETWORK, vm.state.value.sync.lastError)
        assertEquals(3, vm.state.value.sync.pendingCount)
    }
}

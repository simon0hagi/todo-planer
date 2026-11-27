package de.todoplaner.app.ui.settings

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import de.todoplaner.app.AppContainer
import de.todoplaner.app.data.DemoData
import de.todoplaner.app.data.ThemeMode
import de.todoplaner.app.domain.FieldError
import de.todoplaner.app.domain.IntInput
import de.todoplaner.app.domain.Limits
import de.todoplaner.app.domain.parseIntInput
import de.todoplaner.app.domain.parsePairingQr
import de.todoplaner.app.domain.validateServerUrl
import de.todoplaner.app.domain.validateSyncKey
import de.todoplaner.core.logic.resolveSettings
import de.todoplaner.core.model.Settings
import de.todoplaner.core.repo.PairResult
import de.todoplaner.core.repo.SyncErrorCode
import de.todoplaner.core.repo.SyncStatus
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.net.URI
import de.todoplaner.core.logic.REMINDER_OFF
import de.todoplaner.core.logic.REMINDER_SETTING_RANGE
import java.time.LocalTime

/** Eingaben der synchronisierten Einstellungen (noch nicht gespeichert). */
data class SettingsForm(
    val capacityText: String,
    val blockText: String,
    val weekStart: Int,
    val reminderTime: LocalTime,
    val startHourText: String,
    /** Standard-Erinnerung ohne Uhrzeit (W17), Minuten vorher, −1 = aus. */
    val reminderAllDayMin: Int = 1440,
    /** Standard-Erinnerung mit Uhrzeit (W17), Minuten vorher, −1 = aus. */
    val reminderTimedMin: Int = 60,
)

/** Eingaben zum Koppeln. Der Schlüssel liegt nur hier im Arbeitsspeicher, nie im gespeicherten Zustand. */
data class PairForm(
    val url: String = "",
    val key: String = "",
    val showErrors: Boolean = false,
    val busy: Boolean = false,
    val message: PairMessage? = null,
)

sealed interface PairMessage {
    data object Paired : PairMessage
    data object Unpaired : PairMessage
    data object InvalidQr : PairMessage
    data object ScanUnavailable : PairMessage
    data class Failed(val error: SyncErrorCode) : PairMessage
}

/**
 * Karte „Aufräumen“ (AP21): gespeicherter Wert `purgeMonths` (aufgelöst, Vorgabe 6), die
 * angebotenen Werte und ob gerade gespeichert wurde. Gespeichert wird sofort bei der Auswahl.
 */
data class PurgeUi(val months: Int, val options: List<Int>, val saved: Boolean = false)

data class SettingsUiState(
    val form: SettingsForm,
    val capacityError: FieldError?,
    val blockError: FieldError?,
    val startHourError: FieldError?,
    val formDirty: Boolean,
    val saved: Boolean,
    val purge: PurgeUi,
    val themeMode: ThemeMode,
    val demoOnStart: Boolean,
    val dataIsVolatile: Boolean,
    val syncAvailable: Boolean,
    val sync: SyncStatus,
    /** Host des gekoppelten Servers (ohne Pfad, ohne Schlüssel); `null` = nicht gekoppelt. */
    val pairedHost: String?,
    val pair: PairForm,
    val urlError: FieldError?,
    val keyError: FieldError?,
)

class SettingsViewModel(private val container: AppContainer) : ViewModel() {

    private fun formFromData(): SettingsForm {
        val values = resolveSettings(container.repository.snapshot.value.settings)
        return SettingsForm(
            values.dailyCapacityMin.toString(), values.defaultBlockMin.toString(), values.weekStart, values.defaultReminderTime,
            values.plannerStartHour.toString(), values.defaultReminderAllDayMin, values.defaultReminderTimedMin,
        )
    }

    private fun purgeFromData(saved: Boolean): PurgeUi {
        val months = resolveSettings(container.repository.snapshot.value.settings).purgeMonths
        return PurgeUi(months, purgeMonthOptions(months), saved)
    }

    private val savedForm = MutableStateFlow(formFromData())
    private val form = MutableStateFlow(savedForm.value)
    private val saved = MutableStateFlow(false)
    private val pairForm = MutableStateFlow(PairForm())
    private val pairedHost = MutableStateFlow<String?>(null)
    private val purge = MutableStateFlow(purgeFromData(saved = false))

    init {
        viewModelScope.launch { refreshPairing() }
        // Ändern andere Geräte die Einstellungen, übernimmt das Formular sie, solange nichts bearbeitet wird.
        viewModelScope.launch {
            container.repository.snapshot.collect {
                val fresh = formFromData()
                if (form.value == savedForm.value) form.value = fresh
                savedForm.value = fresh
                purge.update { old -> purgeFromData(saved = false).let { it.copy(saved = old.saved && old.months == it.months) } }
            }
        }
    }

    private suspend fun refreshPairing() {
        pairedHost.value = container.syncControl.pairing()?.url?.let { runCatching { URI(it).host }.getOrNull() ?: "?" }
    }

    private data class Local(val form: SettingsForm, val saved: SettingsForm, val savedFlag: Boolean, val purge: PurgeUi)

    val state: StateFlow<SettingsUiState> = combine(
        combine(form, savedForm, saved, purge, ::Local),
        container.devicePrefs.themeMode,
        container.devicePrefs.demoOnStart,
        container.syncControl.status,
        combine(pairForm, pairedHost, ::Pair),
    ) { local, theme, demo, sync, (pair, host) -> build(local, theme, demo, sync, pair, host) }
        .stateIn(
            viewModelScope,
            SharingStarted.Eagerly,
            build(
                Local(form.value, savedForm.value, false, purge.value), container.devicePrefs.themeMode.value,
                container.devicePrefs.demoOnStart.value, container.syncControl.status.value, pairForm.value, null,
            ),
        )

    private fun build(local: Local, theme: ThemeMode, demo: Boolean, sync: SyncStatus, pair: PairForm, host: String?): SettingsUiState {
        val capacity = parseIntInput(local.form.capacityText, Limits.DAILY_CAPACITY, optional = false)
        val block = parseIntInput(local.form.blockText, Limits.DEFAULT_BLOCK, optional = false)
        val startHour = parseIntInput(local.form.startHourText, Limits.PLANNER_START_HOUR, optional = false)
        return SettingsUiState(
            form = local.form,
            capacityError = (capacity as? IntInput.Error)?.error,
            blockError = (block as? IntInput.Error)?.error,
            startHourError = (startHour as? IntInput.Error)?.error,
            formDirty = local.form != local.saved,
            saved = local.savedFlag,
            purge = local.purge,
            themeMode = theme,
            demoOnStart = demo,
            dataIsVolatile = container.dataIsVolatile,
            syncAvailable = container.syncAvailable,
            sync = sync,
            pairedHost = host,
            pair = pair,
            urlError = if (pair.showErrors) validateServerUrl(pair.url) else null,
            keyError = if (pair.showErrors) validateSyncKey(pair.key) else null,
        )
    }

    // Synchronisierte Einstellungen

    fun setCapacity(text: String) = editForm { it.copy(capacityText = cleanMinutes(text)) }
    fun setBlock(text: String) = editForm { it.copy(blockText = cleanMinutes(text)) }
    fun setStartHour(text: String) = editForm { it.copy(startHourText = cleanHour(text)) }
    fun setWeekStart(day: Int) = editForm { it.copy(weekStart = if (day == 7) 7 else 1) }
    fun setReminderTime(time: LocalTime) = editForm { it.copy(reminderTime = time) }
    fun setDefaultReminderAllDay(min: Int) = editForm { if (min in REMINDER_SETTING_RANGE) it.copy(reminderAllDayMin = min) else it }
    fun setDefaultReminderTimed(min: Int) = editForm { if (min in REMINDER_SETTING_RANGE) it.copy(reminderTimedMin = min) else it }

    private fun editForm(transform: (SettingsForm) -> SettingsForm) {
        form.update(transform)
        saved.value = false
    }

    fun saveSettings() {
        val current = form.value
        val capacity = (parseIntInput(current.capacityText, Limits.DAILY_CAPACITY, false) as? IntInput.Ok)?.value ?: return
        val block = (parseIntInput(current.blockText, Limits.DEFAULT_BLOCK, false) as? IntInput.Ok)?.value ?: return
        val startHour = (parseIntInput(current.startHourText, Limits.PLANNER_START_HOUR, false) as? IntInput.Ok)?.value ?: return
        viewModelScope.launch {
            val now = container.clock.now()
            val existing = container.repository.snapshot.value.settings
            val record = (existing ?: Settings(createdAt = now, updatedAt = now)).copy(
                deleted = false,
                dailyCapacityMin = capacity,
                defaultBlockMin = block,
                weekStart = current.weekStart,
                defaultReminderTime = current.reminderTime,
                plannerStartHour = startHour,
                defaultReminderAllDayMin = current.reminderAllDayMin,
                defaultReminderTimedMin = current.reminderTimedMin,
            )
            container.repository.write(listOf(record))
            saved.value = true
        }
    }

    /** „Endgültig entfernen nach“: speichert `purgeMonths` sofort (1–120, sonst nichts). */
    fun setPurgeMonths(months: Int) {
        if (months !in PURGE_MONTHS_RANGE) return
        purge.update { it.copy(saved = false) }
        viewModelScope.launch {
            val now = container.clock.now()
            val existing = container.repository.snapshot.value.settings
            // Schon gespeichert (auch als Vorgabe): nichts schreiben.
            if (resolveSettings(existing).purgeMonths == months) return@launch
            val record = (existing ?: Settings(createdAt = now, updatedAt = now)).copy(deleted = false, purgeMonths = months)
            container.repository.write(listOf(record))
            purge.value = purgeFromData(saved = true)
        }
    }

    // Gerät

    fun setThemeMode(mode: ThemeMode) = container.devicePrefs.setThemeMode(mode)

    fun setDemoOnStart(enabled: Boolean) = container.devicePrefs.setDemoOnStart(enabled)

    fun insertDemoData() {
        viewModelScope.launch { DemoData.insert(container.repository, container.clock, container::newId) }
    }

    // Koppeln

    fun setUrl(text: String) = pairForm.update { it.copy(url = cleanUrl(text), message = null) }
    fun setKey(text: String) = pairForm.update { it.copy(key = cleanKey(text), message = null) }

    fun pair() {
        val current = pairForm.value
        if (validateServerUrl(current.url) != null || validateSyncKey(current.key) != null) {
            pairForm.update { it.copy(showErrors = true) }
            return
        }
        pairForm.update { it.copy(busy = true, message = null) }
        viewModelScope.launch {
            // Leerraum (z. B. ein mitkopierter Zeilenumbruch) zählt nicht zu Adresse und Schlüssel (SYNC.md).
            val result = container.syncControl.pair(current.url.trim(), current.key.trim())
            if (result is PairResult.Ok) {
                pairForm.value = PairForm(message = PairMessage.Paired)
                refreshPairing()
            } else {
                val error = (result as PairResult.Failed).error
                pairForm.update { it.copy(busy = false, message = PairMessage.Failed(error)) }
            }
        }
    }

    /** Inhalt eines gescannten QR-Codes übernehmen und gleich koppeln. */
    fun onQrScanned(raw: String?) {
        val pairing = parsePairingQr(raw)
        if (pairing == null) {
            pairForm.update { it.copy(message = PairMessage.InvalidQr) }
            return
        }
        pairForm.value = PairForm(url = pairing.url, key = pairing.key)
        pair()
    }

    fun onScanUnavailable() = pairForm.update { it.copy(message = PairMessage.ScanUnavailable) }

    fun unpair() {
        viewModelScope.launch {
            container.syncControl.unpair()
            refreshPairing()
            pairForm.value = PairForm(message = PairMessage.Unpaired)
        }
    }

    fun syncNow() = container.syncControl.requestSync()

    override fun onCleared() {
        // Schlüssel nicht länger als nötig im Speicher halten.
        pairForm.value = PairForm()
    }

    companion object {
        /** Erlaubte Werte für `purgeMonths` (DATENMODELL). */
        val PURGE_MONTHS_RANGE = 1..120

        /** Angebotene Fristen; ein anderer gültiger Wert erscheint zusätzlich (UI-LEITFADEN AP21). */
        val PURGE_MONTH_CHOICES = listOf(1, 3, 6, 12, 24)

        fun purgeMonthOptions(current: Int): List<Int> =
            (PURGE_MONTH_CHOICES + current).filter { it in PURGE_MONTHS_RANGE }.distinct().sorted()

        /** Auswahl „Standard-Erinnerung ohne Uhrzeit“ (W17, wie die Website); −1 = aus. */
        val ALL_DAY_REMINDER_CHOICES = listOf(REMINDER_OFF, 0, 1440, 2880, 10080)

        /** Auswahl „Standard-Erinnerung mit Uhrzeit“. */
        val TIMED_REMINDER_CHOICES = listOf(REMINDER_OFF, 0, 15, 30, 60, 120, 1440)

        /** Angebotene Werte; ein anderer gültiger Wert (z. B. von einem anderen Gerät) erscheint zusätzlich. */
        fun reminderOptions(choices: List<Int>, current: Int): List<Int> =
            (choices + current).filter { it in REMINDER_SETTING_RANGE }.distinct().sorted()

        /** Bereinigung der Eingaben; das Feld wendet dieselbe Regel an, bevor es den Text zeigt. */
        fun cleanMinutes(text: String): String = text.filter(Char::isDigit).take(4)
        fun cleanHour(text: String): String = text.filter(Char::isDigit).take(2)
        fun cleanUrl(text: String): String = text.trim().take(2048)
        fun cleanKey(text: String): String = text.trim().take(1024)
    }
}

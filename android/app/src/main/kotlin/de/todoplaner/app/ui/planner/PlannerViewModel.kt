package de.todoplaner.app.ui.planner

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import de.todoplaner.app.AppContainer
import de.todoplaner.app.domain.planner.MAX_BLOCK_MIN
import de.todoplaner.app.domain.planner.PlannerMode
import de.todoplaner.app.domain.planner.TraySort
import de.todoplaner.app.domain.planner.knownGroupKeys
import de.todoplaner.app.domain.planner.movedBlockRange
import de.todoplaner.app.domain.planner.toggleCollapsedKey
import de.todoplaner.app.domain.planner.newBlockMinutes
import de.todoplaner.app.domain.planner.newBlockRange
import de.todoplaner.app.domain.planner.splitBlockChanges
import de.todoplaner.app.domain.planner.resolveEnd
import de.todoplaner.app.domain.planner.resolveLocal
import de.todoplaner.app.domain.planner.shiftAnchor
import de.todoplaner.core.logic.resolveSettings
import de.todoplaner.core.model.DataSnapshot
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime

/**
 * Planer: Tag / 3 Tage (schmal) bzw. Woche (breit). Der Zustand wird bei jeder Datenänderung,
 * nach Mitternacht und bei [tick] aus `Repository.snapshot` neu berechnet.
 */
class PlannerViewModel(private val container: AppContainer) : ViewModel() {

    /**
     * [anchor] `null` = folgt „heute“ (bis der Nutzer blättert). [wide] = Wochenansicht;
     * sonst gilt [narrowMode].
     */
    private data class View(
        val anchor: LocalDate? = null,
        val wide: Boolean = false,
        val narrowMode: PlannerMode = PlannerMode.DAY,
        val query: String = "",
    ) {
        val mode: PlannerMode get() = if (wide) PlannerMode.WEEK else narrowMode
    }

    private val view = MutableStateFlow(View())
    private val now = MutableStateFlow(container.clock.now())

    /** Geräte-Einstellungen der Ablage: Sortierung (W7) und zugeklappte Gruppen (AP28). */
    private data class TrayPrefs(val sort: TraySort, val collapsed: Set<String>)

    private fun build(data: DataSnapshot, today: LocalDate, v: View, instant: Instant, tray: TrayPrefs) =
        buildPlannerState(data, today, instant, container.clock.zone(), v.mode, v.anchor ?: today, v.query, tray.sort, tray.collapsed)

    private val trayPrefs = combine(container.devicePrefs.traySort, container.devicePrefs.trayCollapsed, ::TrayPrefs)

    val state: StateFlow<PlannerUiState> =
        combine(container.repository.snapshot, container.clock.today, view, now, trayPrefs, ::build)
            .stateIn(
                viewModelScope,
                SharingStarted.Eagerly,
                build(
                    container.repository.snapshot.value,
                    container.clock.today.value,
                    view.value,
                    now.value,
                    TrayPrefs(container.devicePrefs.traySort.value, container.devicePrefs.trayCollapsed.value),
                ),
            )

    private val anchor: LocalDate get() = view.value.anchor ?: container.clock.today.value

    /** Die Oberfläche meldet, ob Platz für die Wochenansicht ist (ab 840 dp). */
    fun setWide(wide: Boolean) = view.update { it.copy(wide = wide) }

    /** Umschalten zwischen Tag und 3 Tagen (schmale Ansicht). */
    fun setNarrowMode(mode: PlannerMode) {
        if (mode != PlannerMode.WEEK) view.update { it.copy(narrowMode = mode) }
    }

    fun next() = view.update { it.copy(anchor = shiftAnchor(anchor, it.mode, 1)) }

    fun previous() = view.update { it.copy(anchor = shiftAnchor(anchor, it.mode, -1)) }

    fun goToToday() = view.update { it.copy(anchor = null) }

    fun setQuery(text: String) = view.update { it.copy(query = text) }

    /** Sortierung der Ablage (W7); das Gerät merkt sie sich. */
    fun setTraySort(sort: TraySort) = container.devicePrefs.setTraySort(sort)

    /** Gruppe der Ablage auf- bzw. zuklappen (AP28); das Gerät merkt sich den Zustand. */
    fun toggleTrayGroup(key: String) {
        val prefs = container.devicePrefs
        prefs.setTrayCollapsed(toggleCollapsedKey(prefs.trayCollapsed.value, key, knownGroupKeys(container.repository.snapshot.value)))
    }

    /** Uhrzeit für die Jetzt-Linie neu lesen (die Oberfläche ruft das regelmäßig auf). */
    fun tick() {
        container.clock.refresh()
        now.value = container.clock.now()
    }

    // --- Einplanen und Ändern; alles mit Rückgängig über TaskActions ---

    /** Aufgabe ins Raster gezogen: Block ab [startMin] an [date], Länge = Restzeit bzw. Dauer/Vorgabe (W10). */
    fun dropTask(taskId: String, date: LocalDate, startMin: Int) {
        val data = container.repository.snapshot.value
        val task = data.tasks.firstOrNull { it.id == taskId && !it.deleted } ?: return
        val duration = newBlockMinutes(data, task.id, resolveSettings(data.settings).defaultBlockMin, container.clock.now())
        val (start, end) = newBlockRange(date, startMin, duration, container.clock.zone())
        viewModelScope.launch { container.taskActions.scheduleBlock(taskId, start, end) }
    }

    /** „Einplanen …“ ohne Ziehen. */
    fun schedule(taskId: String, date: LocalDate, time: LocalTime, durationMin: Int) {
        val (start, end) = dialogRange(date, time, durationMin)
        viewModelScope.launch { container.taskActions.scheduleBlock(taskId, start, end) }
    }

    /** „Verschieben …“ ohne Ziehen. */
    fun reschedule(blockId: String, date: LocalDate, time: LocalTime, durationMin: Int) {
        val (start, end) = dialogRange(date, time, durationMin)
        viewModelScope.launch { container.taskActions.moveBlock(blockId, start, end) }
    }

    private fun dialogRange(date: LocalDate, time: LocalTime, durationMin: Int): Pair<Instant, Instant> {
        val start = resolveLocal(date, time.hour * 60 + time.minute, container.clock.zone())
        return start to start.plus(Duration.ofMinutes(durationMin.coerceIn(1, MAX_BLOCK_MIN).toLong()))
    }

    /** Block gezogen: um [dayDelta] Tage und [minuteDelta] Minuten (rastet auf 15 min ein). */
    fun moveBlockBy(blockId: String, dayDelta: Int, minuteDelta: Int) {
        val block = container.repository.snapshot.value.timeBlocks.firstOrNull { it.id == blockId && !it.deleted } ?: return
        val (start, end) = movedBlockRange(block, dayDelta, minuteDelta, container.clock.zone())
        viewModelScope.launch { container.taskActions.moveBlock(blockId, start, end) }
    }

    /** Unterer Rand gezogen: Ende auf [endMin] am Tag [date] (mindestens 15 min). */
    fun resizeBlock(blockId: String, date: LocalDate, endMin: Int) {
        val block = container.repository.snapshot.value.timeBlocks.firstOrNull { it.id == blockId && !it.deleted } ?: return
        val end = resolveEnd(block.startAt, date, endMin, container.clock.zone())
        viewModelScope.launch { container.taskActions.moveBlock(blockId, block.startAt, end) }
    }

    fun removeBlock(blockId: String) {
        viewModelScope.launch { container.taskActions.removeBlock(blockId) }
    }

    /** „Aufteilen …“ (AP27, W10): Block auf [firstMin] kürzen, der Rest steht wieder in der Ablage. */
    fun splitBlock(blockId: String, firstMin: Int) {
        val data = container.repository.snapshot.value
        val block = data.timeBlocks.firstOrNull { it.id == blockId && !it.deleted } ?: return
        val task = data.tasks.firstOrNull { it.id == block.taskId && !it.deleted } ?: return
        val changes = splitBlockChanges(data, block, task, firstMin)
        if (changes.isEmpty()) return
        viewModelScope.launch { container.taskActions.splitBlock(changes) }
    }

    fun toggleComplete(taskId: String) {
        viewModelScope.launch { container.taskActions.toggleComplete(taskId) }
    }

    /** W25: check off a single block or reopen it (the task stays as it is), with Undo. */
    fun toggleBlockDone(blockId: String) {
        viewModelScope.launch { container.taskActions.toggleBlockDone(blockId) }
    }
}

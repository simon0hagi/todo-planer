package de.todoplaner.app.ui.planner

import de.todoplaner.app.MainDispatcherRule
import de.todoplaner.app.T0
import de.todoplaner.app.TestContainer
import de.todoplaner.app.domain.UndoEvent
import de.todoplaner.app.domain.UndoKind
import de.todoplaner.app.domain.isValidBlockRange
import de.todoplaner.app.task
import de.todoplaner.core.model.Record
import de.todoplaner.core.model.Settings
import de.todoplaner.core.model.TimeBlock
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime

/** Einplanen, Verschieben, Dauer, Entfernen, Erledigen – alles mit Rückgängig. Uhr: 2026-11-15 10:00 Berlin. */
class PlannerActionsTest {
    @get:Rule
    val main = MainDispatcherRule()

    private val c by lazy { TestContainer() }
    private val today = LocalDate.of(2026, 11, 15)
    private val data get() = c.repository.snapshot.value
    private val liveBlocks get() = data.timeBlocks.filter { !it.deleted }

    private fun write(vararg records: Record) = runBlocking { c.repository.write(records.toList()) }
    private fun block(id: String, taskId: String, start: String, end: String) =
        TimeBlock(id, T0, T0, taskId = taskId, startAt = Instant.parse(start), endAt = Instant.parse(end))
    private fun i(text: String): Instant = Instant.parse(text)

    private fun undoEvents(): List<UndoEvent> {
        val events = ArrayList<UndoEvent>()
        CoroutineScope(Dispatchers.Main).launch { c.undo.events.collect { events += it } }
        return events
    }

    private fun undoLast(events: List<UndoEvent>) = runBlocking {
        c.clock.advanceMillis(5)
        c.undo.undo(events.last())
    }

    // --- TaskActions ---

    @Test
    fun `block ranges must end after the start and last at most 24 hours`() {
        val start = i("2026-11-15T10:00:00Z")
        assertTrue(isValidBlockRange(start, start.plusSeconds(60)))
        assertTrue(isValidBlockRange(start, start.plus(Duration.ofHours(24))))
        assertFalse(isValidBlockRange(start, start))
        assertFalse(isValidBlockRange(start, start.minusSeconds(60)))
        assertFalse(isValidBlockRange(start, start.plus(Duration.ofHours(24)).plusMillis(1)))
    }

    @Test
    fun `scheduling refuses unknown tasks and invalid ranges`() = runBlocking {
        write(task("t"))
        val start = i("2026-11-15T10:00:00Z")
        assertNull(c.taskActions.scheduleBlock("missing", start, start.plusSeconds(3600)))
        assertNull(c.taskActions.scheduleBlock("t", start, start))
        assertTrue(liveBlocks.isEmpty())
        assertNotNull(c.taskActions.scheduleBlock("t", start, start.plusSeconds(3600)))
        assertEquals(1, liveBlocks.size)
    }

    // --- Planer: Einplanen ohne Ziehen ---

    @Test
    fun `schedule dialog creates a block in local time and undo removes it`() {
        write(task("t"))
        val events = undoEvents()
        val vm = PlannerViewModel(c)
        vm.schedule("t", today.plusDays(1), LocalTime.of(14, 30), 45)

        val b = liveBlocks.single()
        assertEquals("t", b.taskId)
        assertEquals(i("2026-11-16T13:30:00Z"), b.startAt)
        assertEquals(i("2026-11-16T14:15:00Z"), b.endAt)
        assertEquals(UndoKind.BLOCK_SCHEDULED, events.single().kind)

        undoLast(events)
        assertTrue(liveBlocks.isEmpty())
        assertTrue(data.timeBlocks.single().deleted)
    }

    @Test
    fun `a task can be scheduled several times`() {
        write(task("t"))
        val vm = PlannerViewModel(c)
        vm.schedule("t", today, LocalTime.of(9, 0), 30)
        vm.schedule("t", today, LocalTime.of(15, 0), 30)
        assertEquals(2, liveBlocks.count { it.taskId == "t" })
        assertEquals(2, vm.state.value.blocks.size)
    }

    @Test
    fun `scheduling in the spring gap takes the later time`() {
        write(task("t"))
        val vm = PlannerViewModel(c)
        vm.schedule("t", LocalDate.of(2026, 3, 29), LocalTime.of(2, 15), 60)
        assertEquals(i("2026-03-29T01:15:00Z"), liveBlocks.single().startAt)
        assertEquals(i("2026-03-29T02:15:00Z"), liveBlocks.single().endAt)
    }

    @Test
    fun `move dialog changes start and duration, undo restores the old block`() {
        write(task("t"), block("b", "t", "2026-11-15T13:00:00Z", "2026-11-15T14:00:00Z"))
        val events = undoEvents()
        val vm = PlannerViewModel(c)
        vm.reschedule("b", today.plusDays(2), LocalTime.of(8, 15), 90)

        val moved = liveBlocks.single()
        assertEquals("b", moved.id)
        assertEquals(i("2026-11-17T07:15:00Z"), moved.startAt)
        assertEquals(i("2026-11-17T08:45:00Z"), moved.endAt)
        assertEquals(UndoKind.BLOCK_MOVED, events.single().kind)

        undoLast(events)
        assertEquals(i("2026-11-15T13:00:00Z"), liveBlocks.single().startAt)
        assertEquals(i("2026-11-15T14:00:00Z"), liveBlocks.single().endAt)
    }

    @Test
    fun `moving to the same place writes nothing`() {
        write(task("t"), block("b", "t", "2026-11-15T13:00:00Z", "2026-11-15T14:00:00Z"))
        val events = undoEvents()
        val vm = PlannerViewModel(c)
        vm.reschedule("b", today, LocalTime.of(14, 0), 60)
        vm.moveBlockBy("b", 0, 0)
        assertTrue(events.isEmpty())
    }

    @Test
    fun `removing a block keeps the task and undo brings the block back`() {
        write(task("t"), block("b", "t", "2026-11-15T13:00:00Z", "2026-11-15T14:00:00Z"))
        val events = undoEvents()
        val vm = PlannerViewModel(c)
        vm.removeBlock("b")
        assertTrue(liveBlocks.isEmpty())
        assertFalse(data.tasks.single().deleted)
        assertTrue(vm.state.value.blocks.isEmpty())
        assertEquals(UndoKind.BLOCK_REMOVED, events.single().kind)

        undoLast(events)
        assertEquals("b", liveBlocks.single().id)
        assertEquals(1, vm.state.value.blocks.size)
    }

    @Test
    fun `splitting shortens the block, sets the duration and the rest returns to the tray, undo restores`() {
        write(task("t"), block("b", "t", "2026-11-15T13:00:00Z", "2026-11-15T14:00:00Z"))
        val events = undoEvents()
        val vm = PlannerViewModel(c)
        assertTrue(vm.state.value.candidates.isEmpty())
        vm.splitBlock("b", 45)

        assertEquals(i("2026-11-15T13:45:00Z"), liveBlocks.single().endAt)
        assertEquals(60, data.tasks.single().durationMin)
        assertEquals(UndoKind.BLOCK_SPLIT, events.single().kind)
        val row = vm.state.value.candidates.single()
        assertEquals("t", row.taskId)
        assertEquals(15, row.remainingMin)

        undoLast(events)
        assertEquals(i("2026-11-15T14:00:00Z"), liveBlocks.single().endAt)
        assertNull(data.tasks.single().durationMin)
        assertTrue(vm.state.value.candidates.isEmpty())
    }

    @Test
    fun `splitting refuses lengths that are not allowed`() {
        write(task("t"), block("b", "t", "2026-11-15T13:00:00Z", "2026-11-15T13:15:00Z"))
        val events = undoEvents()
        val vm = PlannerViewModel(c)
        vm.splitBlock("b", 15)
        vm.splitBlock("missing", 15)
        assertTrue(events.isEmpty())
    }

    @Test
    fun `dropping a task with duration uses the remaining time`() {
        write(task("t").copy(durationMin = 150), block("b", "t", "2026-11-15T13:00:00Z", "2026-11-15T14:00:00Z"))
        val vm = PlannerViewModel(c)
        vm.dropTask("t", today, 9 * 60)
        val added = liveBlocks.single { it.id != "b" }
        assertEquals(Duration.ofMinutes(90), Duration.between(added.startAt, added.endAt))
        assertTrue(vm.state.value.candidates.none { it.taskId == "t" })
    }

    @Test
    fun `completing from a block dims it and undo reopens the task`() {
        write(task("t"), block("b", "t", "2026-11-15T13:00:00Z", "2026-11-15T14:00:00Z"))
        val events = undoEvents()
        val vm = PlannerViewModel(c)
        vm.toggleComplete("t")
        assertNotNull(data.tasks.single().completedAt)
        assertTrue(vm.state.value.blocks.single().completed)
        assertEquals(UndoKind.COMPLETED, events.single().kind)

        undoLast(events)
        assertNull(data.tasks.single().completedAt)
        assertFalse(vm.state.value.blocks.single().completed)
    }

    @Test
    fun `the ring of a tray row completes the task with undo (W21)`() {
        write(task("t", title = "Steuer"))
        val events = undoEvents()
        val vm = PlannerViewModel(c)
        assertTrue(vm.state.value.candidates.any { it.taskId == "t" })

        vm.toggleComplete("t")
        assertNotNull(data.tasks.single().completedAt)
        assertTrue(vm.state.value.candidates.none { it.taskId == "t" })
        assertEquals(UndoKind.COMPLETED, events.single().kind)

        undoLast(events)
        assertNull(data.tasks.single().completedAt)
        assertTrue(vm.state.value.candidates.any { it.taskId == "t" })
    }

    // --- Planer: Ergebnisse des Ziehens ---

    @Test
    fun `dropping a task uses its duration, otherwise the default block length`() {
        write(task("a").copy(durationMin = 25), task("b"), Settings(T0, T0, defaultBlockMin = 45))
        val vm = PlannerViewModel(c)
        // AP32: dropped after "now" (10:00), otherwise the past blocks would make the tasks missed (W24).
        vm.dropTask("a", today, 12 * 60)
        vm.dropTask("b", today, 13 * 60 + 15)
        val byTask = liveBlocks.associateBy { it.taskId }
        assertEquals(i("2026-11-15T11:00:00Z"), byTask.getValue("a").startAt)
        assertEquals(i("2026-11-15T11:25:00Z"), byTask.getValue("a").endAt)
        assertEquals(i("2026-11-15T12:15:00Z"), byTask.getValue("b").startAt)
        assertEquals(i("2026-11-15T13:00:00Z"), byTask.getValue("b").endAt)
        // Die eingeplanten Aufgaben verschwinden aus der Liste zum Einplanen.
        assertTrue(vm.state.value.candidates.none { it.taskId == "a" || it.taskId == "b" })
    }

    @Test
    fun `dragging a block moves it to another day and keeps its duration`() {
        write(task("t"), block("b", "t", "2026-11-15T13:00:00Z", "2026-11-15T14:30:00Z"))
        val vm = PlannerViewModel(c)
        vm.moveBlockBy("b", dayDelta = 1, minuteDelta = -75)
        val moved = liveBlocks.single()
        // 14:00 -> morgen 12:45, weiterhin 90 min.
        assertEquals(i("2026-11-16T11:45:00Z"), moved.startAt)
        assertEquals(i("2026-11-16T13:15:00Z"), moved.endAt)
    }

    @Test
    fun `dragging the lower edge changes the duration, at least 15 minutes`() {
        write(task("t"), block("b", "t", "2026-11-15T13:00:00Z", "2026-11-15T14:00:00Z"))
        val vm = PlannerViewModel(c)
        vm.resizeBlock("b", today, 16 * 60 + 30)
        assertEquals(i("2026-11-15T15:30:00Z"), liveBlocks.single().endAt)
        vm.resizeBlock("b", today, 14 * 60)
        assertEquals(i("2026-11-15T13:15:00Z"), liveBlocks.single().endAt)
        assertEquals(i("2026-11-15T13:00:00Z"), liveBlocks.single().startAt)
    }

    @Test
    fun `dragging the lower edge of a block over midnight changes its end on the next day`() {
        write(task("t"), block("b", "t", "2026-11-15T22:00:00Z", "2026-11-16T00:00:00Z"))
        val vm = PlannerViewModel(c)
        vm.resizeBlock("b", today.plusDays(1), 3 * 60)
        assertEquals(i("2026-11-16T02:00:00Z"), liveBlocks.single().endAt)
    }

    @Test
    fun `actions on vanished blocks or tasks do nothing`() {
        val events = undoEvents()
        val vm = PlannerViewModel(c)
        vm.dropTask("missing", today, 600)
        vm.moveBlockBy("missing", 1, 0)
        vm.resizeBlock("missing", today, 700)
        vm.removeBlock("missing")
        vm.reschedule("missing", today, LocalTime.NOON, 30)
        assertTrue(events.isEmpty())
        assertTrue(data.timeBlocks.isEmpty())
    }
}

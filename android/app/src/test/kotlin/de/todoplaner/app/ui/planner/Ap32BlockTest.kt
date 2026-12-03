package de.todoplaner.app.ui.planner

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import de.todoplaner.app.BERLIN
import de.todoplaner.app.MainDispatcherRule
import de.todoplaner.app.T0
import de.todoplaner.app.TestContainer
import de.todoplaner.app.domain.UndoEvent
import de.todoplaner.app.domain.UndoKind
import de.todoplaner.app.domain.planner.BlockSegment
import de.todoplaner.app.domain.planner.PlannerGeometry
import de.todoplaner.app.domain.planner.PlannerMode
import de.todoplaner.app.domain.planner.blockLayout
import de.todoplaner.app.project
import de.todoplaner.app.section
import de.todoplaner.app.task
import de.todoplaner.core.model.Record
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
import java.time.Instant
import java.time.LocalDate

/**
 * AP32: checking off a single block (W25) and the origin of a block (W27) without a device.
 * Clock of [TestContainer]: 2026-11-15 10:00 Berlin.
 */
class Ap32BlockTest {
    @get:Rule
    val main = MainDispatcherRule()

    private val c by lazy { TestContainer() }
    private val today = LocalDate.of(2026, 11, 15)
    private val data get() = c.repository.snapshot.value
    private fun stored(id: String) = data.timeBlocks.single { it.id == id }

    private fun write(vararg records: Record) = runBlocking { c.repository.write(records.toList()) }
    private fun block(id: String, taskId: String, start: String, end: String) =
        TimeBlock(id, T0, T0, taskId = taskId, startAt = Instant.parse(start), endAt = Instant.parse(end))

    private fun undoEvents(): List<UndoEvent> {
        val events = ArrayList<UndoEvent>()
        CoroutineScope(Dispatchers.Main).launch { c.undo.events.collect { events += it } }
        return events
    }

    private fun state() = buildPlannerState(data, today, c.clock.now(), BERLIN, PlannerMode.DAY, today, "")

    // --- W25: check off a block ---

    @Test
    fun `checking off sets doneAt with Undo, a second toggle reopens, the task stays open`() = runBlocking {
        write(task("t"), block("b", "t", "2026-11-15T12:00:00Z", "2026-11-15T13:00:00Z"))
        val events = undoEvents()

        c.taskActions.toggleBlockDone("b")
        assertEquals(c.clock.now(), stored("b").doneAt)
        assertEquals(UndoKind.BLOCK_DONE, events.last().kind)
        // The only block of the task is checked off: the task is not completed.
        assertNull(data.tasks.single().completedAt)
        assertTrue(state().blocks.single().done)

        c.clock.advanceMillis(5)
        c.undo.undo(events.last())
        assertNull(stored("b").doneAt)

        c.taskActions.toggleBlockDone("b")
        assertNotNull(stored("b").doneAt)
        c.clock.advanceMillis(5)
        c.taskActions.toggleBlockDone("b")
        assertNull(stored("b").doneAt)
        assertEquals(UndoKind.BLOCK_REOPENED, events.last().kind)
        c.clock.advanceMillis(5)
        c.undo.undo(events.last())
        assertNotNull("Undo of reopening checks off again", stored("b").doneAt)
        assertNull(data.tasks.single().completedAt)
    }

    @Test
    fun `past, running and future blocks can be checked off`() = runBlocking {
        write(
            task("t"),
            block("past", "t", "2026-11-14T08:00:00Z", "2026-11-14T09:00:00Z"),
            block("running", "t", "2026-11-15T08:30:00Z", "2026-11-15T09:30:00Z"),
            block("future", "t", "2026-11-16T08:00:00Z", "2026-11-16T09:00:00Z"),
        )
        listOf("past", "running", "future").forEach { c.taskActions.toggleBlockDone(it) }
        assertTrue(data.timeBlocks.all { it.doneAt != null })
    }

    @Test
    fun `completing or reopening the task does not change doneAt`() = runBlocking {
        write(task("t"), block("b", "t", "2026-11-15T12:00:00Z", "2026-11-15T13:00:00Z"))
        c.taskActions.toggleBlockDone("b")
        val doneAt = stored("b").doneAt
        c.clock.advanceMillis(5)
        c.taskActions.toggleComplete("t")
        assertNotNull(data.tasks.single().completedAt)
        assertEquals(doneAt, stored("b").doneAt)
        c.clock.advanceMillis(5)
        c.taskActions.toggleComplete("t")
        assertNull(data.tasks.single().completedAt)
        assertEquals(doneAt, stored("b").doneAt)
    }

    @Test
    fun `the view model toggles the block`() {
        write(task("t"), block("b", "t", "2026-11-15T12:00:00Z", "2026-11-15T13:00:00Z"))
        val vm = PlannerViewModel(c)
        vm.toggleBlockDone("b")
        assertTrue(vm.state.value.blocks.single().done)
        vm.toggleBlockDone("b")
        assertFalse(vm.state.value.blocks.single().done)
    }

    // --- W25: circle and lines ---

    @Test
    fun `a block that is too short shows no circle`() {
        // 30 min = 32 dp: below the 40 dp touch target.
        assertFalse(blockLayout(32f, 200f, completed = false).showCircle)
        assertTrue(blockLayout(48f, 200f, completed = false).showCircle)
        // Too narrow for the touch target next to the bar.
        assertFalse(blockLayout(64f, 40f, completed = false).showCircle)
        // Blocks of completed tasks never get the circle.
        assertFalse(blockLayout(64f, 200f, completed = true).showCircle)
    }

    @Test
    fun `a short block drops the origin line first, then the time line`() {
        val tall = blockLayout(96f, 200f, completed = false)
        assertEquals(2, tall.titleLines)
        assertTrue(tall.showTime && tall.showOrigin)
        val hour = blockLayout(64f, 200f, completed = false)
        assertEquals(1, hour.titleLines)
        assertTrue(hour.showTime && hour.showOrigin)
        val threeQuarters = blockLayout(48f, 200f, completed = false)
        assertTrue(threeQuarters.showTime)
        assertFalse(threeQuarters.showOrigin)
        val half = blockLayout(32f, 200f, completed = false)
        assertFalse(half.showTime || half.showOrigin)
        assertEquals(1, half.titleLines)
    }

    @Test
    fun `pressing the circle does not start a drag`() {
        val geometry = PlannerGeometry(
            startHour = 6, hourHeight = 60f, gutter = 40f, dayWidth = 100f, dayCount = 1, minBlockHeight = 16f, handleHeight = 12f,
        )
        val b = BlockUi(
            segment = BlockSegment(block("b", "t", "2026-11-15T08:00:00Z", "2026-11-15T09:00:00Z"), 0, 540, 600, true, true),
            title = "x", priority = 4, completed = false, blockStartMin = 540, blockDurationMin = 60,
        )
        val drag = PlannerDragState().apply {
            this.geometry = geometry
            blocks = listOf(b)
            gridBounds = Rect(0f, 100f, 140f, 600f)
        }
        // Block 9:00–10:00 lies at y 280–340 (root), x 40–140.
        assertNotNull(drag.hit(Offset(50f, 290f)))
        drag.circleBounds[b.key] = Rect(44f, 280f, 84f, 320f)
        assertNull(drag.hit(Offset(50f, 290f)))
        // Outside the circle the block still lifts.
        assertTrue(drag.hit(Offset(120f, 300f))?.source is DragSource.Move)
    }

    // --- W27: origin ---

    private fun seedOrigin() = write(
        project("p1", name = "Work"),
        project("p2", name = "Home"),
        section("Planning", "p1"),
        task("a", projectId = "p1", sectionId = "Planning"),
        task("b", projectId = "p1"),
        task("c"),
        task("s", projectId = "p2", parentId = "a"),
        block("ba", "a", "2026-11-15T10:00:00Z", "2026-11-15T11:00:00Z"),
        block("bb", "b", "2026-11-15T11:00:00Z", "2026-11-15T12:00:00Z"),
        block("bc", "c", "2026-11-15T12:00:00Z", "2026-11-15T13:00:00Z"),
        block("bs", "s", "2026-11-15T13:00:00Z", "2026-11-15T14:00:00Z"),
    )

    private fun originOf(blockId: String) = state().blocks.single { it.blockId == blockId }.origin

    @Test
    fun `origin - project and section, project without section, Inbox`() {
        seedOrigin()
        assertEquals("Work · Planning", originOf("ba").label)
        assertEquals("teal", originOf("ba").color)
        assertEquals("Work", originOf("bb").label)
        assertTrue(originOf("bc").inbox)
        assertNull(originOf("bc").label)
        // A subtask shows the project of its own record, like the tray.
        assertEquals("Home", originOf("bs").label)
    }

    @Test
    fun `moving or renaming updates the origin at once`() {
        seedOrigin()
        write(data.tasks.single { it.id == "a" }.copy(projectId = "p2", sectionId = null))
        assertEquals("Home", originOf("ba").label)
        write(data.projects.single { it.id == "p2" }.copy(name = "House"))
        assertEquals("House", originOf("ba").label)
        // A deleted project counts as Inbox, a section of another project is ignored.
        write(data.tasks.single { it.id == "b" }.copy(sectionId = "Planning", projectId = "p2"))
        assertEquals("House", originOf("bb").label)
        write(data.projects.single { it.id == "p2" }.copy(deleted = true))
        assertTrue(originOf("bb").inbox)
    }
}

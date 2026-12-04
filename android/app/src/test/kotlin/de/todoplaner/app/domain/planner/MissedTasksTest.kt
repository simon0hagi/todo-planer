package de.todoplaner.app.domain.planner

import de.todoplaner.app.BERLIN
import de.todoplaner.app.T0
import de.todoplaner.app.task
import de.todoplaner.app.ui.format.DateWords
import de.todoplaner.app.ui.planner.formatMissed
import de.todoplaner.app.ui.planner.formatMissedSpoken
import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.model.Task
import de.todoplaner.core.model.TimeBlock
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.util.Locale

/** W24 (UI-GUIDE “Requirements for AP32”): missed tasks come back into the planner tray. */
class MissedTasksTest {
    private val today = LocalDate.of(2026, 11, 16) // Monday
    private val now = Instant.parse("2026-11-16T13:00:00Z") // 14:00 in Berlin

    private fun block(id: String, start: String, end: String, taskId: String = "t", deleted: Boolean = false, doneAt: Instant? = null) =
        TimeBlock(
            id = id, createdAt = T0, updatedAt = T0, deleted = deleted, taskId = taskId,
            startAt = Instant.parse(start), endAt = Instant.parse(end), doneAt = doneAt,
        )

    private fun data(vararg blocks: TimeBlock, tasks: List<Task> = listOf(task("t"))) = DataSnapshot(tasks = tasks, timeBlocks = blocks.toList())

    private fun candidates(d: DataSnapshot, days: List<LocalDate> = listOf(today), query: String = "") =
        planningCandidates(d, today, days, BERLIN, query = query, now = now)

    // Yesterday 09:00–10:00 local.
    private val past = block("p", "2026-11-15T08:00:00Z", "2026-11-15T09:00:00Z")

    @Test
    fun `missed without duration is in the tray although it has a block`() {
        // Without W24 a task without duration and a block on a displayed day stays out.
        val d = data(block("p", "2026-11-16T08:00:00Z", "2026-11-16T09:00:00Z"))
        assertTrue(planningCandidates(d, today, listOf(today), BERLIN).isEmpty())
        val list = candidates(d)
        assertEquals(listOf("t"), list.map { it.task.id })
        assertEquals("p", list.single().missed?.id)
    }

    @Test
    fun `missed with duration keeps its remaining time`() {
        val d = data(past, tasks = listOf(task("t").copy(durationMin = 180)))
        val c = candidates(d).single()
        assertEquals("p", c.missed?.id)
        assertEquals(120, c.remainingMin)
        assertEquals(120, newBlockMinutes(d, "t", 45, now))
    }

    @Test
    fun `remaining time 0 and still missed`() {
        val d = data(past, tasks = listOf(task("t").copy(durationMin = 60)))
        assertTrue("not in the tray without now", planningCandidates(d, today, listOf(today), BERLIN).isEmpty())
        val c = candidates(d).single()
        assertEquals(0, c.remainingMin)
        assertEquals("p", c.missed?.id)
        // The new block gets the length of the missed block.
        assertEquals(60, newBlockMinutes(d, "t", 45, now))
    }

    @Test
    fun `length of the new block - remaining time first, else the last missed block`() {
        val early = block("a", "2026-11-14T08:00:00Z", "2026-11-14T08:30:00Z")
        val late = block("b", "2026-11-15T08:00:00Z", "2026-11-15T09:45:00Z")
        assertEquals(105, newBlockMinutes(data(early, late), "t", 45, now))
        assertEquals(105, newBlockMinutes(data(early, late, tasks = listOf(task("t").copy(durationMin = 30))), "t", 45, now))
        assertEquals(15, newBlockMinutes(data(early, late, tasks = listOf(task("t").copy(durationMin = 150))), "t", 45, now))
        // Without now (or not missed) as before: the default.
        assertEquals(45, newBlockMinutes(data(early, late), "t", 45))
    }

    @Test
    fun `a running block does not count as over`() {
        val running = block("r", "2026-11-16T12:30:00Z", "2026-11-16T13:30:00Z")
        assertNull(missedBlock(data(past, running), "t", now))
        assertNull(missedBlock(data(running), "t", now))
    }

    @Test
    fun `past plus future block is not missed`() {
        val future = block("f", "2026-11-17T08:00:00Z", "2026-11-17T09:00:00Z")
        assertNull(missedBlock(data(past, future), "t", now))
        assertTrue(candidates(data(past, future), days = listOf(today.plusDays(1))).isEmpty())
    }

    @Test
    fun `deleted blocks do not count`() {
        assertNull(missedBlock(data(block("p", "2026-11-15T08:00:00Z", "2026-11-15T09:00:00Z", deleted = true)), "t", now))
        // A deleted future block does not keep the task from being missed.
        val deletedFuture = block("f", "2026-11-17T08:00:00Z", "2026-11-17T09:00:00Z", deleted = true)
        assertEquals("p", missedBlock(data(past, deletedFuture), "t", now)?.id)
    }

    @Test
    fun `edge case endAt equal to now is missed`() {
        val endsNow = block("n", "2026-11-16T12:00:00Z", "2026-11-16T13:00:00Z")
        assertEquals("n", missedBlock(data(endsNow), "t", now)?.id)
        assertNull(missedBlock(data(endsNow), "t", now.minusMillis(1)))
    }

    @Test
    fun `checked-off blocks - all checked off is not missed, one of two names the open one`() {
        val doneA = block("a", "2026-11-14T08:00:00Z", "2026-11-14T09:00:00Z", doneAt = now)
        val doneB = block("b", "2026-11-15T08:00:00Z", "2026-11-15T09:00:00Z", doneAt = now)
        assertNull(missedBlock(data(doneA, doneB), "t", now))
        assertTrue(candidates(data(doneA, doneB), days = listOf(LocalDate.of(2026, 11, 14))).isEmpty())

        // b (checked off) ends later, but the hint names the open a.
        val openA = doneA.copy(doneAt = null)
        assertEquals("a", missedBlock(data(openA, doneB), "t", now)?.id)
        assertEquals("a", candidates(data(openA, doneB)).single().missed?.id)
    }

    @Test
    fun `the block that ends last is named`() {
        val a = block("a", "2026-11-14T08:00:00Z", "2026-11-14T09:00:00Z")
        val b = block("b", "2026-11-15T07:00:00Z", "2026-11-15T10:00:00Z")
        val c = block("c", "2026-11-15T08:00:00Z", "2026-11-15T09:00:00Z")
        assertEquals("b", missedBlock(data(a, b, c), "t", now)?.id)
    }

    @Test
    fun `only own blocks count, also for parent tasks`() {
        val tasks = listOf(task("m"), task("s", parentId = "m"))
        val onSub = block("x", "2026-11-15T08:00:00Z", "2026-11-15T09:00:00Z", taskId = "s")
        val d = data(onSub, tasks = tasks)
        val list = candidates(d)
        assertNull(list.first { it.task.id == "m" }.missed)
        assertEquals("x", list.first { it.task.id == "s" }.missed?.id)
        // A future block of the subtask does not help the parent, and vice versa.
        val onParent = block("y", "2026-11-15T10:00:00Z", "2026-11-15T11:00:00Z", taskId = "m")
        val futureSub = block("z", "2026-11-17T08:00:00Z", "2026-11-17T09:00:00Z", taskId = "s")
        assertEquals("y", missedBlock(data(onParent, futureSub, tasks = tasks), "m", now)?.id)
    }

    @Test
    fun `completed tasks never appear`() {
        val d = data(past, tasks = listOf(task("t", completedAt = T0)))
        assertTrue(candidates(d).isEmpty())
        assertTrue(candidates(d, query = "t").isEmpty())
    }

    @Test
    fun `the search shows the hint too`() {
        val d = data(past, tasks = listOf(task("t", title = "Report")))
        assertEquals("p", candidates(d, query = "rep").single().missed?.id)
    }

    @Test
    fun `after scheduling a new block the task is no longer missed`() {
        val future = block("new", "2026-11-16T14:00:00Z", "2026-11-16T15:00:00Z")
        val d = data(past, future, tasks = listOf(task("t").copy(durationMin = 60)))
        assertTrue(candidates(d).isEmpty())
    }

    // --- Text of the hint ---

    private val de = DateWords("Heute", "Morgen", "Gestern", Locale.GERMANY)
    private val en = DateWords("Today", "Tomorrow", "Yesterday", Locale.UK)

    @Test
    fun `hint text in German`() {
        val nine = LocalTime.of(9, 30)
        assertEquals("verpasst: Heute 14:00", formatMissed(today, LocalTime.of(14, 0), today, de, "verpasst: %1\$s"))
        assertEquals("verpasst: Gestern 09:30", formatMissed(today.minusDays(1), nine, today, de, "verpasst: %1\$s"))
        assertEquals("verpasst: Mi., 11. Nov. 09:30", formatMissed(LocalDate.of(2026, 11, 11), nine, today, de, "verpasst: %1\$s"))
        assertEquals(
            "verpasst am Montag, 16. November, 14:00",
            formatMissedSpoken(today, LocalTime.of(14, 0), today, Locale.GERMANY, "verpasst am %1\$s, %2\$s"),
        )
    }

    @Test
    fun `hint text in English`() {
        assertEquals("missed: Today 14:00", formatMissed(today, LocalTime.of(14, 0), today, en, "missed: %1\$s"))
        assertEquals("missed: Yesterday 09:30", formatMissed(today.minusDays(1), LocalTime.of(9, 30), today, en, "missed: %1\$s"))
        assertEquals(
            "missed on Monday 16 November, 14:00",
            formatMissedSpoken(today, LocalTime.of(14, 0), today, Locale.UK, "missed on %1\$s, %2\$s"),
        )
        assertFalse(formatMissed(today, LocalTime.of(14, 0), today, en, "missed: %1\$s").contains("verpasst"))
    }
}

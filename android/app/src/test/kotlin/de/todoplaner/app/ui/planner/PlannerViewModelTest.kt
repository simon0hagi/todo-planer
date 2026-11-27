package de.todoplaner.app.ui.planner

import de.todoplaner.app.MainDispatcherRule
import de.todoplaner.app.T0
import de.todoplaner.app.TestContainer
import de.todoplaner.app.domain.planner.PlannerMode
import de.todoplaner.app.domain.planner.TraySort
import de.todoplaner.app.project
import de.todoplaner.app.section
import de.todoplaner.app.task
import de.todoplaner.core.logic.DayLoad
import de.todoplaner.core.model.Record
import de.todoplaner.core.model.Settings
import de.todoplaner.core.model.TimeBlock
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime

/** Anzeige des Planers; Uhr: Sonntag, 2026-11-15, 10:00 in Berlin. */
class PlannerViewModelTest {
    @get:Rule
    val main = MainDispatcherRule()

    private val c by lazy { TestContainer() }
    private val today = LocalDate.of(2026, 11, 15)

    private fun write(vararg records: Record) = runBlocking { c.repository.write(records.toList()) }
    private fun block(id: String, taskId: String, start: String, end: String) =
        TimeBlock(id, T0, T0, taskId = taskId, startAt = Instant.parse(start), endAt = Instant.parse(end))
    private fun settings(weekStart: Int? = null, plannerStartHour: Int? = null, defaultBlockMin: Int? = null) =
        Settings(T0, T0, weekStart = weekStart, plannerStartHour = plannerStartHour, defaultBlockMin = defaultBlockMin)

    private val PlannerViewModel.s get() = state.value

    @Test
    fun `opens on today in day view with now and the settings defaults`() {
        val vm = PlannerViewModel(c)
        assertEquals(PlannerMode.DAY, vm.s.mode)
        assertEquals(listOf(today), vm.s.days)
        assertEquals(0, vm.s.todayIndex)
        assertEquals(10 * 60, vm.s.nowMinute)
        assertEquals(6, vm.s.startHour)
        assertEquals(60, vm.s.defaultBlockMin)
        assertTrue(vm.s.blocks.isEmpty())
    }

    @Test
    fun `paging moves a day, the three-day view by one day (W22), and today returns`() {
        val vm = PlannerViewModel(c)
        vm.next()
        assertEquals(listOf(today.plusDays(1)), vm.s.days)
        assertNull(vm.s.todayIndex)
        vm.setNarrowMode(PlannerMode.THREE_DAYS)
        assertEquals((1L..3L).map { today.plusDays(it) }, vm.s.days)
        vm.next()
        assertEquals(today.plusDays(2), vm.s.days.first())
        vm.previous()
        vm.previous()
        assertEquals(today, vm.s.days.first())
        vm.previous()
        assertEquals(listOf(today.minusDays(1), today, today.plusDays(1)), vm.s.days)
        vm.goToToday()
        assertEquals(listOf(today, today.plusDays(1), today.plusDays(2)), vm.s.days)
        // Woche ist in der schmalen Ansicht nicht wählbar.
        vm.setNarrowMode(PlannerMode.WEEK)
        assertEquals(PlannerMode.THREE_DAYS, vm.s.mode)
    }

    @Test
    fun `wide layout shows the week from the configured week start`() {
        val vm = PlannerViewModel(c)
        vm.setWide(true)
        assertEquals(PlannerMode.WEEK, vm.s.mode)
        // Sonntag, 15.11. -> Woche ab Montag, 9.11.
        assertEquals(LocalDate.of(2026, 11, 9), vm.s.days.first())
        assertEquals(7, vm.s.days.size)
        assertEquals(6, vm.s.todayIndex)

        write(settings(weekStart = 7))
        assertEquals(today, vm.s.days.first())
        assertEquals(0, vm.s.todayIndex)

        vm.next()
        assertEquals(today.plusDays(7), vm.s.days.first())
        vm.setWide(false)
        assertEquals(PlannerMode.DAY, vm.s.mode)
    }

    @Test
    fun `blocks show title, priority, completion and skip deleted tasks`() {
        write(
            task("a", title = "Bericht", priority = 1),
            task("done", completedAt = T0),
            task("gone").copy(deleted = true),
            block("b1", "a", "2026-11-15T13:00:00Z", "2026-11-15T14:30:00Z"),
            block("b2", "done", "2026-11-15T08:00:00Z", "2026-11-15T09:00:00Z"),
            block("b3", "gone", "2026-11-15T10:00:00Z", "2026-11-15T11:00:00Z"),
            block("b4", "missing", "2026-11-15T10:00:00Z", "2026-11-15T11:00:00Z"),
        )
        val vm = PlannerViewModel(c)
        val blocks = vm.s.blocks.associateBy { it.blockId }
        assertEquals(setOf("b1", "b2"), blocks.keys)
        val b1 = blocks.getValue("b1")
        assertEquals("Bericht", b1.title)
        assertEquals(1, b1.priority)
        assertEquals(14 * 60, b1.segment.startMin)
        assertEquals(15 * 60 + 30, b1.segment.endMin)
        assertEquals(90, b1.blockDurationMin)
        assertFalse(b1.completed)
        assertTrue(blocks.getValue("b2").completed)
    }

    @Test
    fun `a task can have several blocks and overlapping blocks share the width`() {
        write(
            task("a"),
            task("b"),
            block("a1", "a", "2026-11-15T08:00:00Z", "2026-11-15T09:00:00Z"),
            block("a2", "a", "2026-11-15T15:00:00Z", "2026-11-15T16:00:00Z"),
            block("b1", "b", "2026-11-15T08:30:00Z", "2026-11-15T09:30:00Z"),
        )
        val vm = PlannerViewModel(c)
        val blocks = vm.s.blocks.associateBy { it.blockId }
        assertEquals(3, blocks.size)
        assertEquals(2, blocks.getValue("a1").segment.columnCount)
        assertEquals(2, blocks.getValue("b1").segment.columnCount)
        assertEquals(1, blocks.getValue("b1").segment.column)
        assertEquals(1, blocks.getValue("a2").segment.columnCount)
    }

    @Test
    fun `a block over midnight appears on both days`() {
        write(task("night"), block("n", "night", "2026-11-15T22:00:00Z", "2026-11-16T01:00:00Z"))
        val vm = PlannerViewModel(c)
        vm.setNarrowMode(PlannerMode.THREE_DAYS)
        val segments = vm.s.blocks.map { it.segment }
        assertEquals(2, segments.size)
        assertEquals(listOf(0, 1), segments.map { it.dayIndex })
        assertEquals(23 * 60, segments[0].startMin)
        assertEquals(24 * 60, segments[0].endMin)
        assertFalse(segments[0].endsHere)
        assertEquals(0, segments[1].startMin)
        assertEquals(2 * 60, segments[1].endMin)
        assertFalse(segments[1].startsHere)
        // Beide Teile kennen Beginn und Dauer des ganzen Blocks.
        assertTrue(vm.s.blocks.all { it.blockStartMin == 23 * 60 && it.blockDurationMin == 180 })
        assertEquals(2, vm.s.blocks.map { it.key }.toSet().size)
    }

    @Test
    fun `deadlines with time become lines, without time header marks`() {
        write(
            task("timed", deadline = today).copy(deadlineTime = LocalTime.of(16, 30)),
            task("allday", deadline = today),
            task("closed", deadline = today, completedAt = T0),
            task("later", deadline = today.plusDays(1)),
        )
        val vm = PlannerViewModel(c)
        assertEquals(listOf("timed"), vm.s.timedDeadlines.map { it.taskId })
        assertEquals(16 * 60 + 30, vm.s.timedDeadlines.single().minute)
        assertEquals(listOf(listOf("allday")), vm.s.dayDeadlines.map { day -> day.map { it.taskId } })

        vm.setNarrowMode(PlannerMode.THREE_DAYS)
        assertEquals(listOf(listOf("allday"), listOf("later"), emptyList()), vm.s.dayDeadlines.map { day -> day.map { it.taskId } })
    }

    @Test
    fun `each shown day has its load and the warning follows the capacity`() {
        write(
            Settings(T0, T0, dailyCapacityMin = 120),
            task("a"),
            block("b1", "a", "2026-11-15T08:00:00Z", "2026-11-15T09:30:00Z"),
        )
        val vm = PlannerViewModel(c)
        assertEquals(DayLoad(90, 120, false), vm.s.dayLoads.single())
        write(block("b2", "a", "2026-11-15T10:00:00Z", "2026-11-15T11:00:00Z"))
        assertEquals(DayLoad(150, 120, true), vm.s.dayLoads.single())
        vm.setNarrowMode(PlannerMode.THREE_DAYS)
        assertEquals(3, vm.s.dayLoads.size)
        write(Settings(T0, T0, dailyCapacityMin = 0))
        assertEquals(DayLoad(150, 0, false), vm.s.dayLoads.first())
        assertEquals("2 h 30", formatLoad(150))
        assertEquals("45 min", formatLoad(45))
        assertEquals("2 h", formatLoad(120))
    }

    @Test
    fun `the grid starts at plannerStartHour, earlier when something would be cut off`() {
        write(settings(plannerStartHour = 8))
        val vm = PlannerViewModel(c)
        assertEquals(8, vm.s.startHour)
        write(task("early"), block("e", "early", "2026-11-15T05:30:00Z", "2026-11-15T06:00:00Z"))
        assertEquals(6, vm.s.startHour)
    }

    @Test
    fun `tray lists all open tasks without a block on the shown days, with folder`() {
        write(
            project("p"),
            task("late", deadline = today.minusDays(1), projectId = "p"),
            task("now", deadline = today, projectId = "p"),
            task("inbox"),
            task("planned"),
            task("elsewhere", projectId = "p"),
            task("tomorrow", deadline = today.plusDays(1), projectId = "p"),
            task("done", completedAt = T0),
            block("pb", "planned", "2026-11-15T12:00:00Z", "2026-11-15T13:00:00Z"),
        )
        val vm = PlannerViewModel(c)
        assertEquals(listOf("late", "now", "tomorrow", "inbox", "elsewhere"), vm.s.candidates.map { it.taskId })
        assertEquals(listOf("p", "p", "p", null, "p"), vm.s.candidates.map { it.folderName })
        assertEquals("teal", vm.s.candidates.first().folderColor)
        assertTrue(vm.s.candidates.first().overdue)
        assertEquals(TraySort.DEADLINE, vm.s.traySort)

        // Morgen angezeigt: "planned" (heute eingeplant) ist dort frei.
        vm.next()
        assertEquals(listOf("late", "now", "tomorrow", "inbox", "planned", "elsewhere"), vm.s.candidates.map { it.taskId })
    }

    @Test
    fun `tray search finds any open task, also already planned ones`() {
        write(project("p"), task("a", title = "Steuer"), task("b", title = "Einkauf", projectId = "p"), block("x", "a", "2026-11-15T12:00:00Z", "2026-11-15T13:00:00Z"))
        val vm = PlannerViewModel(c)
        assertEquals(listOf("b"), vm.s.candidates.map { it.taskId })
        vm.setQuery("ein")
        assertEquals(listOf("b"), vm.s.candidates.map { it.taskId })
        vm.setQuery("steu")
        assertEquals(listOf("a"), vm.s.candidates.map { it.taskId })
    }

    @Test
    fun `the tray sort is remembered on the device`() {
        write(task("a", deadline = today), task("b", priority = 1))
        val vm = PlannerViewModel(c)
        assertEquals(listOf("a", "b"), vm.s.candidates.map { it.taskId })
        vm.setTraySort(TraySort.PRIORITY)
        assertEquals(TraySort.PRIORITY, c.devicePrefs.traySort.value)
        assertEquals(listOf("b", "a"), vm.s.candidates.map { it.taskId })
        // Ein neuer Planer (z. B. nach Neustart) übernimmt die Wahl.
        assertEquals(TraySort.PRIORITY, PlannerViewModel(c).s.traySort)
    }

    @Test
    fun `the tray is grouped by folder and section, flat while searching (AP28)`() {
        write(
            project("work", name = "Arbeit"),
            section("s1", "work"),
            task("i", title = "Einkaufen"),
            task("w", title = "Bericht", projectId = "work"),
            task("a", title = "Anruf", projectId = "work", sectionId = "s1"),
        )
        val vm = PlannerViewModel(c)
        val groups = vm.s.trayGroups!!
        assertEquals(listOf("inbox", "work"), groups.map { it.key })
        assertEquals(listOf("w"), groups[1].items.map { it.taskId })
        assertEquals(listOf("s1" to listOf("a")), groups[1].sections.map { it.key to it.items.map { c -> c.taskId } })
        assertEquals(3, groups.sumOf { it.count })
        assertEquals(vm.s.candidates.first { it.taskId == "w" }, groups[1].items.single())
        vm.setQuery("n")
        assertNull(vm.s.trayGroups)
        assertEquals(listOf("a", "i"), vm.s.candidates.map { it.taskId })
    }

    @Test
    fun `folded tray groups are remembered on the device (AP28)`() {
        write(project("work"), section("s1", "work"), task("a", projectId = "work", sectionId = "s1"))
        val vm = PlannerViewModel(c)
        assertTrue(vm.s.trayCollapsed.isEmpty())
        vm.toggleTrayGroup("s1")
        vm.toggleTrayGroup("work")
        assertEquals(setOf("s1", "work"), c.devicePrefs.trayCollapsed.value)
        assertEquals(setOf("s1", "work"), vm.s.trayCollapsed)
        // Ein neuer Planer (z. B. nach Neustart) übernimmt den Zustand; der Zähler zählt weiter alles.
        val again = PlannerViewModel(c)
        assertEquals(setOf("s1", "work"), again.s.trayCollapsed)
        assertEquals(1, again.s.candidates.size)
        again.toggleTrayGroup("work")
        assertEquals(setOf("s1"), c.devicePrefs.trayCollapsed.value)
        // Gemerkte Schlüssel gelöschter Abschnitte fallen beim nächsten Umschalten weg.
        c.devicePrefs.setTrayCollapsed(setOf("s1", "gone"))
        again.toggleTrayGroup("inbox")
        assertEquals(setOf("s1", "inbox"), c.devicePrefs.trayCollapsed.value)
    }

    @Test
    fun `tasks with duration show the remaining time and a new block gets it`() {
        write(task("long").copy(durationMin = 180), block("x", "long", "2026-11-15T08:00:00Z", "2026-11-15T09:00:00Z"))
        val vm = PlannerViewModel(c)
        val row = vm.s.candidates.single()
        assertEquals(120, row.remainingMin)
        assertEquals(120, row.blockMin)
    }

    @Test
    fun `block length comes from the task duration, otherwise from the settings`() {
        write(task("short").copy(durationMin = 25), task("plain"), settings(defaultBlockMin = 45))
        val vm = PlannerViewModel(c)
        assertEquals(mapOf("short" to 25, "plain" to 45), vm.s.candidates.associate { it.taskId to it.blockMin })
    }

    @Test
    fun `the view follows the clock past midnight and tick updates now`() {
        val vm = PlannerViewModel(c)
        c.clock.instant = Instant.parse("2026-11-15T10:20:00Z")
        vm.tick()
        assertEquals(11 * 60 + 20, vm.s.nowMinute)
        c.clock.instant = Instant.parse("2026-11-15T23:30:00Z")
        vm.tick()
        assertEquals(listOf(today.plusDays(1)), vm.s.days)
        assertEquals(30, vm.s.nowMinute)
    }
}

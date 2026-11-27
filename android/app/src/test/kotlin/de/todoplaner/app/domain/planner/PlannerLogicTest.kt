package de.todoplaner.app.domain.planner

import de.todoplaner.app.BERLIN
import de.todoplaner.app.T0
import de.todoplaner.app.project
import de.todoplaner.app.section
import de.todoplaner.app.task
import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.model.TimeBlock
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Duration
import java.time.Instant
import java.time.LocalDate

/** Sommerzeit in Europe/Berlin 2026: 29.03. (23 h, 02:00 → 03:00) und 25.10. (25 h, 03:00 → 02:00). */
class PlannerLogicTest {
    private val spring = LocalDate.of(2026, 3, 29)
    private val autumn = LocalDate.of(2026, 10, 25)
    private val normal = LocalDate.of(2026, 11, 16) // Montag

    private fun block(id: String, start: String, end: String, taskId: String = "t", deleted: Boolean = false) =
        TimeBlock(id = id, createdAt = T0, updatedAt = T0, deleted = deleted, taskId = taskId, startAt = Instant.parse(start), endAt = Instant.parse(end))

    private fun at(date: LocalDate, startMin: Int, endMin: Int, id: String = "b$startMin") =
        BlockSegment(
            block("$id", "2026-01-01T00:00:00Z", "2026-01-01T01:00:00Z"), 0, startMin, endMin, startsHere = true, endsHere = true,
        )

    // --- Einrasten ---

    @Test
    fun `snapping rounds to the nearest quarter hour`() {
        assertEquals(0, snapMinutes(7))
        assertEquals(15, snapMinutes(8))
        assertEquals(15, snapMinutes(22))
        assertEquals(30, snapMinutes(23))
        assertEquals(0, snapMinutes(-7))
        assertEquals(-15, snapMinutes(-8))
        assertEquals(600, snapMinutes(600))
        assertEquals(615, snapMinutes(607.6f))
        assertEquals(600, snapMinutes(607.4f))
    }

    // --- Raster <-> Zeitpunkt ---

    @Test
    fun `local time resolves to an instant on a normal day`() {
        assertEquals(Instant.parse("2026-11-16T09:30:00Z"), resolveLocal(normal, 10 * 60 + 30, BERLIN))
        assertEquals(630, minuteOfDay(Instant.parse("2026-11-16T09:30:00Z"), BERLIN))
        // 24:00 ist 0:00 des Folgetags.
        assertEquals(Instant.parse("2026-11-16T23:00:00Z"), resolveLocal(normal, 1440, BERLIN))
    }

    @Test
    fun `a time inside the spring gap moves forward by the gap`() {
        // 02:15 gibt es nicht -> 03:15 MESZ = 01:15Z
        val instant = resolveLocal(spring, 2 * 60 + 15, BERLIN)
        assertEquals(Instant.parse("2026-03-29T01:15:00Z"), instant)
        assertEquals(3 * 60 + 15, minuteOfDay(instant, BERLIN))
        // Vor und nach der Lücke stimmt die Uhrzeit.
        assertEquals(Instant.parse("2026-03-29T00:45:00Z"), resolveLocal(spring, 105, BERLIN))
        assertEquals(Instant.parse("2026-03-29T08:00:00Z"), resolveLocal(spring, 600, BERLIN))
    }

    @Test
    fun `a doubled autumn time resolves to its first occurrence`() {
        // 02:30 gibt es zweimal: 00:30Z (MESZ) und 01:30Z (MEZ)
        assertEquals(Instant.parse("2026-10-25T00:30:00Z"), resolveLocal(autumn, 150, BERLIN))
        assertEquals(150, minuteOfDay(Instant.parse("2026-10-25T00:30:00Z"), BERLIN))
        assertEquals(150, minuteOfDay(Instant.parse("2026-10-25T01:30:00Z"), BERLIN))
        assertEquals(Instant.parse("2026-10-25T09:00:00Z"), resolveLocal(autumn, 600, BERLIN))
    }

    @Test
    fun `the days have 23, 24 and 25 real hours but always 24 grid hours`() {
        fun hours(day: LocalDate) = Duration.between(resolveLocal(day, 0, BERLIN), resolveLocal(day, 1440, BERLIN)).toHours()
        assertEquals(23, hours(spring))
        assertEquals(24, hours(normal))
        assertEquals(25, hours(autumn))
    }

    // --- Dauer ziehen ---

    @Test
    fun `resizing sets the end to the local time under the finger`() {
        val start = Instant.parse("2026-11-16T09:00:00Z") // 10:00
        assertEquals(Instant.parse("2026-11-16T10:30:00Z"), resolveEnd(start, normal, 11 * 60 + 30, BERLIN))
        // bis 24:00
        assertEquals(Instant.parse("2026-11-16T23:00:00Z"), resolveEnd(start, normal, 1440, BERLIN))
    }

    @Test
    fun `resizing never goes below 15 minutes or above 24 hours`() {
        val start = Instant.parse("2026-11-16T09:00:00Z")
        assertEquals(start.plusSeconds(15 * 60), resolveEnd(start, normal, 10 * 60, BERLIN))
        assertEquals(start.plusSeconds(15 * 60), resolveEnd(start, normal, 8 * 60, BERLIN))
        // Fortsetzung am Folgetag: Ende höchstens 24 h nach Beginn.
        assertEquals(start.plusSeconds(24 * 3600), resolveEnd(start, normal.plusDays(1), 12 * 60, BERLIN))
    }

    @Test
    fun `resizing across the spring gap uses real time`() {
        val start = Instant.parse("2026-03-29T00:30:00Z") // 01:30 MEZ
        // Ende auf 03:30 MESZ = 01:30Z: 1 h echte Dauer
        assertEquals(Instant.parse("2026-03-29T01:30:00Z"), resolveEnd(start, spring, 210, BERLIN))
        // Ende in die Lücke (02:30) -> 03:30
        assertEquals(Instant.parse("2026-03-29T01:30:00Z"), resolveEnd(start, spring, 150, BERLIN))
    }

    @Test
    fun `resizing inside the doubled hour picks the occurrence after the start`() {
        val firstHalfPastTwo = Instant.parse("2026-10-25T00:30:00Z")
        // 02:45: erstes Vorkommen liegt nach dem Beginn
        assertEquals(Instant.parse("2026-10-25T00:45:00Z"), resolveEnd(firstHalfPastTwo, autumn, 165, BERLIN))
        // 02:15: erstes Vorkommen läge vor dem Beginn -> zweites (01:15Z)
        assertEquals(Instant.parse("2026-10-25T01:15:00Z"), resolveEnd(firstHalfPastTwo, autumn, 135, BERLIN))
        // Beginn im zweiten Vorkommen, Ende 02:45 -> zweites Vorkommen
        val secondHalfPastTwo = Instant.parse("2026-10-25T01:30:00Z")
        assertEquals(Instant.parse("2026-10-25T01:45:00Z"), resolveEnd(secondHalfPastTwo, autumn, 165, BERLIN))
    }

    // --- Tage ---

    @Test
    fun `visible days follow mode and week start`() {
        val wednesday = LocalDate.of(2026, 11, 18)
        assertEquals(listOf(wednesday), visibleDays(wednesday, PlannerMode.DAY, 1))
        assertEquals(listOf(wednesday, wednesday.plusDays(1), wednesday.plusDays(2)), visibleDays(wednesday, PlannerMode.THREE_DAYS, 1))
        val mondayWeek = visibleDays(wednesday, PlannerMode.WEEK, 1)
        assertEquals(LocalDate.of(2026, 11, 16), mondayWeek.first())
        assertEquals(LocalDate.of(2026, 11, 22), mondayWeek.last())
        val sundayWeek = visibleDays(wednesday, PlannerMode.WEEK, 7)
        assertEquals(LocalDate.of(2026, 11, 15), sundayWeek.first())
        assertEquals(7, sundayWeek.size)
        // Der erste Wochentag selbst gehört zu seiner Woche.
        assertEquals(LocalDate.of(2026, 11, 15), weekStartOf(LocalDate.of(2026, 11, 15), 7))
        assertEquals(LocalDate.of(2026, 11, 9), weekStartOf(LocalDate.of(2026, 11, 15), 1))
    }

    @Test
    fun `paging moves a day, three-day view by one day (W22), week by seven`() {
        assertEquals(normal.plusDays(1), shiftAnchor(normal, PlannerMode.DAY, 1))
        assertEquals(normal.minusDays(1), shiftAnchor(normal, PlannerMode.THREE_DAYS, -1))
        assertEquals(normal.plusDays(1), shiftAnchor(normal, PlannerMode.THREE_DAYS, 1))
        assertEquals(normal.plusDays(7), shiftAnchor(normal, PlannerMode.WEEK, 1))
    }

    // --- Segmente ---

    @Test
    fun `a block inside one day is one segment`() {
        val segments = daySegments(listOf(block("a", "2026-11-16T09:00:00Z", "2026-11-16T10:30:00Z")), listOf(normal), BERLIN)
        assertEquals(1, segments.size)
        with(segments[0]) {
            assertEquals(0, dayIndex)
            assertEquals(600, startMin)
            assertEquals(690, endMin)
            assertTrue(startsHere)
            assertTrue(endsHere)
        }
    }

    @Test
    fun `deleted, empty and other days' blocks are left out`() {
        val segments = daySegments(
            listOf(
                block("gone", "2026-11-16T09:00:00Z", "2026-11-16T10:00:00Z", deleted = true),
                block("empty", "2026-11-16T09:00:00Z", "2026-11-16T09:00:00Z"),
                block("other", "2026-11-17T09:00:00Z", "2026-11-17T10:00:00Z"),
            ),
            listOf(normal), BERLIN,
        )
        assertTrue(segments.isEmpty())
    }

    @Test
    fun `a block over midnight shows until 24h and from 0h on the next day`() {
        // 23:00 bis 01:30 lokal
        val b = block("a", "2026-11-16T22:00:00Z", "2026-11-17T00:30:00Z")
        val segments = daySegments(listOf(b), listOf(normal, normal.plusDays(1)), BERLIN)
        assertEquals(2, segments.size)
        assertEquals(listOf(0, 1), segments.map { it.dayIndex })
        assertEquals(listOf(1380 to 1440, 0 to 90), segments.map { it.startMin to it.endMin })
        assertEquals(listOf(true, false), segments.map { it.startsHere })
        assertEquals(listOf(false, true), segments.map { it.endsHere })
        // Nur der Folgetag sichtbar: Fortsetzung allein.
        val next = daySegments(listOf(b), listOf(normal.plusDays(1)), BERLIN)
        assertEquals(listOf(0 to 90), next.map { it.startMin to it.endMin })
    }

    @Test
    fun `a block ending exactly at midnight does not show on the next day`() {
        val b = block("a", "2026-11-16T21:00:00Z", "2026-11-16T23:00:00Z") // 22:00–24:00
        val segments = daySegments(listOf(b), listOf(normal, normal.plusDays(1)), BERLIN)
        assertEquals(1, segments.size)
        assertEquals(1320 to 1440, segments[0].startMin to segments[0].endMin)
        assertTrue(segments[0].endsHere)
    }

    @Test
    fun `on the 23 hour day a block across the gap is drawn by local time`() {
        // 01:30 MEZ bis 03:30 MESZ: 1 h echte Dauer, 2 h im Raster
        val b = block("a", "2026-03-29T00:30:00Z", "2026-03-29T01:30:00Z")
        val s = daySegments(listOf(b), listOf(spring), BERLIN).single()
        assertEquals(90 to 210, s.startMin to s.endMin)
        // Abends stimmt die Lage wieder: 20:00–21:00 MESZ
        val evening = daySegments(listOf(block("e", "2026-03-29T18:00:00Z", "2026-03-29T19:00:00Z")), listOf(spring), BERLIN).single()
        assertEquals(1200 to 1260, evening.startMin to evening.endMin)
    }

    @Test
    fun `on the 25 hour day blocks are drawn by local time`() {
        // 01:30 MESZ bis 03:30 MEZ: 3 h echte Dauer, 2 h im Raster
        val b = block("a", "2026-10-24T23:30:00Z", "2026-10-25T02:30:00Z")
        val s = daySegments(listOf(b), listOf(autumn), BERLIN).single()
        assertEquals(90 to 210, s.startMin to s.endMin)
        // Der letzte Block des Tages: 23:00–24:00 MEZ
        val late = daySegments(listOf(block("l", "2026-10-25T22:00:00Z", "2026-10-25T23:00:00Z")), listOf(autumn, autumn.plusDays(1)), BERLIN)
        assertEquals(1, late.size)
        assertEquals(1380 to 1440, late[0].startMin to late[0].endMin)
    }

    @Test
    fun `a block whose local end is not after its local start shows its real length`() {
        // 02:30 (erstes Vorkommen) bis 02:15 (zweites): 45 min
        val b = block("a", "2026-10-25T00:30:00Z", "2026-10-25T01:15:00Z")
        val s = daySegments(listOf(b), listOf(autumn), BERLIN).single()
        assertEquals(150 to 195, s.startMin to s.endMin)
    }

    @Test
    fun `both occurrences of the doubled hour land on the same grid rows, side by side`() {
        val first = block("a", "2026-10-25T00:00:00Z", "2026-10-25T01:00:00Z") // 02:00–03:00 MESZ (= bis 02:00 MEZ)
        val second = block("b", "2026-10-25T01:00:00Z", "2026-10-25T02:00:00Z") // 02:00–03:00 MEZ
        val segments = daySegments(listOf(first, second), listOf(autumn), BERLIN)
        assertEquals(listOf(120 to 180, 120 to 180), segments.map { it.startMin to it.endMin })
        assertEquals(setOf(0, 1), segments.map { it.column }.toSet())
        assertTrue(segments.all { it.columnCount == 2 })
    }

    @Test
    fun `a 24 hour block around the 23 hour day touches three days`() {
        // Sa 23:30 MEZ + 24 h = Mo 00:30 MESZ
        val b = block("a", "2026-03-28T22:30:00Z", "2026-03-29T22:30:00Z")
        val days = listOf(spring.minusDays(1), spring, spring.plusDays(1))
        val segments = daySegments(listOf(b), days, BERLIN)
        assertEquals(listOf(1410 to 1440, 0 to 1440, 0 to 30), segments.map { it.startMin to it.endMin })
        assertEquals(listOf(false, false, true), segments.map { it.endsHere })
    }

    // --- Spalten ---

    @Test
    fun `blocks that do not overlap keep the full width`() {
        val result = assignColumns(listOf(at(normal, 600, 660), at(normal, 660, 720), at(normal, 800, 830)))
        assertTrue(result.all { it.column == 0 && it.columnCount == 1 })
    }

    @Test
    fun `two overlapping blocks stand side by side`() {
        val result = assignColumns(listOf(at(normal, 600, 700, "a"), at(normal, 630, 690, "b")))
        assertEquals(listOf(0, 1), result.map { it.column })
        assertEquals(listOf(2, 2), result.map { it.columnCount })
    }

    @Test
    fun `a chain of overlaps shares one group and reuses free columns`() {
        val result = assignColumns(
            listOf(at(normal, 0, 60, "a"), at(normal, 30, 90, "b"), at(normal, 60, 120, "c"), at(normal, 300, 360, "d")),
        ).associateBy { it.block.id }
        assertEquals(0, result.getValue("a").column)
        assertEquals(1, result.getValue("b").column)
        assertEquals(0, result.getValue("c").column)
        assertEquals(2, result.getValue("a").columnCount)
        assertEquals(2, result.getValue("b").columnCount)
        assertEquals(2, result.getValue("c").columnCount)
        // eigene Gruppe
        assertEquals(1, result.getValue("d").columnCount)
    }

    @Test
    fun `three blocks at the same time get three columns in a stable order`() {
        val result = assignColumns(listOf(at(normal, 600, 660, "c"), at(normal, 600, 660, "a"), at(normal, 600, 660, "b")))
        assertEquals(listOf("a", "b", "c"), result.sortedBy { it.column }.map { it.block.id })
        assertTrue(result.all { it.columnCount == 3 })
    }

    @Test
    fun `very short blocks close together do not cover each other`() {
        // 5 Minuten lang, 5 Minuten Abstand: gezeichnet wären beide 15 Minuten hoch.
        val result = assignColumns(listOf(at(normal, 600, 605, "a"), at(normal, 610, 615, "b")))
        assertEquals(listOf(0, 1), result.map { it.column })
        assertEquals(listOf(2, 2), result.map { it.columnCount })
    }

    // --- Verschieben, neuer Block ---

    @Test
    fun `moving to another day keeps the local time and the real duration across the time change`() {
        // Sa 28.03. 10:00–11:30 MEZ -> So 29.03. 10:00 MESZ
        val b = block("a", "2026-03-28T09:00:00Z", "2026-03-28T10:30:00Z")
        val (start, end) = movedBlockRange(b, dayDelta = 1, minuteDelta = 0, zone = BERLIN)
        assertEquals(Instant.parse("2026-03-29T08:00:00Z"), start)
        assertEquals(Instant.parse("2026-03-29T09:30:00Z"), end)
        // und im Herbst: Sa 24.10. 10:00 MESZ -> So 25.10. 10:00 MEZ
        val autumnBlock = block("b", "2026-10-24T08:00:00Z", "2026-10-24T09:00:00Z")
        assertEquals(Instant.parse("2026-10-25T09:00:00Z"), movedBlockRange(autumnBlock, 1, 0, BERLIN).first)
    }

    @Test
    fun `moving snaps the new start to 15 minutes and stays inside the day`() {
        val b = block("a", "2026-11-16T09:00:00Z", "2026-11-16T10:00:00Z") // 10:00–11:00
        assertEquals(Instant.parse("2026-11-16T09:30:00Z"), movedBlockRange(b, 0, 37, BERLIN).first)
        assertEquals(Instant.parse("2026-11-16T08:45:00Z"), movedBlockRange(b, 0, -20, BERLIN).first)
        // Ein krummer Beginn rastet beim Verschieben ein: 10:07 -> 10:00
        val odd = block("o", "2026-11-16T09:07:00Z", "2026-11-16T09:37:00Z")
        val (start, end) = movedBlockRange(odd, 0, 0, BERLIN)
        assertEquals(Instant.parse("2026-11-16T09:00:00Z"), start)
        assertEquals(Instant.parse("2026-11-16T09:30:00Z"), end)
        // Grenzen: 0:00 und 23:45
        assertEquals(Instant.parse("2026-11-15T23:00:00Z"), movedBlockRange(b, 0, -5000, BERLIN).first)
        assertEquals(Instant.parse("2026-11-16T22:45:00Z"), movedBlockRange(b, 0, 5000, BERLIN).first)
    }

    @Test
    fun `moving into the spring gap lands after it`() {
        val b = block("a", "2026-03-28T01:15:00Z", "2026-03-28T01:45:00Z") // Sa 02:15–02:45
        val (start, end) = movedBlockRange(b, 1, 0, BERLIN)
        assertEquals(Instant.parse("2026-03-29T01:15:00Z"), start) // 03:15 MESZ
        assertEquals(Duration.ofMinutes(30), Duration.between(start, end))
    }

    @Test
    fun `a new block starts where it is dropped and lasts the given real minutes`() {
        val (start, end) = newBlockRange(normal, 14 * 60, 45, BERLIN)
        assertEquals(Instant.parse("2026-11-16T13:00:00Z"), start)
        assertEquals(Instant.parse("2026-11-16T13:45:00Z"), end)
        // 23-h-Tag: 01:30 + 60 min echte Zeit = 03:30 lokal
        val (s2, e2) = newBlockRange(spring, 90, 60, BERLIN)
        assertEquals(210, minuteOfDay(e2, BERLIN))
        assertEquals(Duration.ofMinutes(60), Duration.between(s2, e2))
        // 25-h-Tag: 01:30 + 60 min = 02:30 (erstes Vorkommen)
        val (_, e3) = newBlockRange(autumn, 90, 60, BERLIN)
        assertEquals(Instant.parse("2026-10-25T00:30:00Z"), e3)
    }

    @Test
    fun `the length of a new block comes from the task, else from the settings`() {
        assertEquals(60, newBlockDuration(task("a"), 60))
        assertEquals(25, newBlockDuration(task("a").copy(durationMin = 25), 60))
        assertEquals(90, newBlockDuration(task("a"), 90))
    }

    @Test
    fun `the grid starts at the configured hour unless something lies earlier`() {
        assertEquals(6, gridStartHour(6, emptyList()))
        assertEquals(6, gridStartHour(6, listOf(600, 480)))
        assertEquals(4, gridStartHour(6, listOf(600, 4 * 60 + 45)))
        assertEquals(0, gridStartHour(6, listOf(0)))
        assertEquals(23, gridStartHour(23, listOf(23 * 60 + 30)))
    }

    // --- Einplan-Liste (AP27, W7) ---

    private val today = normal

    private fun data(vararg blocks: TimeBlock) = DataSnapshot(
        projects = listOf(project("p"), project("old", archived = true)),
        tasks = listOf(
            task("late", deadline = today.minusDays(1), projectId = "p"),
            task("due", deadline = today, projectId = "p", priority = 2),
            task("tomorrow", deadline = today.plusDays(1), projectId = "p"),
            task("inbox1", sortOrder = 1.0),
            task("inbox2", sortOrder = 2.0, title = "Einkaufen"),
            task("elsewhere", projectId = "p", title = "Einkauf planen"),
            task("done", deadline = today, completedAt = T0),
            task("gone", deadline = today).copy(deleted = true),
            task("child", parentId = "done", deadline = today),
            task("archived", projectId = "old", deadline = today),
            task("later", deadline = today).copy(startDate = today.plusDays(1)),
        ),
        timeBlocks = blocks.toList(),
    )

    @Test
    fun `lists all started open tasks of inbox and active projects, by deadline`() {
        val list = planningCandidates(data(), today, listOf(today), BERLIN)
        assertEquals(listOf("late", "due", "tomorrow", "inbox1", "inbox2", "elsewhere"), list.map { it.task.id })
        assertTrue(list.all { !it.indent && it.parentTitle == null && it.remainingMin == null })
    }

    @Test
    fun `sorting by priority puts priority first, then the deadline order`() {
        val list = planningCandidates(data(), today, listOf(today), BERLIN, sort = TraySort.PRIORITY)
        assertEquals(listOf("due", "late", "tomorrow", "inbox1", "inbox2", "elsewhere"), list.map { it.task.id })
    }

    @Test
    fun `archived projects, completed, deleted and not yet started tasks are left out`() {
        val ids = planningCandidates(data(), today, listOf(today), BERLIN).map { it.task.id }
        for (id in listOf("archived", "later", "done", "gone", "child")) assertFalse(id in ids)
    }

    @Test
    fun `tasks without duration and a block on a visible day are left out, deleted blocks do not count`() {
        val list = planningCandidates(
            data(
                block("b1", "2026-11-16T09:00:00Z", "2026-11-16T10:00:00Z", taskId = "due"),
                block("b2", "2026-11-17T09:00:00Z", "2026-11-17T10:00:00Z", taskId = "inbox1"),
                block("b3", "2026-11-16T09:00:00Z", "2026-11-16T10:00:00Z", taskId = "late", deleted = true),
            ),
            today, listOf(today), BERLIN,
        )
        assertEquals(listOf("late", "tomorrow", "inbox1", "inbox2", "elsewhere"), list.map { it.task.id })
        val twoDays = planningCandidates(
            data(block("b2", "2026-11-17T09:00:00Z", "2026-11-17T10:00:00Z", taskId = "inbox1")),
            today, listOf(today, today.plusDays(1)), BERLIN,
        )
        assertFalse(twoDays.any { it.task.id == "inbox1" })
    }

    @Test
    fun `a block counts for the day of its local start`() {
        // 23:30Z am 15. ist lokal schon der 16.
        val list = planningCandidates(
            data(block("b", "2026-11-15T23:30:00Z", "2026-11-16T00:30:00Z", taskId = "due")),
            today, listOf(today), BERLIN,
        )
        assertFalse(list.any { it.task.id == "due" })
    }

    @Test
    fun `tasks with duration stay while time is left, past blocks count too`() {
        val snap = DataSnapshot(
            tasks = listOf(task("a").copy(durationMin = 180), task("b").copy(durationMin = 60)),
            timeBlocks = listOf(
                block("x", "2026-11-10T09:00:00Z", "2026-11-10T10:30:00Z", taskId = "a"),
                block("y", "2026-11-16T09:00:00Z", "2026-11-16T10:00:00Z", taskId = "b"),
                block("z", "2026-11-16T11:00:00Z", "2026-11-16T12:00:00Z", taskId = "a", deleted = true),
            ),
        )
        val list = planningCandidates(snap, today, listOf(today), BERLIN)
        assertEquals(listOf("a" to 90), list.map { it.task.id to it.remainingMin })
    }

    @Test
    fun `subtasks follow their parent indented, or carry the parent title when it is missing`() {
        val snap = DataSnapshot(
            projects = listOf(project("p")),
            tasks = listOf(
                task("move", title = "Umzug", projectId = "p", deadline = today.plusDays(3)),
                task("boxes", title = "Kartons", projectId = "p", parentId = "move", priority = 1),
                task("tape", title = "Klebeband", projectId = "p", parentId = "move", deadline = today),
                task("trip", title = "Reise").copy(durationMin = 60),
                task("pack", title = "Packen", parentId = "trip", deadline = today.plusDays(1)),
                task("first", deadline = today),
            ),
            timeBlocks = listOf(block("t", "2026-11-12T09:00:00Z", "2026-11-12T10:00:00Z", taskId = "trip")),
        )
        val list = planningCandidates(snap, today, listOf(today), BERLIN)
        assertEquals(
            listOf(
                Triple("first", false, null),
                Triple("pack", false, "Reise"),
                Triple("move", false, null),
                Triple("tape", true, null),
                Triple("boxes", true, null),
            ),
            list.map { Triple(it.task.id, it.indent, it.parentTitle) },
        )
    }

    @Test
    fun `searching looks at all open tasks, also planned ones, by title`() {
        val list = planningCandidates(
            data(block("b", "2026-11-16T09:00:00Z", "2026-11-16T10:00:00Z", taskId = "inbox2")),
            today, listOf(today), BERLIN, query = " einkauf ",
        )
        assertEquals(listOf("elsewhere", "inbox2"), list.map { it.task.id })
        assertTrue(planningCandidates(data(), today, listOf(today), BERLIN, query = "done").isEmpty())
    }

    // --- Ablage nach Ordnern und Abschnitten (AP28, W15), wie planner.test.ts ---

    private fun groupData() = DataSnapshot(
        projects = listOf(
            project("work", name = "Arbeit", sortOrder = 2.0),
            project("home", name = "Haus", sortOrder = 1.0).copy(color = "red"),
            project("old", archived = true),
            project("empty", sortOrder = 3.0),
            project("only", sortOrder = 4.0),
        ),
        sections = listOf(
            section("later", "work", 2.0).copy(name = "Später"),
            section("now", "work", 1.0).copy(name = "Jetzt"),
            section("none", "work", 0.0),
            section("gone", "work", 0.5).copy(deleted = true),
            section("oldSec", "old"),
            section("o1", "only"),
        ),
        tasks = listOf(
            task("i1", deadline = today.plusDays(2)),
            task("i2", deadline = today),
            task("h1", projectId = "home"),
            task("w0", projectId = "work"),
            task("a", projectId = "work", sectionId = "now", deadline = today.plusDays(1)),
            task("b", projectId = "work", sectionId = "now", priority = 1),
            // Unteraufgabe ohne eigenen Abschnitt: gehört in den Abschnitt ihrer Elternaufgabe.
            task("aSub", projectId = "work", parentId = "a", deadline = today.minusDays(1)),
            task("c", projectId = "work", sectionId = "later"),
            // Elternaufgabe heute eingeplant (fehlt), Unteraufgabe steht mit Vorsatz in deren Abschnitt.
            task("planned", title = "Umzug", projectId = "work", sectionId = "later"),
            task("orphan", projectId = "work", parentId = "planned"),
            task("lost", projectId = "work", sectionId = "gone"),
            task("x", projectId = "old", sectionId = "oldSec"),
            task("o", projectId = "only", sectionId = "o1"),
            task("done", projectId = "empty", completedAt = T0),
        ),
        timeBlocks = listOf(block("pb", "2026-11-16T09:00:00Z", "2026-11-16T10:00:00Z", taskId = "planned")),
    )

    private fun groups(sort: TraySort = TraySort.DEADLINE): List<TrayGroup<Candidate>> {
        val d = groupData()
        return groupCandidates(d, planningCandidates(d, today, listOf(today), BERLIN, sort = sort))
    }

    private fun TrayGroup<Candidate>.ids() = items.map { it.task.id }

    @Test
    fun `tray groups - inbox first, then active projects in their order, empty and archived ones left out`() {
        val list = groups()
        assertEquals(
            listOf("inbox" to TrayGroupKind.INBOX, "home" to TrayGroupKind.PROJECT, "work" to TrayGroupKind.PROJECT, "only" to TrayGroupKind.PROJECT),
            list.map { it.key to it.kind },
        )
        assertEquals(Triple("Haus", "red", 0), Triple(list[1].name, list[1].color, list[1].sections.size))
        assertFalse(list.flatMap { listOf(it) + it.sections }.flatMap { it.ids() }.contains("x"))
    }

    @Test
    fun `tray groups - tasks without section first, then sections in their order, empty sections left out`() {
        val work = groups().first { it.key == "work" }
        // Gelöschter Abschnitt zählt als „ohne Abschnitt“.
        assertEquals(listOf("lost", "w0"), work.ids())
        assertEquals(7, work.count)
        assertEquals(listOf("now" to listOf("a", "aSub", "b"), "later" to listOf("c", "orphan")), work.sections.map { it.key to it.ids() })
        assertEquals(listOf(3, 2), work.sections.map { it.count })
        assertEquals(
            listOf(Triple(TrayGroupKind.SECTION, "Jetzt", null), Triple(TrayGroupKind.SECTION, "Später", null)),
            work.sections.map { Triple(it.kind, it.name, it.color) },
        )
        val only = groups().first { it.key == "only" }
        assertEquals(emptyList<String>(), only.ids())
        assertEquals(1, only.count)
        assertEquals(listOf("o1" to listOf("o")), only.sections.map { it.key to it.ids() })
    }

    @Test
    fun `tray groups - subtasks go to the group of their parent, indented or with the parent title`() {
        val (now, later) = groups().first { it.key == "work" }.sections
        assertEquals(
            listOf(Triple("a", false, null), Triple("aSub", true, null), Triple("b", false, null)),
            now.items.map { Triple(it.task.id, it.indent, it.parentTitle) },
        )
        assertEquals(false to "Umzug", later.items[1].indent to later.items[1].parentTitle)
    }

    @Test
    fun `tray groups - within a group the chosen sort applies`() {
        assertEquals(listOf("i2", "i1"), groups().first().ids())
        assertEquals(listOf("b", "a", "aSub"), groups(TraySort.PRIORITY).first { it.key == "work" }.sections.first().ids())
    }

    @Test
    fun `tray groups - counts add up to the whole tray`() {
        val d = groupData()
        val flat = planningCandidates(d, today, listOf(today), BERLIN)
        assertEquals(flat.size, groupCandidates(d, flat).sumOf { it.count })
        assertTrue(groupCandidates(DataSnapshot(), emptyList()).isEmpty())
    }

    @Test
    fun `tray groups - toggling collapses and expands, keys of deleted folders and sections are dropped`() {
        var keys = toggleCollapsedKey(emptySet(), INBOX_GROUP_KEY)
        assertEquals(setOf("inbox"), keys)
        keys = toggleCollapsedKey(keys, "now")
        keys = toggleCollapsedKey(keys, "inbox")
        assertEquals(setOf("now"), keys)
        val known = knownGroupKeys(groupData())
        assertTrue(listOf("inbox", "old", "oldSec", "now").all { it in known })
        assertFalse("gone" in known)
        assertEquals(setOf("now", "work"), toggleCollapsedKey(setOf("gone", "now"), "work", known))
    }

    // --- Restzeit und Aufteilen (AP27, W10) ---

    private val restBlocks = listOf(
        block("a", "2026-11-16T09:00:00Z", "2026-11-16T10:30:00Z", taskId = "t"),
        block("b", "2026-11-17T09:00:00Z", "2026-11-17T09:30:00Z", taskId = "t"),
        block("c", "2026-11-17T09:00:00Z", "2026-11-17T12:00:00Z", taskId = "t", deleted = true),
        block("d", "2026-11-17T09:00:00Z", "2026-11-17T12:00:00Z", taskId = "other"),
    )

    private fun rest(t: de.todoplaner.core.model.Task, blocks: List<TimeBlock> = restBlocks) =
        DataSnapshot(tasks = listOf(t), timeBlocks = blocks)

    @Test
    fun `a new block gets the remaining time, otherwise duration or default`() {
        assertEquals(90, blockMinutes(restBlocks[0]))
        assertEquals(180, newBlockMinutes(rest(task("t").copy(durationMin = 300)), "t", 60))
        assertEquals(60, newBlockMinutes(rest(task("t").copy(durationMin = 60)), "t", 30))
        assertEquals(45, newBlockMinutes(rest(task("t")), "t", 45))
        assertEquals(1440, newBlockMinutes(rest(task("t").copy(durationMin = 3000), emptyList()), "t", 45))
    }

    // --- Restzeit aus Unteraufgaben (AP29, W16) ---

    private fun subtaskData(ownDuration: Int? = null, vararg blocks: TimeBlock) = DataSnapshot(
        tasks = listOf(
            task("m").copy(durationMin = ownDuration),
            task("s1", parentId = "m").copy(durationMin = 60),
            task("s2", parentId = "m").copy(durationMin = 90),
            task("s3", parentId = "m", completedAt = T0).copy(durationMin = 30),
        ),
        timeBlocks = blocks.toList(),
    )

    @Test
    fun `tray shows the remaining time from open subtasks`() {
        val blockOnSub = block("x", "2026-11-16T09:00:00Z", "2026-11-16T09:30:00Z", taskId = "s1")
        val blockOnDone = block("y", "2026-11-16T10:00:00Z", "2026-11-16T10:30:00Z", taskId = "s3")
        val data = subtaskData(null, blockOnSub, blockOnDone)
        val rest = planningCandidates(data, normal, listOf(normal), BERLIN).associate { it.task.id to it.remainingMin }
        // Summe 150 (s3 erledigt zählt nicht), Block auf s1 zählt, Block auf erledigter s3 nicht.
        assertEquals(120, rest["m"])
        assertEquals(30, rest["s1"])
        assertEquals(90, rest["s2"])
        assertEquals(120, newBlockMinutes(data, "m", 45))
    }

    @Test
    fun `own duration overrides the sum and counts blocks of all subtasks`() {
        val blockOnDone = block("y", "2026-11-16T10:00:00Z", "2026-11-16T10:30:00Z", taskId = "s3")
        val data = subtaskData(200, blockOnDone)
        assertEquals(170, planningCandidates(data, normal, listOf(normal), BERLIN).first { it.task.id == "m" }.remainingMin)
    }

    @Test
    fun `main task without durations and fully planned subtasks leaves the tray`() {
        val b1 = block("x", "2026-11-16T09:00:00Z", "2026-11-16T10:00:00Z", taskId = "s1")
        val b2 = block("z", "2026-11-16T10:00:00Z", "2026-11-16T11:30:00Z", taskId = "s2")
        val ids = planningCandidates(subtaskData(null, b1, b2), normal, listOf(normal), BERLIN).map { it.task.id }
        assertFalse("m" in ids)
        assertFalse("s1" in ids)
    }

    @Test
    fun `splitting a block of a task with a subtask sum keeps durationMin empty`() {
        val b = block("a", "2026-11-16T09:00:00Z", "2026-11-16T11:00:00Z", taskId = "m")
        val data = subtaskData(null, b)
        assertEquals(1, splitBlockChanges(data, b, data.tasks.first { it.id == "m" }, 60).size)
    }

    @Test
    fun `split options run in 15-min steps from 15 to length minus 15, default half`() {
        assertEquals(emptyList<Int>(), splitOptions(15))
        assertEquals(emptyList<Int>(), splitOptions(29))
        assertEquals(listOf(15), splitOptions(30))
        assertEquals(listOf(15, 30, 45, 60, 75), splitOptions(90))
        assertEquals(45, defaultSplitMinutes(90))
        assertEquals(60, defaultSplitMinutes(120))
        assertEquals(30, defaultSplitMinutes(50))
        assertEquals(null, defaultSplitMinutes(20))
    }

    @Test
    fun `splitting shortens the block and sets the duration when missing`() {
        val b = restBlocks[0]
        val changes = splitBlockChanges(rest(task("t")), b, task("t"), 30)
        val shortened = changes[0] as TimeBlock
        assertEquals("a", shortened.id)
        assertEquals(b.startAt, shortened.startAt)
        assertEquals(Instant.parse("2026-11-16T09:30:00Z"), shortened.endAt)
        assertEquals(90, (changes[1] as de.todoplaner.core.model.Task).durationMin)
        val withDuration = task("t").copy(durationMin = 240)
        assertEquals(1, splitBlockChanges(rest(withDuration), b, withDuration, 60).size)
        assertTrue(splitBlockChanges(rest(task("t")), b, task("t"), 90).isEmpty())
        assertTrue(splitBlockChanges(rest(task("t")), b, task("t"), 20).isEmpty())
    }

    @Test
    fun `after splitting the rest shows up in the tray`() {
        val b = block("a", "2026-11-16T09:00:00Z", "2026-11-16T11:00:00Z", taskId = "t")
        assertTrue(planningCandidates(DataSnapshot(tasks = listOf(task("t")), timeBlocks = listOf(b)), normal, listOf(normal), BERLIN).isEmpty())
        val changes = splitBlockChanges(DataSnapshot(tasks = listOf(task("t")), timeBlocks = listOf(b)), b, task("t"), 45)
        val after = DataSnapshot(
            tasks = changes.filterIsInstance<de.todoplaner.core.model.Task>(),
            timeBlocks = changes.filterIsInstance<TimeBlock>(),
        )
        assertEquals(listOf("t" to 75), planningCandidates(after, normal, listOf(normal), BERLIN).map { it.task.id to it.remainingMin })
    }
}

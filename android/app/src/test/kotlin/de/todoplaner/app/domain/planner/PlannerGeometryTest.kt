package de.todoplaner.app.domain.planner

import de.todoplaner.app.T0
import de.todoplaner.core.model.TimeBlock
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PlannerGeometryTest {
    // 06:00 oben, 60 px je Stunde (1 px = 1 min), Zeitspalte 50 px, 3 Tage zu je 100 px.
    private val g = PlannerGeometry(
        startHour = 6, hourHeight = 60f, gutter = 50f, dayWidth = 100f, dayCount = 3,
        minBlockHeight = 15f, handleHeight = 12f, gap = 2f,
    )

    private fun segment(id: String, day: Int, start: Int, end: Int, column: Int = 0, columns: Int = 1, endsHere: Boolean = true) =
        BlockSegment(
            TimeBlock(id = id, createdAt = T0, updatedAt = T0, taskId = "t", startAt = T0, endAt = T0.plusSeconds(60)),
            day, start, end, startsHere = true, endsHere = endsHere, column = column, columnCount = columns,
        )

    @Test
    fun `minutes map to pixels below the first visible hour and back`() {
        assertEquals(0f, g.minuteToY(360), 0.001f)
        assertEquals(240f, g.minuteToY(600), 0.001f)
        assertEquals(600f, g.yToMinute(240f), 0.001f)
        assertEquals(1080f, g.contentHeight, 0.001f)
        assertEquals(350f, g.contentWidth, 0.001f)
        // Außerhalb wird begrenzt.
        assertEquals(360f, g.yToMinute(-40f), 0.001f)
        assertEquals(1440f, g.yToMinute(5000f), 0.001f)
        assertEquals(30f, g.pixelsToMinutes(30f), 0.001f)
    }

    @Test
    fun `a finger position snaps to the quarter hour`() {
        // y = 247 px -> 10:07 -> 10:00; y = 248 -> 10:08 -> 10:15
        assertEquals(600, snapMinutes(g.yToMinute(247f)))
        assertEquals(615, snapMinutes(g.yToMinute(248f)))
    }

    @Test
    fun `other hour heights scale`() {
        val tall = g.copy(hourHeight = 96f, startHour = 0)
        assertEquals(96f * 10.25f, tall.minuteToY(615), 0.001f)
        assertEquals(615f, tall.yToMinute(96f * 10.25f), 0.001f)
        assertEquals(24 * 96f, tall.contentHeight, 0.001f)
    }

    @Test
    fun `x maps to the day column, clamped at the edges`() {
        assertEquals(0, g.dayIndexAt(10f))
        assertEquals(0, g.dayIndexAt(50f))
        assertEquals(0, g.dayIndexAt(149f))
        assertEquals(1, g.dayIndexAt(150f))
        assertEquals(2, g.dayIndexAt(349f))
        assertEquals(2, g.dayIndexAt(900f))
        assertEquals(150f, g.dayLeft(1), 0.001f)
    }

    @Test
    fun `blocks in columns share the width of their day`() {
        val left = g.rect(segment("a", 1, 600, 660, column = 0, columns = 2))
        val right = g.rect(segment("b", 1, 600, 660, column = 1, columns = 2))
        assertEquals(GridRect(150f, 240f, 198f, 300f), left)
        assertEquals(GridRect(200f, 240f, 248f, 300f), right)
        assertTrue(left.right <= right.left)
    }

    @Test
    fun `short blocks get a minimum height`() {
        assertEquals(15f, g.rect(segment("a", 0, 600, 605)).height, 0.001f)
    }

    @Test
    fun `hit test tells body from resize handle`() {
        val segments = listOf(segment("a", 0, 600, 660), segment("b", 1, 600, 660, endsHere = false))
        assertNull(g.hitTest(segments, 20f, 250f))
        assertNull(g.hitTest(segments, 100f, 200f))
        assertEquals(GridHit.Body(segments[0]), g.hitTest(segments, 100f, 250f))
        assertEquals(GridHit.ResizeHandle(segments[0]), g.hitTest(segments, 100f, 295f))
        // Geht der Block über Mitternacht weiter, gibt es an diesem Tag keinen Griff.
        assertEquals(GridHit.Body(segments[1]), g.hitTest(segments, 200f, 295f))
        // Im Zwischenraum rechts neben dem Block: kein Treffer.
        assertNull(g.hitTest(segments, 149f, 250f))
    }

    @Test
    fun `on a short block the handle takes only the lower half`() {
        val s = segment("a", 0, 600, 615)
        assertEquals(GridHit.Body(s), g.hitTest(listOf(s), 100f, 244f))
        assertEquals(GridHit.ResizeHandle(s), g.hitTest(listOf(s), 100f, 250f))
    }
}

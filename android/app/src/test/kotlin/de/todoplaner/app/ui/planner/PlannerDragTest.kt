package de.todoplaner.app.ui.planner

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import de.todoplaner.app.T0
import de.todoplaner.app.domain.planner.BlockSegment
import de.todoplaner.app.domain.planner.GridTarget
import de.todoplaner.app.domain.planner.PlannerGeometry
import de.todoplaner.core.model.TimeBlock
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant

/**
 * Ziehen ohne Gerät: Treffer, Ziel und Aktion beim Loslassen. Raster: 3 Tage à 100 px, Zeitspalte
 * 40 px, 60 px je Stunde ab 6:00, Raster liegt in Wurzelkoordinaten bei (0, 100).
 */
class PlannerDragTest {
    private val geometry = PlannerGeometry(
        startHour = 6, hourHeight = 60f, gutter = 40f, dayWidth = 100f, dayCount = 3,
        minBlockHeight = 16f, handleHeight = 12f,
    )
    private val gridTop = 100f

    private fun blockUi(dayIndex: Int, startMin: Int, endMin: Int, startsHere: Boolean = true, endsHere: Boolean = true, id: String = "b") =
        BlockUi(
            segment = BlockSegment(
                TimeBlock(id, T0, T0, taskId = "t", startAt = Instant.EPOCH, endAt = Instant.EPOCH.plusSeconds(60)),
                dayIndex, startMin, endMin, startsHere, endsHere,
            ),
            title = "x", priority = 4, completed = false,
            blockStartMin = startMin, blockDurationMin = endMin - startMin,
        )

    private fun candidate(blockMin: Int = 60) =
        CandidateUi("t", "x", 4, null, null, overdue = false, blockMin = blockMin)

    private fun state(vararg blocks: BlockUi, scroll: Int = 0) = PlannerDragState().apply {
        this.geometry = this@PlannerDragTest.geometry
        this.blocks = blocks.toList()
        this.scroll = { scroll }
        gridBounds = Rect(0f, gridTop, 340f, gridTop + 500f)
        trayBounds = Rect(0f, 700f, 340f, 900f)
        rowBounds["t"] = Rect(0f, 720f, 340f, 770f)
        candidates = listOf(candidate())
    }

    /** y in Wurzelkoordinaten für eine Minute des Tages (ohne Scrollen). */
    private fun y(minute: Int, scroll: Int = 0) = gridTop + (minute - 360) - scroll

    @Test
    fun `long press on a block body moves, the lower edge resizes, the tray lifts a task`() {
        val b = blockUi(1, 9 * 60, 10 * 60)
        val drag = state(b)
        val body = drag.hit(Offset(190f, y(9 * 60 + 20)))!!
        assertEquals(DragSource.Move(b), body.source)
        assertEquals(false, body.immediate)

        val edge = drag.hit(Offset(190f, y(10 * 60) - 4f))!!
        assertEquals(DragSource.Resize(b), edge.source)
        assertEquals(true, edge.immediate)

        assertNull(drag.hit(Offset(90f, y(9 * 60 + 20))))
        val row = drag.hit(Offset(100f, 740f))!!
        assertTrue(row.source is DragSource.NewTask)
        assertNull(drag.hit(Offset(100f, 800f)))
    }

    @Test
    fun `a continuation segment has no resize edge at its bottom if it does not end there`() {
        val b = blockUi(0, 23 * 60, 24 * 60, endsHere = false)
        val drag = state(b, scroll = 800)
        val hit = drag.hit(Offset(90f, y(24 * 60, scroll = 800) - 2f))!!
        assertTrue(hit.source is DragSource.Move)
    }

    @Test
    fun `hit test accounts for the grid scroll`() {
        val b = blockUi(0, 15 * 60, 16 * 60)
        val drag = state(b, scroll = 300)
        assertTrue(drag.hit(Offset(90f, y(15 * 60 + 30, scroll = 300)))!!.source is DragSource.Move)
    }

    @Test
    fun `dropping a task in the grid snaps to 15 minutes, outside does nothing`() {
        val drag = state()
        val source = DragSource.NewTask(candidate(blockMin = 45))
        drag.begin(source, Offset(100f, 740f))
        drag.moveTo(Offset(250f, y(10 * 60 + 8)))
        val target = drag.target(geometry, 0)!!
        assertEquals(GridTarget(2, 10 * 60 + 15, 11 * 60), target)
        assertEquals(DropAction.Schedule("t", 2, 10 * 60 + 15), dropAction(source, target, 3))

        drag.moveTo(Offset(250f, 750f))
        assertNull(drag.target(geometry, 0))
        assertNull(dropAction(source, null, 3))
    }

    @Test
    fun `moving a block to the next day and earlier`() {
        val b = blockUi(0, 9 * 60, 10 * 60 + 30)
        val drag = state(b)
        val source = DragSource.Move(b)
        drag.begin(source, Offset(90f, y(9 * 60 + 10)))
        drag.moveTo(Offset(190f, y(8 * 60 + 3)))
        val target = drag.target(geometry, 0)!!
        assertEquals(GridTarget(1, 8 * 60, 9 * 60 + 30), target)
        assertEquals(DropAction.MoveBy("b", 1, -60), dropAction(source, target, 3))
    }

    @Test
    fun `scrolling during the move counts as movement`() {
        val b = blockUi(0, 9 * 60, 10 * 60)
        var scroll = 0
        val drag = state(b).apply { this.scroll = { scroll } }
        val source = DragSource.Move(b)
        drag.begin(source, Offset(90f, y(9 * 60 + 10)))
        scroll = 120 // Raster ist 2 h weitergescrollt, Finger steht still.
        val target = drag.target(geometry, scroll)!!
        assertEquals(11 * 60, target.startMin)
    }

    @Test
    fun `a move without change is no action`() {
        val b = blockUi(0, 9 * 60, 10 * 60)
        val drag = state(b)
        val source = DragSource.Move(b)
        drag.begin(source, Offset(90f, y(9 * 60 + 10)))
        drag.moveTo(Offset(92f, y(9 * 60 + 14)))
        assertNull(dropAction(source, drag.target(geometry, 0), 3))
    }

    @Test
    fun `resizing snaps the end and keeps at least 15 minutes`() {
        val b = blockUi(1, 9 * 60, 10 * 60)
        val drag = state(b)
        val source = DragSource.Resize(b)
        drag.begin(source, Offset(190f, y(10 * 60) - 4f))
        drag.moveTo(Offset(190f, y(11 * 60 + 40)))
        assertEquals(DropAction.Resize("b", 1, 11 * 60 + 45), dropAction(source, drag.target(geometry, 0), 3))
        drag.moveTo(Offset(190f, y(8 * 60)))
        assertEquals(DropAction.Resize("b", 1, 9 * 60 + 15), dropAction(source, drag.target(geometry, 0), 3))
        drag.moveTo(Offset(190f, y(10 * 60 + 5)))
        assertNull(dropAction(source, drag.target(geometry, 0), 3))
    }

    @Test
    fun `pressing the priority ring of a tray row starts no drag (W21)`() {
        val drag = state()
        drag.ringBounds["t"] = Rect(28f, 721f, 76f, 769f)
        assertNull(drag.hit(Offset(50f, 745f)))
        // Daneben (Griff, Titel) hebt die Zeile weiter an.
        assertTrue(drag.hit(Offset(10f, 745f))!!.source is DragSource.NewTask)
        assertTrue(drag.hit(Offset(200f, 745f))!!.source is DragSource.NewTask)
    }
}

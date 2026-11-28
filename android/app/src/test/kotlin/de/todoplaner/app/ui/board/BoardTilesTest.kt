package de.todoplaner.app.ui.board

import de.todoplaner.app.project
import de.todoplaner.app.section
import de.todoplaner.app.task
import de.todoplaner.app.ui.list.effectiveViewMode
import de.todoplaner.app.ui.list.phoneViewMode
import de.todoplaner.app.ui.list.withPhoneViewMode
import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.model.ViewMode
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Board als Kacheln (W23, UI-LEITFADEN „Vorgaben für AP30“). */
class BoardTilesTest {
    @Test
    fun `column count from the width with at least 300 dp per tile`() {
        assertEquals(1, tileColumnCount(0f))
        assertEquals(1, tileColumnCount(Float.NaN))
        assertEquals(1, tileColumnCount(299f))
        assertEquals(1, tileColumnCount(611f))
        // (612 + 12) / 312 = 2
        assertEquals(2, tileColumnCount(612f))
        assertEquals(2, tileColumnCount(923f))
        assertEquals(3, tileColumnCount(924f))
        // Tablet quer: 1280 dp − 2 × 12 dp Rand.
        assertEquals(4, tileColumnCount(1256f))
    }

    @Test
    fun `tiles go into the shortest column, a tie goes left`() {
        val layout = placeTiles(listOf(100f, 50f, 50f, 40f, 30f), columns = 3, gap = 12f)
        assertEquals(listOf(0, 1, 2, 1, 2), layout.placements.map { it.column })
        assertEquals(listOf(0f, 0f, 0f, 62f, 62f), layout.placements.map { it.top })
        assertEquals(102f, layout.height)

        // Eine Spalte (Handy): untereinander in Abschnittsreihenfolge.
        val phone = placeTiles(listOf(100f, 50f), columns = 1, gap = 12f)
        assertEquals(listOf(0, 0), phone.placements.map { it.column })
        assertEquals(listOf(0f, 112f), phone.placements.map { it.top })
        assertEquals(162f, phone.height)
        assertEquals(0f, placeTiles(emptyList(), 3).height)
    }

    @Test
    fun `fixed columns keep the assignment, only the tops follow the heights`() {
        val layout = placeTiles(listOf(300f, 50f, 50f), columns = 2, gap = 12f, fixed = listOf(1, 0, 0))
        assertEquals(listOf(1, 0, 0), layout.placements.map { it.column })
        assertEquals(listOf(0f, 0f, 62f), layout.placements.map { it.top })
        // Passt die Vorgabe nicht, wird neu verteilt.
        assertEquals(listOf(0, 1), placeTiles(listOf(10f, 10f), columns = 2, fixed = listOf(0, 5)).placements.map { it.column })
    }

    @Test
    fun `tile order is the section order, add section last`() {
        val data = DataSnapshot(
            projects = listOf(project("P")),
            sections = listOf(section("B", "P", 2048.0), section("A", "P", 1024.0), section("C", "P", 3072.0)),
            tasks = listOf(task("t", projectId = "P")),
        )
        val columns = buildBoard(data, "P")
        assertEquals(listOf("-", "A", "B", "C", ADD_TILE_KEY), boardTileKeys(columns.map { it.sectionId }, readOnly = false))
        assertEquals(listOf("-", "A", "B", "C"), boardTileKeys(columns.map { it.sectionId }, readOnly = true))
        // Die Verteilung liefert die Lage je Kachel in derselben Reihenfolge, auch wenn sie versetzt stehen.
        val layout = placeTiles(listOf(400f, 50f, 50f, 50f, 48f), columns = 2, gap = 12f)
        assertEquals(listOf(0, 1, 1, 1, 1), layout.placements.map { it.column })
    }

    @Test
    fun `the distribution stays fixed while dragging and is redone after the drop`() {
        val arranger = TileArranger()
        val keys = listOf("-", "A", "B")
        // Ziehbeginn: einmal neu verteilt, mit „Ohne Abschnitt“ als neuer Kachel.
        val start = arranger.arrange(keys, listOf(50f, 300f, 60f), columns = 2, gap = 12f, dragging = true)
        assertEquals(listOf(0, 1, 0), start.placements.map { it.column })
        // Während des Ziehens wächst „Ohne Abschnitt“ stark: die Zuordnung bleibt.
        val during = arranger.arrange(keys, listOf(500f, 300f, 60f), columns = 2, gap = 12f, dragging = true)
        assertEquals(listOf(0, 1, 0), during.placements.map { it.column })
        assertEquals(512f, during.placements[2].top)
        // Nach dem Ablegen wird neu verteilt.
        val after = arranger.arrange(keys, listOf(500f, 300f, 60f), columns = 2, gap = 12f, dragging = false)
        assertEquals(listOf(0, 1, 1), after.placements.map { it.column })
    }

    @Test
    fun `phone view mode entries - local entry wins, otherwise project viewMode`() {
        assertNull(phoneViewMode(emptySet(), "P"))
        assertNull(phoneViewMode(setOf("P=kanban", "Q=board"), "P"))
        assertEquals(ViewMode.BOARD, phoneViewMode(setOf("P=board"), "P"))
        assertEquals(setOf("Q=board", "P=list"), withPhoneViewMode(setOf("Q=board", "P=board"), "P", ViewMode.LIST))
        assertEquals(ViewMode.BOARD, effectiveViewMode(ViewMode.LIST, setOf("P=board"), "P", wide = false))
        assertEquals(ViewMode.BOARD, effectiveViewMode(ViewMode.BOARD, emptySet(), "P", wide = false))
        assertEquals(ViewMode.LIST, effectiveViewMode(ViewMode.LIST, setOf("P=board"), "P", wide = true))
    }
}

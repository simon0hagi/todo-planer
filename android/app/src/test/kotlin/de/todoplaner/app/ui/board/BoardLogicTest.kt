package de.todoplaner.app.ui.board

import de.todoplaner.app.T0
import de.todoplaner.app.project
import de.todoplaner.app.section
import de.todoplaner.app.task
import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.model.Section
import de.todoplaner.core.model.Task
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Gleiche Fälle wie web/src/features/board/logic.test.ts. */
class BoardLogicTest {
    private fun data(tasks: List<Task>, sections: List<Section> = listOf(section("A", "P", 1024.0), section("B", "P", 2048.0))) =
        DataSnapshot(projects = listOf(project("P")), sections = sections, tasks = tasks)

    private fun board(d: DataSnapshot, all: Boolean = false) = buildBoard(d, "P", showEmptyUnsectioned = all)
    private fun BoardColumn.ids() = tasks.map { it.id }
    private fun List<Task>.summary() = map { Triple(it.id, it.sectionId, it.sortOrder) }

    @Test
    fun `columns by section order, cards by sortOrder and id, only open top-level tasks`() {
        val d = data(
            listOf(
                task("a2", projectId = "P", sectionId = "A", sortOrder = 2048.0),
                task("a1", projectId = "P", sectionId = "A", sortOrder = 1024.0),
                task("a0", projectId = "P", sectionId = "A", sortOrder = 1024.0),
                task("done", projectId = "P", sectionId = "A", completedAt = T0),
                task("sub", projectId = "P", sectionId = "A", parentId = "a1"),
                task("gone", projectId = "P", sectionId = "B").copy(deleted = true),
                task("other", projectId = "Q", sectionId = "B"),
            ),
            listOf(section("B", "P", 1024.0), section("A", "P", 512.0)),
        )
        val cols = board(d)
        assertEquals(listOf("A", "B"), cols.map { it.sectionId })
        assertEquals(listOf("a0", "a1", "a2"), cols[0].ids())
        assertEquals(emptyList<String>(), cols[1].ids())
    }

    @Test
    fun `unsectioned first only with tasks, without sections or while dragging`() {
        val withTask = board(data(listOf(task("x", projectId = "P"), task("y", projectId = "P", sectionId = "unknown"))))
        assertEquals(listOf(null, "A", "B"), withTask.map { it.sectionId })
        assertEquals(listOf("x", "y"), withTask[0].ids())
        assertEquals(listOf("A", "B"), board(data(emptyList())).map { it.sectionId })
        assertEquals(listOf(null, "A", "B"), board(data(emptyList()), all = true).map { it.sectionId })
        assertEquals(listOf<String?>(null), board(data(emptyList(), emptyList())).map { it.sectionId })
    }

    private fun base() = data(
        listOf(
            task("u1", projectId = "P", sortOrder = 1024.0),
            task("a1", projectId = "P", sectionId = "A", sortOrder = 1024.0),
            task("a2", projectId = "P", sectionId = "A", sortOrder = 2048.0),
            task("a3", projectId = "P", sectionId = "A", sortOrder = 3072.0),
            task("b1", projectId = "P", sectionId = "B", sortOrder = 1024.0),
            task("b2", projectId = "P", sectionId = "B", sortOrder = 2048.0),
            task("s1", projectId = "P", sectionId = "A", parentId = "a1", sortOrder = 1024.0),
            task("s2", projectId = "P", sectionId = "A", parentId = "a1", sortOrder = 2048.0, completedAt = T0),
            task("s3", projectId = "P", sectionId = "A", parentId = "a1").copy(deleted = true),
        ),
    )

    @Test
    fun `reorders within a column like the list`() {
        val d = base()
        val changes = moveCardChanges(d, board(d, true), "a3", CardTarget("A", 0))
        assertEquals(listOf(Triple("a3", "A", 0.0)), changes.summary())
    }

    @Test
    fun `moves into another column between neighbours, subtasks follow`() {
        val d = base()
        val changes = moveCardChanges(d, board(d, true), "a1", CardTarget("B", 1))
        assertEquals(
            listOf(Triple("a1", "B", 1536.0), Triple("s1", "B", 1024.0), Triple("s2", "B", 2048.0)),
            changes.summary(),
        )
    }

    @Test
    fun `moves to the start, the end and into unsectioned`() {
        val d = base()
        val cols = board(d, true)
        assertEquals(Triple("b2", "A", 0.0), moveCardChanges(d, cols, "b2", CardTarget("A", 0)).summary().first())
        assertEquals(Triple("b2", "A", 4096.0), moveCardChanges(d, cols, "b2", CardTarget("A", null)).summary().first())
        assertEquals(Triple("a2", null, 2048.0), moveCardChanges(d, cols, "a2", CardTarget(null, null)).summary().first())
        val empty = data(listOf(task("a1", projectId = "P", sectionId = "A", sortOrder = 7.0)))
        assertEquals(Triple("a1", "B", 1024.0), moveCardChanges(empty, board(empty, true), "a1", CardTarget("B", 0)).summary().first())
    }

    @Test
    fun `renumbers the target column when the gap is too small`() {
        val d = data(
            listOf(
                task("a1", projectId = "P", sectionId = "A", sortOrder = 1.0),
                task("b1", projectId = "P", sectionId = "B", sortOrder = 1.0),
                task("b2", projectId = "P", sectionId = "B", sortOrder = 1.0000000001),
            ),
        )
        val changes = moveCardChanges(d, board(d), "a1", CardTarget("B", 1))
        assertEquals(
            listOf(Triple("b1", "B", 1024.0), Triple("a1", "B", 2048.0), Triple("b2", "B", 3072.0)),
            changes.summary(),
        )
    }

    @Test
    fun `nothing for unknown cards, unknown columns or no change`() {
        val d = base()
        val cols = board(d, true)
        assertTrue(moveCardChanges(d, cols, "nope", CardTarget("A", 0)).isEmpty())
        assertTrue(moveCardChanges(d, cols, "a1", CardTarget("Z", 0)).isEmpty())
        assertTrue(moveCardChanges(d, cols, "a1", CardTarget("A", 0)).isEmpty())
        assertTrue(isNoOp(cols, "a1", CardTarget("A", 0)))
        assertTrue(isNoOp(cols, "a3", CardTarget("A", null)))
        assertFalse(isNoOp(cols, "a1", CardTarget("B", 0)))
    }

    @Test
    fun `steps within the column and describes the new place`() {
        val d = data(
            listOf(
                task("a1", projectId = "P", sectionId = "A", sortOrder = 1.0),
                task("a2", projectId = "P", sectionId = "A", sortOrder = 2.0),
                task("b1", projectId = "P", sectionId = "B", sortOrder = 1.0),
            ),
        )
        val cols = board(d, true)
        assertEquals(CardTarget("A", 1), stepTarget(cols, "a1", 1))
        assertEquals(CardTarget("A", 0), stepTarget(cols, "a2", -1))
        assertNull(stepTarget(cols, "a1", -1))
        assertNull(stepTarget(cols, "b1", 1))
        assertEquals(MovePlace(false, 1, 2), movePlace(cols, "a1", CardTarget("B", 0)))
        assertEquals(MovePlace(false, 2, 2), movePlace(cols, "a1", CardTarget("B", null)))
        assertEquals(MovePlace(true, 2, 2), movePlace(cols, "a1", CardTarget("A", 1)))
        assertEquals(MovePlace(false, 1, 1), movePlace(cols, "b1", CardTarget(null, null)))
    }

    @Test
    fun `target under the finger`() {
        val geometry = listOf(
            ColumnGeometry(null, Box(0f, 0f, 280f, 500f), emptyList()),
            ColumnGeometry(
                "A", Box(300f, 0f, 580f, 500f),
                listOf("a1" to Box(300f, 50f, 580f, 100f), "a2" to Box(300f, 110f, 580f, 160f), "a3" to Box(300f, 170f, 580f, 220f)),
            ),
        )
        assertEquals(CardTarget(null, 0), targetAt(geometry, 10f, 300f, "a1"))
        assertEquals(CardTarget("A", 0), targetAt(geometry, 400f, 10f, "a1"))
        assertEquals(CardTarget("A", 2), targetAt(geometry, 400f, 140f, "x"))
        assertEquals(CardTarget("A", 1), targetAt(geometry, 400f, 140f, "a1"))
        assertEquals(CardTarget("A", 2), targetAt(geometry, 295f, 400f, "a1"))
        assertEquals(CardTarget("A", 3), targetAt(geometry, 2000f, 400f, "x"))
        assertNull(targetAt(emptyList(), 0f, 0f, "x"))
    }
}

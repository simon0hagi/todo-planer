package de.todoplaner.app.domain

import de.todoplaner.app.T0
import de.todoplaner.app.task
import de.todoplaner.core.model.DataSnapshot
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate

/** Zur Unteraufgabe bzw. Hauptaufgabe machen (AP27, W14). */
class IndentLogicTest {
    @Test
    fun `level follows the horizontal drag of 32 dp`() {
        assertEquals(32, INDENT_DP)
        assertEquals(DragLevel.SAME, dragLevel(31f, isSubtask = false, canIndent = true))
        assertEquals(DragLevel.CHILD, dragLevel(32f, isSubtask = false, canIndent = true))
        assertEquals(DragLevel.SAME, dragLevel(80f, isSubtask = false, canIndent = false))
        assertEquals(DragLevel.MAIN, dragLevel(-32f, isSubtask = true, canIndent = false))
        assertEquals(DragLevel.SAME, dragLevel(50f, isSubtask = true, canIndent = false))
    }

    @Test
    fun `tasks with subtasks cannot be indented`() {
        val data = DataSnapshot(tasks = listOf(task("a"), task("b"), task("s", parentId = "b")))
        assertTrue(canIndent(data, "a"))
        assertFalse(canIndent(data, "b"))
        assertFalse(canIndent(data, "s"))
        assertEquals(emptyList<Any>(), parentCandidates(data, "b"))
        assertEquals("a", parentFor(data, "a")?.id)
        assertEquals("b", parentFor(data, "s")?.id)
    }

    @Test
    fun `indent takes project and section of the parent, at the end of its subtasks`() {
        val deadline = LocalDate.of(2026, 12, 1)
        val data = DataSnapshot(
            tasks = listOf(
                task("p", projectId = "P", sectionId = "S", sortOrder = 1.0),
                task("c", projectId = "P", sectionId = "S", parentId = "p", sortOrder = 5.0),
                task("x", projectId = "P", sectionId = "T", sortOrder = 3.0, deadline = deadline),
            ),
        )
        val moved = makeSubtaskChanges(data, "x", "p").single()
        assertEquals("p", moved.parentId)
        assertEquals("P", moved.projectId)
        assertEquals("S", moved.sectionId)
        assertEquals(5.0 + 1024.0, moved.sortOrder, 0.0)
        assertEquals(deadline, moved.deadlineDate)
        assertEquals(emptyList<Any>(), makeSubtaskChanges(data, "p", "x"))
        assertEquals(emptyList<Any>(), makeSubtaskChanges(data, "x", "c"))
    }

    @Test
    fun `outdent places the task right after its former parent`() {
        val data = DataSnapshot(
            tasks = listOf(
                task("p", projectId = "P", sectionId = "S", sortOrder = 1.0),
                task("q", projectId = "P", sectionId = "S", sortOrder = 3.0),
                task("s", projectId = "P", sectionId = "S", parentId = "p", sortOrder = 10.0),
            ),
        )
        val moved = makeMainTaskChanges(data, "s").single()
        assertEquals(null, moved.parentId)
        assertEquals("S", moved.sectionId)
        assertEquals(2.0, moved.sortOrder, 0.0)
        assertEquals(emptyList<Any>(), makeMainTaskChanges(data, "p"))
    }

    @Test
    fun `outdent renumbers when there is no room`() {
        val data = DataSnapshot(
            tasks = listOf(task("p", sortOrder = 1.0), task("q", sortOrder = 1.0 + 1e-12), task("s", parentId = "p", sortOrder = 1.0)),
        )
        val orders = makeMainTaskChanges(data, "s").associate { it.id to it.sortOrder }
        assertEquals(mapOf("p" to 1024.0, "s" to 2048.0, "q" to 3072.0), orders)
    }

    @Test
    fun `parent choices are open main tasks of the same folder`() {
        val data = DataSnapshot(
            tasks = listOf(
                task("x", projectId = "P", sortOrder = 1.0),
                task("b", projectId = "P", sortOrder = 3.0),
                task("a", projectId = "P", sortOrder = 2.0),
                task("done", projectId = "P", completedAt = T0),
                task("other", projectId = "Q"),
                task("inbox"),
                task("sub", projectId = "P", parentId = "a"),
            ),
        )
        assertEquals(listOf("a", "b"), parentCandidates(data, "x").map { it.id })
    }
}

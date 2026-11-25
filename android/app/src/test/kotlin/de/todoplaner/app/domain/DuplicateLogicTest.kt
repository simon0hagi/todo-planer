package de.todoplaner.app.domain

import de.todoplaner.app.T0
import de.todoplaner.app.project
import de.todoplaner.app.task
import de.todoplaner.app.ui.board.buildBoardState
import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.model.Task
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.Instant
import java.time.LocalDate

/** Kopie (W9) und Unteraufgaben der Board-Karten (W11), AP27. */
class DuplicateLogicTest {
    private val now = Instant.parse("2026-11-25T10:00:00Z")
    private fun ids(): () -> String {
        var n = 0
        return { "n${++n}" }
    }

    @Test
    fun `copy id and place between original and neighbour`() {
        val data = DataSnapshot(tasks = listOf(task("a", sortOrder = 1.0), task("b", sortOrder = 2.0)))
        val result = duplicateChanges(data, "a", now, ids())!!
        assertEquals("n1", result.copyId)
        assertEquals(1, result.changes.size)
        assertEquals(1.5, (result.changes.single() as Task).sortOrder, 0.0)
    }

    @Test
    fun `renumbers the group when there is no room`() {
        val data = DataSnapshot(
            tasks = listOf(task("a", sortOrder = 1.0), task("b", sortOrder = 1.0 + 1e-12), task("c", sortOrder = 5.0)),
        )
        val result = duplicateChanges(data, "a", now, ids())!!
        val orders = result.changes.filterIsInstance<Task>().associate { it.id to it.sortOrder }
        assertEquals(mapOf("a" to 1024.0, "n1" to 2048.0, "b" to 3072.0, "c" to 4096.0), orders)
    }

    @Test
    fun `unknown or deleted task gives nothing`() {
        assertNull(duplicateChanges(DataSnapshot(tasks = listOf(task("a").copy(deleted = true))), "a", now, ids()))
        assertNull(duplicateChanges(DataSnapshot(), "x", now, ids()))
    }

    @Test
    fun `board cards list all subtasks in order, done ones included`() {
        val data = DataSnapshot(
            projects = listOf(project("p")),
            tasks = listOf(
                task("a", projectId = "p"),
                task("s2", title = "Zwei", projectId = "p", parentId = "a", sortOrder = 2.0, completedAt = T0),
                task("s1", title = "Eins", projectId = "p", parentId = "a", sortOrder = 1.0),
            ),
        )
        val card = buildBoardState(data, "p", LocalDate.of(2026, 11, 25)).columns.flatMap { it.cards }.single()
        assertEquals(listOf("Eins", "Zwei"), card.subtasks.map { it.title })
        assertEquals(listOf(false, true), card.subtasks.map { it.completed })
        assertEquals(1, card.subtasksDone)
        assertEquals(2, card.subtasksTotal)
    }
}

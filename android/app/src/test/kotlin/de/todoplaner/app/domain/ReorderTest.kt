package de.todoplaner.app.domain

import de.todoplaner.app.label
import de.todoplaner.app.project
import de.todoplaner.app.section
import de.todoplaner.app.task
import de.todoplaner.core.model.DataSnapshot
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant
import java.time.LocalDate

class ReorderTest {
    private val list = listOf(Ordered("a", 1024.0), Ordered("b", 2048.0), Ordered("c", 3072.0))

    @Test
    fun `moving between two neighbours takes the mean`() {
        assertEquals(mapOf("c" to 1536.0), reorder(list, "c", 1))
    }

    @Test
    fun `moving to the start and to the end`() {
        assertEquals(mapOf("c" to 0.0), reorder(list, "c", 0))
        assertEquals(mapOf("a" to 4096.0), reorder(list, "a", 2))
        assertEquals(mapOf("a" to 4096.0), reorder(list, "a", 99))
    }

    @Test
    fun `no change when the position stays the same or the id is unknown`() {
        assertTrue(reorder(list, "b", 1).isEmpty())
        assertTrue(reorder(list, "x", 0).isEmpty())
    }

    @Test
    fun `too small a gap renumbers the list`() {
        val tight = listOf(Ordered("a", 1.0), Ordered("b", 1.0000001), Ordered("c", 5.0))
        assertEquals(mapOf("a" to 1024.0, "c" to 2048.0, "b" to 3072.0), reorder(tight, "c", 1))
    }

    @Test
    fun `new element goes to the end`() {
        assertEquals(1024.0, sortOrderAtEnd(emptyList()), 0.0)
        assertEquals(4096.0, sortOrderAtEnd(listOf(1024.0, 3072.0)), 0.0)
    }

    @Test
    fun `siblings are the visible tasks of the same section or parent`() {
        val data = DataSnapshot(
            projects = listOf(project("p1")),
            sections = listOf(section("s1", "p1")),
            tasks = listOf(
                task("a", projectId = "p1", sortOrder = 2.0),
                task("b", projectId = "p1", sortOrder = 1.0),
                task("c", projectId = "p1", sectionId = "s1"),
                task("d", projectId = "p1", completedAt = Instant.parse("2026-01-02T00:00:00Z")),
                task("a1", projectId = "p1", parentId = "a", sortOrder = 2.0),
                task("a2", projectId = "p1", parentId = "a", sortOrder = 1.0),
                task("inbox"),
                task("ghost", projectId = "gone"),
            ),
        )
        fun ids(id: String) = siblingsOf(data, data.tasks.first { it.id == id }).map { it.id }
        assertEquals(listOf("b", "a"), ids("a"))
        assertEquals(listOf("c"), ids("c"))
        assertEquals(listOf("a2", "a1"), ids("a1"))
        // Unbekanntes Projekt zählt als Eingang (DATENMODELL.md, Robustheit).
        assertEquals(listOf("ghost", "inbox"), ids("inbox"))
    }

    @Test
    fun `label view and search`() {
        val data = DataSnapshot(
            labels = listOf(label("l1")),
            tasks = listOf(
                task("late", labelIds = listOf("l1"), deadline = LocalDate.of(2026, 12, 1)),
                task("soon", labelIds = listOf("l1"), deadline = LocalDate.of(2026, 11, 20)),
                task("none", title = "Brot", labelIds = listOf("l1")),
                task("done", title = "Brot alt", labelIds = listOf("l1"), completedAt = Instant.parse("2026-01-02T00:00:00Z")),
                task("other", description = "mit BROT in der Beschreibung"),
            ),
        )
        val today = LocalDate.of(2026, 11, 16)
        assertEquals(listOf("soon", "late", "none"), labelView(data, "l1", today))
        assertTrue(labelView(data, "unknown", today).isEmpty())
        // Vorgabe ohne Erledigte; mit „Erledigte einbeziehen“ folgen sie den offenen (AP22).
        assertEquals(listOf("none", "other"), searchTasks(data, " brot "))
        assertEquals(listOf("none", "other", "done"), searchTasks(data, " brot ", includeDone = true))
        assertTrue(searchTasks(data, "  ").isEmpty())
    }
}

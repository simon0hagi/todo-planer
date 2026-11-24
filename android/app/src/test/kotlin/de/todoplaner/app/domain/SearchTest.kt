package de.todoplaner.app.domain

import de.todoplaner.app.task
import de.todoplaner.core.model.DataSnapshot
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant
import java.time.LocalDate

/** Suche wie auf der Website (UI-LEITFADEN, Vorgaben für AP22). */
class SearchTest {
    private val done = Instant.parse("2026-11-01T00:00:00Z")

    private val data = DataSnapshot(
        tasks = listOf(
            task("a", title = "Brot a", sortOrder = 3.0),
            task("b", title = "Brot b", sortOrder = 1.0, priority = 1, deadline = LocalDate.of(2026, 12, 1)),
            task("c", title = "Brot c", sortOrder = 0.0, completedAt = done),
            task("d", title = "Brot d", sortOrder = 2.0, completedAt = done, priority = 1),
            // Offene Unteraufgabe unter offener Elternaufgabe: sichtbar, flach in der Liste.
            task("sub", title = "Brot sub", sortOrder = 5.0, parentId = "a"),
            // Offene Unteraufgabe unter erledigter Elternaufgabe: nicht sichtbar.
            task("hidden", title = "Brot hidden", sortOrder = -1.0, parentId = "c"),
            task("gone", title = "Brot gone").copy(deleted = true),
            task("orphan", title = "Brot orphan", parentId = "nope"),
            task("delParent", title = "Brot parent", completedAt = done).copy(deleted = true),
            task("underDeleted", title = "Brot under", parentId = "delParent"),
            task("other", title = "Milch"),
        ),
    )

    @Test
    fun `without done only visible tasks, by sortOrder then id`() {
        assertEquals(listOf("b", "a", "sub"), searchTasks(data, "brot"))
    }

    @Test
    fun `with done the remaining hits follow the open ones`() {
        assertEquals(
            listOf("b", "a", "sub", "hidden", "c", "d"),
            searchTasks(data, "BROT", includeDone = true),
        )
    }

    @Test
    fun `the chosen sort applies inside both parts`() {
        assertEquals(listOf("b", "a", "sub"), searchTasks(data, "brot", order = byPriority))
        assertEquals(
            listOf("b", "a", "sub", "d", "hidden", "c"),
            searchTasks(data, "brot", includeDone = true, order = byPriority),
        )
    }

    @Test
    fun `the list without done is the start of the list with done`() {
        val without = searchTasks(data, "brot", order = byDeadline)
        val with = searchTasks(data, "brot", includeDone = true, order = byDeadline)
        assertEquals(without, with.take(without.size))
    }

    @Test
    fun `blank query finds nothing, also with done`() {
        assertTrue(searchTasks(data, "   ", includeDone = true).isEmpty())
        assertTrue(searchTasks(data, "gibtsnicht", includeDone = true).isEmpty())
    }
}

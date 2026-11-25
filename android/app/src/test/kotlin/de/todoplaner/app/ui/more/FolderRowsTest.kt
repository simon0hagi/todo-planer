package de.todoplaner.app.ui.more

import de.todoplaner.app.ui.manage.CatalogUiState
import de.todoplaner.app.ui.manage.ProjectItem
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Ordnerliste im Tab „Projekte“ (AP27, W7). */
class FolderRowsTest {
    @Test
    fun `inbox first, then projects in order, archived separately`() {
        val state = CatalogUiState(
            projects = listOf(ProjectItem("p1", "Arbeit", "teal", false, 3), ProjectItem("p2", "Haus", "red", false, 0)),
            archivedProjects = listOf(ProjectItem("a", "Alt", "blue", true, 1)),
            inboxCount = 4,
        )
        val (main, archived) = folderRows(state)
        assertEquals(listOf(null, "p1", "p2"), main.map { it.projectId })
        assertEquals(4, main.first().count)
        assertNull(main.first().name)
        assertEquals(listOf(3, 0), main.drop(1).map { it.count })
        assertEquals(listOf("a"), archived.map { it.projectId })
        assertTrue(archived.single().archived)
    }

    @Test
    fun `inbox is there without any project`() {
        val (main, archived) = folderRows(CatalogUiState())
        assertEquals(1, main.size)
        assertNull(main.single().projectId)
        assertTrue(archived.isEmpty())
    }
}

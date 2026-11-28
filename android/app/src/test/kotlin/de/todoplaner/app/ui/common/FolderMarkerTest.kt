package de.todoplaner.app.ui.common

import de.todoplaner.app.BERLIN
import de.todoplaner.app.T0
import de.todoplaner.app.domain.planner.TrayGroupKind
import de.todoplaner.app.label
import de.todoplaner.app.project
import de.todoplaner.app.ui.planner.trayGroupMarker
import de.todoplaner.app.ui.sidebar.SidebarEntry
import de.todoplaner.app.ui.sidebar.SidebarTarget
import de.todoplaner.app.ui.sidebar.buildSidebar
import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.model.Filter
import de.todoplaner.core.model.FilterCriteria
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.LocalDate

/** W21: Projekte mit Ordner-Symbol statt Farbpunkt; Labels und Filter behalten den Punkt. */
class FolderMarkerTest {
    @Test
    fun `sidebar - projects show a folder, filters and labels a dot`() {
        val filter = Filter(
            id = "f", createdAt = T0, updatedAt = T0, name = "Wichtig", color = "red", sortOrder = 1.0,
            criteria = FilterCriteria(priorities = listOf(1)),
        )
        val data = DataSnapshot(projects = listOf(project("p", name = "Uni")), labels = listOf(label("l")), filters = listOf(filter))
        val items = buildSidebar(data, LocalDate.of(2026, 11, 28), BERLIN).filterIsInstance<SidebarEntry.Item>()
        assertEquals(
            mapOf(
                SidebarTarget.Kind.FILTER to ColorMarker.DOT,
                SidebarTarget.Kind.PROJECT to ColorMarker.FOLDER,
                SidebarTarget.Kind.LABEL to ColorMarker.DOT,
            ),
            items.associate { it.target.kind to it.marker },
        )
    }

    @Test
    fun `planner tray - project groups show a folder, inbox its own icon, sections none`() {
        assertEquals(ColorMarker.FOLDER, trayGroupMarker(TrayGroupKind.PROJECT))
        assertNull(trayGroupMarker(TrayGroupKind.INBOX))
        assertNull(trayGroupMarker(TrayGroupKind.SECTION))
    }
}

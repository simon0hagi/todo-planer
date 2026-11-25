package de.todoplaner.app.ui.sidebar

import de.todoplaner.app.BERLIN
import de.todoplaner.app.T0
import de.todoplaner.app.label
import de.todoplaner.app.project
import de.todoplaner.app.task
import de.todoplaner.app.ui.nav.CompletedRoute
import de.todoplaner.app.ui.nav.InboxRoute
import de.todoplaner.app.ui.nav.LabelRoute
import de.todoplaner.app.ui.nav.ProjectRoute
import de.todoplaner.app.ui.nav.ProjectsRoute
import de.todoplaner.app.ui.nav.TrashRoute
import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.model.Filter
import de.todoplaner.core.model.FilterCriteria
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate

/** Inhalt der Seitenleiste (UI-LEITFADEN „Vorgaben für AP26“). */
class SidebarModelTest {
    private val today = LocalDate.of(2026, 11, 25)

    private fun filter(id: String, name: String, sortOrder: Double) = Filter(
        id = id, createdAt = T0, updatedAt = T0, name = name, color = "red", sortOrder = sortOrder,
        criteria = FilterCriteria(priorities = listOf(1)),
    )

    private fun snapshot(
        tasks: List<de.todoplaner.core.model.Task> = emptyList(),
        projects: List<de.todoplaner.core.model.Project> = emptyList(),
        labels: List<de.todoplaner.core.model.Label> = emptyList(),
        filters: List<Filter> = emptyList(),
    ) = DataSnapshot(tasks = tasks, projects = projects, labels = labels, filters = filters)

    @Test
    fun `views come first, without inbox, completed and trash (AP27)`() {
        val views = buildSidebar(snapshot(), today, BERLIN).take(4).map { (it as SidebarEntry.View).target }
        assertEquals(
            listOf(SidebarTarget.TODAY, SidebarTarget.UPCOMING, SidebarTarget.PLANNER, SidebarTarget.SEARCH),
            views,
        )
        val all = buildSidebar(snapshot(), today, BERLIN).filterIsInstance<SidebarEntry.View>().map { it.target }
        assertFalse(SidebarTarget.COMPLETED in all)
        assertFalse(SidebarTarget.TRASH in all)
    }

    @Test
    fun `groups follow as filters, projects, labels with headers`() {
        val entries = buildSidebar(
            snapshot(
                projects = listOf(project("p1", "Haus", sortOrder = 2.0), project("p0", "Arbeit", sortOrder = 1.0)),
                labels = listOf(label("zz").copy(name = "zuhause"), label("aa").copy(name = "Anruf")),
                filters = listOf(filter("f2", "Später", 2.0), filter("f1", "Dringend", 1.0)),
            ),
            today, BERLIN,
        ).drop(4)
        assertEquals(
            listOf(
                "h-FILTERS", "i-FILTER-f1", "i-FILTER-f2",
                "h-PROJECTS", "v-INBOX", "i-PROJECT-p0", "i-PROJECT-p1",
                "h-LABELS", "i-LABEL-aa", "i-LABEL-zz",
            ),
            entries.map { it.key },
        )
        val project = entries.filterIsInstance<SidebarEntry.Item>().first { it.target.id == "p0" }
        assertEquals("Arbeit", project.name)
        assertEquals("teal", project.color)
    }

    @Test
    fun `archived and deleted projects are missing, empty projects show a hint`() {
        val entries = buildSidebar(
            snapshot(projects = listOf(project("a", archived = true), project("d").copy(deleted = true))),
            today, BERLIN,
        )
        assertTrue(entries.none { it is SidebarEntry.Item })
        assertTrue(entries.contains(SidebarEntry.Empty(SidebarGroup.PROJECTS)))
    }

    @Test
    fun `inbox and today count like their views, without tasks not yet started`() {
        val entries = buildSidebar(
            snapshot(
                projects = listOf(project("p")),
                tasks = listOf(
                    task("inbox"),
                    task("later").copy(startDate = today.plusDays(2)),
                    task("due", projectId = "p", deadline = today),
                    task("overdue", deadline = today.minusDays(1)),
                    task("future", projectId = "p", deadline = today.plusDays(3)),
                    task("done", deadline = today, completedAt = T0),
                    task("sub", parentId = "inbox"),
                ),
            ),
            today, BERLIN,
        )
        val counts = entries.filterIsInstance<SidebarEntry.View>().associate { it.target to it.count }
        // Eingang: inbox, overdue (ohne Projekt, ohne Unteraufgabe, ohne „later“, ohne Erledigtes)
        assertEquals(2, counts[SidebarTarget.INBOX])
        // Heute: überfällig + heute fällig
        assertEquals(2, counts[SidebarTarget.TODAY])
        assertNull(counts[SidebarTarget.UPCOMING])
        assertNull(counts[SidebarTarget.PLANNER])
    }

    @Test
    fun `targets lead to their pages and only views keep their state`() {
        assertEquals(InboxRoute, SidebarTarget.INBOX.route())
        assertEquals(CompletedRoute, SidebarTarget.COMPLETED.route())
        assertEquals(TrashRoute, SidebarTarget.TRASH.route())
        assertEquals(ProjectsRoute, SidebarGroup.PROJECTS.manage.route())
        assertEquals(ProjectRoute("p"), SidebarTarget(SidebarTarget.Kind.PROJECT, "p").route())
        assertEquals(LabelRoute("l"), SidebarTarget(SidebarTarget.Kind.LABEL, "l").route())
        assertTrue(SidebarTarget.TODAY.keepsState)
        assertFalse(SidebarTarget(SidebarTarget.Kind.PROJECT, "p").keepsState)
    }
}

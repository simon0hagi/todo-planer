package de.todoplaner.app.ui.list

import de.todoplaner.app.MainDispatcherRule
import de.todoplaner.app.TestContainer
import de.todoplaner.app.domain.SortMode
import de.todoplaner.app.label
import de.todoplaner.app.project
import de.todoplaner.app.section
import de.todoplaner.app.task
import de.todoplaner.core.model.Record
import de.todoplaner.core.model.TimeBlock
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime

class ListViewModelTest {
    @get:Rule
    val main = MainDispatcherRule()

    // Uhr: 2026-11-15 10:00 in Berlin.
    private val c by lazy { TestContainer() }
    private val today = LocalDate.of(2026, 11, 15)

    private fun write(vararg records: Record) = runBlocking { c.repository.write(records.toList()) }
    private fun ListViewModel.rows() = state.value.items.filterIsInstance<ListItem.Row>().map { it.task }
    private fun ListViewModel.ids() = rows().map { it.id }
    private fun ListViewModel.headers() = state.value.items.filterIsInstance<ListItem.Header>()

    @Test
    fun `today shows overdue first, then today, and follows data changes`() {
        val vm = ListViewModel(ListSpec.Today, c)
        assertTrue(vm.state.value.isEmpty)

        write(
            task("late", deadline = today.minusDays(2)),
            task("now", deadline = today, priority = 1),
            task("soon", deadline = today.plusDays(1)),
            task("none"),
        )
        assertEquals(listOf(HeaderKind.OVERDUE, HeaderKind.TODAY), vm.headers().map { it.kind })
        assertEquals(listOf("late", "now"), vm.ids())
        assertTrue(vm.rows().first().overdue)
        assertFalse(vm.rows().last().overdue)
        assertFalse(vm.state.value.isEmpty)
    }

    @Test
    fun `today moves on after midnight`() {
        write(task("now", deadline = today), task("soon", deadline = today.plusDays(1)))
        val vm = ListViewModel(ListSpec.Today, c)
        assertEquals(listOf("now"), vm.ids())

        // 23:30 UTC ist in Berlin schon der 16. November.
        c.clock.instant = Instant.parse("2026-11-15T23:30:00Z")
        assertEquals(today.plusDays(1), vm.state.value.today)
        assertEquals(listOf("now", "soon"), vm.ids())
        assertEquals(listOf(true, false), vm.rows().map { it.overdue })
    }

    @Test
    fun `a task planned for today appears in today`() {
        val start = Instant.parse("2026-11-15T13:00:00Z")
        write(task("planned"), TimeBlock("b", start, start, taskId = "planned", startAt = start, endAt = start.plusSeconds(1800)))
        val vm = ListViewModel(ListSpec.Today, c)
        assertEquals(listOf("planned"), vm.ids())
        assertEquals(LocalTime.of(14, 0), vm.rows().single().blockStart?.toLocalTime())
    }

    @Test
    fun `completing removes the task from the list`() {
        write(task("a", deadline = today), task("b", deadline = today))
        val vm = ListViewModel(ListSpec.Today, c)
        vm.toggleComplete("a")
        assertEquals(listOf("b"), vm.ids())
        assertNotNull(c.repository.snapshot.value.tasks.first { it.id == "a" }.completedAt)
    }

    @Test
    fun `inbox lists tasks without project in manual order with their subtasks`() {
        write(
            project("p"),
            task("b", sortOrder = 2048.0), task("a", sortOrder = 1024.0),
            task("a2", parentId = "a", sortOrder = 2.0), task("a1", parentId = "a", sortOrder = 1.0),
            task("done", parentId = "a", completedAt = Instant.parse("2026-11-01T00:00:00Z")),
            task("in project", projectId = "p"),
        )
        val vm = ListViewModel(ListSpec.Inbox, c)
        assertEquals(listOf("a", "a1", "a2", "b"), vm.ids())
        val parent = vm.rows().first()
        assertTrue(parent.hasChildren)
        assertEquals(1 to 3, parent.subtasksDone to parent.subtasksTotal)
        assertEquals(listOf(false, true, true, false), vm.rows().map { it.indented })

        vm.toggleCollapsed("a")
        assertEquals(listOf("a", "b"), vm.ids())
        assertTrue(vm.rows().first().collapsed)
    }

    @Test
    fun `reordering by menu and by dragging`() {
        write(task("a", sortOrder = 1024.0), task("b", sortOrder = 2048.0), task("c", sortOrder = 3072.0))
        val vm = ListViewModel(ListSpec.Inbox, c)
        assertEquals(listOf(false, true, true), vm.rows().map { it.canMoveUp })
        assertEquals(listOf(true, true, false), vm.rows().map { it.canMoveDown })

        vm.moveBy("a", 1)
        assertEquals(listOf("b", "a", "c"), vm.ids())

        // Ziehen: „c“ an die erste Stelle.
        vm.dropInGroup("c", listOf("c", "b", "a"))
        assertEquals(listOf("c", "b", "a"), vm.ids())
    }

    @Test
    fun `sorting by priority or deadline switches manual order off`() {
        write(
            task("low", sortOrder = 1.0, priority = 4, deadline = today),
            task("high", sortOrder = 2.0, priority = 1, deadline = today.plusDays(3)),
            task("mid", sortOrder = 3.0, priority = 2),
        )
        val vm = ListViewModel(ListSpec.Inbox, c)
        assertEquals(listOf("low", "high", "mid"), vm.ids())

        vm.setSortMode(SortMode.PRIORITY)
        assertEquals(listOf("high", "mid", "low"), vm.ids())
        assertTrue(vm.rows().none { it.canMoveUp || it.canMoveDown || it.groupKey != null })

        vm.setSortMode(SortMode.DEADLINE)
        assertEquals(listOf("low", "high", "mid"), vm.ids())
    }

    @Test
    fun `project view groups by section`() {
        write(
            project("p", name = "Arbeit"),
            section("s2", "p", sortOrder = 2048.0), section("s1", "p", sortOrder = 1024.0),
            task("free", projectId = "p"),
            task("in1", projectId = "p", sectionId = "s1"),
            task("sub", projectId = "p", sectionId = "s1", parentId = "in1"),
            task("in2", projectId = "p", sectionId = "s2"),
            task("lost", projectId = "p", sectionId = "gone"),
            task("elsewhere"),
        )
        val vm = ListViewModel(ListSpec.Project("p"), c)
        assertEquals("Arbeit", vm.state.value.project?.name)
        assertEquals(
            listOf("free", "lost", "h-s1", "in1", "sub", "h-s2", "in2", "add-section"),
            vm.state.value.items.map { if (it is ListItem.Row) it.task.id else it.key },
        )
        assertEquals(listOf(false to true, true to false), vm.headers().map { it.canMoveUp to it.canMoveDown })

        vm.toggleCollapsed("s:s1")
        assertEquals(listOf("free", "lost", "in2"), vm.ids())
        assertTrue(vm.headers().first().collapsed)

        vm.moveSection("s2", -1)
        assertEquals(listOf("h-s2", "h-s1"), vm.headers().map { it.key })
    }

    @Test
    fun `project actions and a deleted project`() {
        write(project("p"), task("t", projectId = "p"))
        val vm = ListViewModel(ListSpec.Project("p"), c)
        assertTrue(vm.projectHasContent())

        vm.addSection(" Planung ")
        assertEquals("Planung", vm.headers().single().name)
        vm.renameProject("Neu", "red")
        assertEquals("Neu" to "red", vm.state.value.project?.let { it.name to it.color })

        vm.deleteProject()
        assertTrue(vm.state.value.missing)
        assertNull(vm.state.value.project)
    }

    @Test
    fun `upcoming has one group per day, also for empty days`() {
        write(task("a", deadline = today.plusDays(1)), task("b", deadline = today.plusDays(3)), task("late", deadline = today.minusDays(1)))
        val vm = ListViewModel(ListSpec.Upcoming(days = 5), c)
        assertEquals((0L..4L).map { today.plusDays(it) }, vm.headers().map { it.date })
        assertEquals(listOf(0, 1, 0, 1, 0), vm.headers().map { it.count })
        assertEquals(listOf("a", "b"), vm.ids())
    }

    @Test
    fun `label view and search`() {
        write(
            label("l"), project("p", name = "Arbeit"),
            task("x", title = "Kundin anrufen", labelIds = listOf("l"), projectId = "p"),
            task("y", title = "Brot kaufen", labelIds = listOf("l"), deadline = today),
            task("z", title = "Brot backen", completedAt = Instant.parse("2026-11-01T00:00:00Z")),
        )
        val labelVm = ListViewModel(ListSpec.Label("l"), c)
        // Ohne gewählte Sortierung: Reihenfolge wie in den Projekten (sortOrder, id).
        assertEquals(listOf("x", "y"), labelVm.ids())
        labelVm.setSortMode(SortMode.DEADLINE)
        assertEquals(listOf("y", "x"), labelVm.ids())
        assertEquals("Arbeit", labelVm.rows().last().projectLabel?.name)
        assertEquals(listOf("l"), labelVm.rows().first().labels.map { it.name })

        val search = ListViewModel(ListSpec.Search, c)
        assertTrue(search.state.value.isEmpty)
        search.setQuery("BROT")
        assertEquals(listOf("y"), search.ids())
        search.setIncludeDone(true)
        assertEquals(listOf("y", "z"), search.ids())
        assertEquals(listOf(false, true), search.rows().map { it.completed })

        labelVm.deleteLabel()
        assertTrue(labelVm.state.value.missing)
    }

    @Test
    fun `search hides done tasks until include done is switched on, only for this search`() {
        write(
            task("open", title = "Brot kaufen", sortOrder = 2.0),
            task("done", title = "Brot backen", sortOrder = 1.0, completedAt = Instant.parse("2026-11-01T00:00:00Z")),
        )
        val search = ListViewModel(ListSpec.Search, c)
        assertFalse(search.state.value.includeDone)
        search.setQuery("brot")
        assertEquals(listOf("open"), search.ids())

        search.setIncludeDone(true)
        assertTrue(search.state.value.includeDone)
        assertEquals(listOf("open", "done"), search.ids())
        // Neuer Suchtext behält den Schalter in derselben Suche.
        search.setQuery("backen")
        assertEquals(listOf("done"), search.ids())
        // Datenänderung: wieder geöffnet rückt zu den offenen.
        search.setQuery("brot")
        search.toggleComplete("done")
        assertEquals(listOf("done", "open"), search.ids())

        search.setIncludeDone(false)
        assertEquals(listOf("done", "open"), search.ids())
        search.toggleComplete("open")
        assertEquals(listOf("done"), search.ids())

        // Eine neue Suche beginnt wieder ohne Erledigte (nicht gespeichert).
        val again = ListViewModel(ListSpec.Search, c)
        assertFalse(again.state.value.includeDone)
        again.setQuery("brot")
        assertEquals(listOf("done"), again.ids())
    }

    @Test
    fun `archived project is read only and restoring brings everything back`() {
        write(
            project("p", archived = true), section("s1", "p", 1024.0), section("s2", "p", 2048.0),
            task("free", projectId = "p", sortOrder = 1.0), task("free2", projectId = "p", sortOrder = 2.0),
            task("in1", projectId = "p", sectionId = "s1"),
            task("sub", projectId = "p", sectionId = "s1", parentId = "in1"),
            task("in2", projectId = "p", sectionId = "s2"),
        )
        val vm = ListViewModel(ListSpec.Project("p"), c)
        assertTrue(vm.state.value.readOnly)
        // Alles bleibt sichtbar, aber nichts ist umsortierbar und es gibt kein „Abschnitt hinzufügen“.
        assertEquals(listOf("free", "free2", "h-s1", "in1", "sub", "h-s2", "in2"), vm.state.value.items.map { if (it is ListItem.Row) it.task.id else it.key })
        assertTrue(vm.rows().all { it.groupKey == null && !it.canMoveUp && !it.canMoveDown })
        assertTrue(vm.headers().all { !it.canMoveUp && !it.canMoveDown })
        assertTrue(vm.state.value.items.none { it is ListItem.AddSection })
        // Ein-/Ausklappen bleibt erlaubt.
        vm.toggleCollapsed("s:s1")
        assertTrue(vm.headers().first().collapsed)
        vm.toggleCollapsed("s:s1")

        vm.setArchived(false)
        assertFalse(vm.state.value.readOnly)
        assertTrue(vm.state.value.items.any { it is ListItem.AddSection })
        assertEquals(listOf(false, true), vm.rows().filter { it.id.startsWith("free") }.map { it.canMoveUp })
        assertEquals("s:-", vm.rows().first().groupKey)
        assertEquals(listOf(false to true, true to false), vm.headers().map { it.canMoveUp to it.canMoveDown })
    }
}

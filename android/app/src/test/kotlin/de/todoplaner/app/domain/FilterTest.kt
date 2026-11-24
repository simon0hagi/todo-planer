package de.todoplaner.app.domain

import de.todoplaner.app.MainDispatcherRule
import de.todoplaner.app.T0
import de.todoplaner.app.TestContainer
import de.todoplaner.app.label
import de.todoplaner.app.project
import de.todoplaner.app.task
import de.todoplaner.app.ui.list.ListItem
import de.todoplaner.app.ui.list.ListSpec
import de.todoplaner.app.ui.list.ListViewModel
import de.todoplaner.app.ui.manage.buildCatalog
import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.model.DeadlineCriterion
import de.todoplaner.core.model.Filter
import de.todoplaner.core.model.FilterCriteria
import de.todoplaner.core.model.LabelMode
import de.todoplaner.core.model.Record
import de.todoplaner.core.model.ScheduledCriterion
import de.todoplaner.core.repo.SyncStatus
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import java.time.Instant
import java.time.LocalDate

/** Gespeicherte Filter (O6, AP15): Entwurf, Vorbelegung, Aktionen, Ansicht. */
class FilterTest {
    @get:Rule
    val main = MainDispatcherRule()

    // Uhr: 2026-11-15 10:00 in Berlin.
    private val c by lazy { TestContainer() }
    private val today = LocalDate.of(2026, 11, 15)

    private fun write(vararg records: Record) = runBlocking { c.repository.write(records.toList()) }
    private fun filter(id: String, criteria: FilterCriteria, sortOrder: Double = 1024.0, name: String = id) =
        Filter(id = id, createdAt = T0, updatedAt = T0, name = name, color = "violet", sortOrder = sortOrder, criteria = criteria)
    private fun ListViewModel.ids() = state.value.items.filterIsInstance<ListItem.Row>().map { it.task.id }

    @Test
    fun `draft omits unset criteria and empty lists`() {
        assertEquals(FilterCriteria(), criteriaFromDraft(FilterDraft(name = "x")))
        assertEquals(FilterCriteria(), criteriaFromDraft(FilterDraft(name = "x", labelMode = LabelMode.ALL)))
        assertEquals(
            FilterCriteria(priorities = listOf(1, 2), labelIds = listOf("l"), labelMode = LabelMode.ALL, scheduled = ScheduledCriterion.NO),
            criteriaFromDraft(FilterDraft(priorities = listOf(2, 1, 2), labelIds = listOf("l"), labelMode = LabelMode.ALL, scheduled = ScheduledCriterion.NO)),
        )
        val full = FilterCriteria(
            priorities = listOf(1), projectIds = listOf("inbox", "p"), labelIds = listOf("a", "b"),
            labelMode = LabelMode.ANY, deadline = DeadlineCriterion.NEXT7, scheduled = ScheduledCriterion.YES,
        )
        assertEquals(full, criteriaFromDraft(draftFromFilter(filter("f", full))))
    }

    @Test
    fun `prefill only when unambiguous`() {
        val data = DataSnapshot(
            projects = listOf(project("p"), project("arch", archived = true)),
            labels = listOf(label("l")),
        )
        assertEquals(FilterPrefill("p", "l", 2), prefillFromCriteria(FilterCriteria(projectIds = listOf("p"), labelIds = listOf("l"), priorities = listOf(2)), data))
        assertEquals(FilterPrefill(), prefillFromCriteria(FilterCriteria(projectIds = listOf("p", "inbox"), priorities = listOf(1, 2)), data))
        assertEquals(FilterPrefill(), prefillFromCriteria(FilterCriteria(projectIds = listOf("inbox")), data))
        assertEquals(FilterPrefill(), prefillFromCriteria(FilterCriteria(projectIds = listOf("arch"), labelIds = listOf("weg")), data))
    }

    @Test
    fun `create, update, move and delete with undo`() = runBlocking {
        val actions = c.catalogActions
        val a = actions.createFilter(FilterDraft(name = "  Eins ", priorities = listOf(1), deadline = DeadlineCriterion.NEXT7))
        val b = actions.createFilter(FilterDraft(name = "Zwei"))
        val stored = c.repository.snapshot.value.filters
        assertEquals(listOf("Eins", "Zwei"), sortedFilters(c.repository.snapshot.value).map { it.name })
        assertEquals(FilterCriteria(priorities = listOf(1), deadline = DeadlineCriterion.NEXT7), stored.first { it.id == a }.criteria)
        assertEquals(listOf(1024.0, 2048.0), stored.map { it.sortOrder })

        actions.moveFilter(b, -1)
        assertEquals(listOf(b, a), sortedFilters(c.repository.snapshot.value).map { it.id })

        actions.updateFilter(a, FilterDraft(name = "Eins", color = "red"))
        assertEquals(FilterCriteria(), c.repository.snapshot.value.filters.first { it.id == a }.criteria)

        val event = actions.deleteFilter(a)!!
        assertEquals(UndoKind.FILTER_DELETED, event.kind)
        assertTrue(c.repository.snapshot.value.filters.first { it.id == a }.deleted)
        c.undo.undo(event)
        assertEquals(false, c.repository.snapshot.value.filters.first { it.id == a }.deleted)
    }

    @Test
    fun `filter view lists matching tasks and follows sorting`() {
        write(
            project("p", name = "Uni"), project("arch", archived = true),
            task("a", priority = 1, projectId = "p", deadline = today.plusDays(2), sortOrder = 2048.0),
            task("b", priority = 1, deadline = today.plusDays(20), sortOrder = 1024.0),
            task("c", priority = 2, deadline = today),
            task("d", priority = 1, projectId = "arch", deadline = today.plusDays(1), sortOrder = 4096.0),
            filter("f", FilterCriteria(priorities = listOf(1), deadline = DeadlineCriterion.NEXT7)),
        )
        val vm = ListViewModel(ListSpec.Filter("f"), c)
        assertEquals(listOf("a", "d"), vm.ids())
        vm.setSortMode(SortMode.DEADLINE)
        assertEquals(listOf("d", "a"), vm.ids())
        assertEquals("f", vm.state.value.filter?.name)
        assertEquals(FilterPrefill(priority = 1), vm.filterPrefill())

        val catalog = buildCatalog(c.repository.snapshot.value, SyncStatus(), today, Instant.parse("2026-11-15T09:00:00Z"))
        assertEquals(listOf(2), catalog.filters.map { it.count })

        vm.deleteFilter()
        assertTrue(vm.state.value.missing)
        assertNull(vm.state.value.filter)
    }

    @Test
    fun `label view and search sort by sortOrder then id without a chosen sort`() {
        write(
            label("l"),
            task("z", title = "Brot z", labelIds = listOf("l"), sortOrder = 10.0, priority = 1),
            task("y", title = "Brot y", labelIds = listOf("l"), sortOrder = 5.0),
            task("x", title = "Brot x", labelIds = listOf("l"), sortOrder = 5.0, deadline = today),
            task("w", title = "Brot w", sortOrder = 0.0, completedAt = Instant.parse("2026-11-01T00:00:00Z")),
        )
        assertEquals(listOf("x", "y", "z"), ListViewModel(ListSpec.Label("l"), c).ids())
        val search = ListViewModel(ListSpec.Search, c)
        search.setQuery("brot")
        // Ohne „Erledigte einbeziehen“ nur offene, darin sortOrder, id.
        assertEquals(listOf("x", "y", "z"), search.ids())
        search.setIncludeDone(true)
        // Erledigte hinter den offenen (AP22).
        assertEquals(listOf("x", "y", "z", "w"), search.ids())
        search.setSortMode(SortMode.PRIORITY)
        assertEquals(listOf("z", "x", "y", "w"), search.ids())
    }
}

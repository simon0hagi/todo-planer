package de.todoplaner.app.ui

import de.todoplaner.app.BERLIN
import de.todoplaner.app.MainDispatcherRule
import de.todoplaner.app.TestContainer
import de.todoplaner.app.domain.FieldError
import de.todoplaner.app.domain.SortMode
import de.todoplaner.app.domain.planner.planningCandidates
import de.todoplaner.app.label
import de.todoplaner.app.notify.block
import de.todoplaner.app.project
import de.todoplaner.app.task
import de.todoplaner.app.ui.board.buildBoardState
import de.todoplaner.app.ui.editor.EditorField
import de.todoplaner.app.ui.editor.EditorViewModel
import de.todoplaner.app.ui.list.ListItem
import de.todoplaner.app.ui.list.ListSpec
import de.todoplaner.app.ui.list.TaskRowUi
import de.todoplaner.app.ui.list.buildListState
import de.todoplaner.app.ui.manage.buildCatalog
import de.todoplaner.app.ui.nav.EditorRoute
import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.model.Freq
import de.todoplaner.core.model.Record
import de.todoplaner.core.model.Recurrence
import de.todoplaner.core.model.RecurrenceBasis
import de.todoplaner.core.repo.SyncStatus
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import java.time.Instant
import java.time.LocalDate

/**
 * „Sichtbar ab“ (W5, AP25): Editor mit Prüfung gegen die Deadline; vor dem Start fehlt die Aufgabe
 * in Heute, Eingang, Label, Planer-Ablage und Zählern und erscheint im Projekt (Liste, Board) und in
 * der Suche blass mit „ab …“. Gegenstück zu web/src/features/tasks/startDate.test.tsx.
 */
class VisibleFromTest {
    @get:Rule
    val main = MainDispatcherRule()

    private val c by lazy { TestContainer() }

    // TestContainer: 2026-11-15 (Sonntag) in Berlin.
    private val today = LocalDate.of(2026, 11, 15)
    private val now = Instant.parse("2026-11-15T09:00:00Z")
    private val weekly = Recurrence(Freq.WEEKLY, 1, basis = RecurrenceBasis.DEADLINE)
    private val stored get() = c.repository.snapshot.value
    private fun stored(id: String) = stored.tasks.first { it.id == id }
    private fun write(vararg records: Record) = runBlocking { c.repository.write(records.toList()) }

    private fun data() = DataSnapshot(
        projects = listOf(project("P", name = "Uni")),
        labels = listOf(label("L")),
        tasks = listOf(
            // startet Mittwoch, Deadline Donnerstag, wöchentlich
            task("fut", title = "Wochenbericht", projectId = "P", labelIds = listOf("L"), deadline = today.plusDays(4), sortOrder = 1.0)
                .copy(startDate = today.plusDays(3), recurrence = weekly),
            // startet morgen, hat aber heute einen Zeitblock
            task("blk", title = "Lesen", sortOrder = 2.0).copy(startDate = today.plusDays(1)),
            // startet heute
            task("now", title = "Abgabe", projectId = "P", labelIds = listOf("L"), deadline = today, sortOrder = 3.0).copy(startDate = today),
            task("inb", title = "Briefe", sortOrder = 4.0),
            // Unteraufgabe einer noch nicht gestarteten Aufgabe
            task("sub", title = "Folien", projectId = "P", parentId = "fut", sortOrder = 5.0),
        ),
        timeBlocks = listOf(block("b1", "blk", Instant.parse("2026-11-15T12:00:00Z"), Instant.parse("2026-11-15T13:00:00Z"))),
    )

    private fun list(spec: ListSpec, query: String = "") =
        buildListState(spec, data(), today, BERLIN, now, SortMode.MANUAL, emptySet(), query)

    private fun rows(spec: ListSpec, query: String = ""): List<TaskRowUi> =
        list(spec, query).items.filterIsInstance<ListItem.Row>().map { it.task }

    // Ansichten

    @Test
    fun `today, inbox and label leave out tasks that have not started`() {
        assertEquals(listOf("now"), rows(ListSpec.Today).map { it.id })
        assertEquals(listOf("inb"), rows(ListSpec.Inbox).map { it.id })
        assertEquals(listOf("now"), rows(ListSpec.Label("L")).map { it.id })
    }

    @Test
    fun `project and search show the task pale with its start`() {
        val project = rows(ListSpec.Project("P")).associateBy { it.id }
        assertEquals(today.plusDays(3), project.getValue("fut").startsOn)
        // Die Unteraufgabe folgt dem Start der Elternaufgabe.
        assertEquals(today.plusDays(3), project.getValue("sub").startsOn)
        assertNull(project.getValue("now").startsOn)

        val search = rows(ListSpec.Search, query = "lesen")
        assertEquals(listOf("blk"), search.map { it.id })
        assertEquals(today.plusDays(1), search.single().startsOn)
    }

    @Test
    fun `board marks cards that have not started`() {
        val cards = buildBoardState(data(), "P", today).columns.flatMap { it.cards }.associateBy { it.id }
        assertEquals(today.plusDays(3), cards.getValue("fut").startsOn)
        assertNull(cards.getValue("now").startsOn)
    }

    @Test
    fun `planner tray leaves out tasks that have not started`() {
        val ids = planningCandidates(data(), today, listOf(today), BERLIN).map { it.task.id }
        assertEquals(listOf("now", "inb"), ids)
        val search = planningCandidates(data(), today, listOf(today), BERLIN, query = "e").map { it.task.id }
        assertFalse("blk" in search)
        assertFalse("fut" in search)
    }

    @Test
    fun `counters count like their views`() {
        val catalog = buildCatalog(data(), SyncStatus(), today, now)
        assertEquals(1, catalog.inboxCount)
        assertEquals(1, catalog.labels.single().openCount)
        // W19 (LOGIK.md 20): auch das Projekt zählt nur gestartete Hauptaufgaben (vorher 3).
        assertEquals(1, catalog.projects.single().openCount)
    }

    // Editor

    @Test
    fun `editor saves and removes the start`() {
        val vm = EditorViewModel(EditorRoute(), c)
        vm.setTitle("Müll rausbringen")
        vm.setStartDate(today.plusDays(2))
        assertTrue(vm.save())
        assertEquals(today.plusDays(2), stored(vm.taskId).startDate)

        val edit = EditorViewModel(EditorRoute(taskId = vm.taskId), c)
        assertEquals(today.plusDays(2), edit.state.value.draft.startDate)
        edit.setStartDate(null)
        assertTrue(edit.save())
        assertNull(stored(vm.taskId).startDate)
    }

    @Test
    fun `saving is blocked while the start lies after the deadline`() {
        write(task("t", deadline = today.plusDays(1)))
        val vm = EditorViewModel(EditorRoute(taskId = "t"), c)
        vm.setStartDate(today.plusDays(2))
        // Die Meldung steht sofort am Feld, nicht erst nach dem Speicherversuch.
        assertEquals(FieldError.AFTER_DEADLINE, vm.state.value.errors[EditorField.START])
        assertFalse(vm.save())
        assertNull(stored("t").startDate)

        // Start am Tag der Deadline ist erlaubt.
        vm.setStartDate(today.plusDays(1))
        assertNull(vm.state.value.errors[EditorField.START])

        // Wird die Deadline entfernt, bleibt der Start, und Speichern geht wieder.
        vm.setStartDate(today.plusDays(2))
        vm.setDeadline(null, null)
        assertNull(vm.state.value.errors[EditorField.START])
        assertTrue(vm.save())
        assertEquals(null to today.plusDays(2), stored("t").deadlineDate to stored("t").startDate)
    }

    @Test
    fun `subtasks have no field of their own and keep a stored start`() {
        write(task("p"), task("s", parentId = "p").copy(startDate = today.plusDays(5)))
        val vm = EditorViewModel(EditorRoute(taskId = "s"), c)
        assertTrue(vm.state.value.isSubtask)
        vm.setTitle("Neu")
        vm.setStartDate(today.plusDays(1))
        assertTrue(vm.save())
        assertEquals("Neu" to today.plusDays(5), stored("s").title to stored("s").startDate)

        val fresh = EditorViewModel(EditorRoute(parentId = "p"), c)
        fresh.setTitle("Unter")
        assertTrue(fresh.save())
        assertNull(stored(fresh.taskId).startDate)
    }
}

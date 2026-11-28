package de.todoplaner.app.ui.board

import de.todoplaner.app.MainDispatcherRule
import de.todoplaner.app.TestContainer
import de.todoplaner.app.domain.UndoEvent
import de.todoplaner.app.domain.UndoKind
import de.todoplaner.app.label
import de.todoplaner.app.project
import de.todoplaner.app.section
import de.todoplaner.app.task
import de.todoplaner.app.ui.list.ListSpec
import de.todoplaner.app.ui.list.ListViewModel
import de.todoplaner.core.model.Record
import de.todoplaner.core.model.Task
import de.todoplaner.core.model.ViewMode
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import java.time.LocalDate

class BoardViewModelTest {
    @get:Rule
    val main = MainDispatcherRule()

    // Uhr: 2026-11-15 10:00 in Berlin.
    private val c by lazy { TestContainer() }
    private val today = LocalDate.of(2026, 11, 15)
    private val msg: (MovePlace, String?) -> String = { p, name -> "${name ?: "-"} ${p.position}/${p.count}${if (p.sameColumn) " same" else ""}" }

    private fun write(vararg records: Record) = runBlocking { c.repository.write(records.toList()) }
    private fun stored(id: String): Task = c.repository.snapshot.value.tasks.first { it.id == id }

    private fun seed() = write(
        project("P"),
        section("A", "P", 1024.0),
        section("B", "P", 2048.0),
        label("L"),
        task("a1", projectId = "P", sectionId = "A", sortOrder = 1024.0, priority = 1, deadline = today.minusDays(1), labelIds = listOf("L")),
        task("a2", projectId = "P", sectionId = "A", sortOrder = 2048.0),
        task("b1", projectId = "P", sectionId = "B", sortOrder = 1024.0),
        task("s1", projectId = "P", sectionId = "A", parentId = "a1", completedAt = de.todoplaner.app.T0),
        task("s2", projectId = "P", sectionId = "A", parentId = "a1"),
    )

    /** Führt [block] aus und liefert das dabei gemeldete Rückgängig-Ereignis. */
    private fun captureUndo(block: () -> Unit): UndoEvent = runBlocking {
        var event: UndoEvent? = null
        val job = launch(start = CoroutineStart.UNDISPATCHED) { event = c.undo.events.first() }
        block()
        job.join()
        event!!
    }

    @Test
    fun `state lists all columns and cards with their details`() {
        seed()
        val state = BoardViewModel("P", c).state.value
        assertEquals(listOf(null, "A", "B"), state.columns.map { it.sectionId })
        assertFalse(state.showUnsectioned)
        val a1 = state.columns[1].cards.first()
        assertEquals("a1", a1.id)
        assertEquals(1, a1.priority)
        assertTrue(a1.overdue)
        assertEquals(listOf("L"), a1.labels.map { it.name })
        assertEquals(1 to 2, a1.subtasksDone to a1.subtasksTotal)
        assertEquals(listOf(false, false, true), state.columns.map { it.canMoveLeft })
        assertEquals(listOf(false, true, false), state.columns.map { it.canMoveRight })
        write(task("u", projectId = "P"))
        assertTrue(BoardViewModel("P", c).state.value.showUnsectioned)
    }

    @Test
    fun `moving a card writes section and order, subtasks follow, with undo and message`() {
        seed()
        val vm = BoardViewModel("P", c)
        val event = captureUndo { vm.move("a1", CardTarget("B", 1), msg) }
        assertEquals(UndoKind.TASK_MOVED, event.kind)
        assertEquals("B 2/2", event.message)
        assertEquals("B" to 2048.0, stored("a1").sectionId to stored("a1").sortOrder)
        assertEquals("B", stored("s1").sectionId)
        assertEquals("B", stored("s2").sectionId)
        assertEquals(listOf("b1", "a1"), vm.state.value.columns.first { it.sectionId == "B" }.cards.map { it.id })

        runBlocking { c.undo.undo(event) }
        assertEquals("A" to 1024.0, stored("a1").sectionId to stored("a1").sortOrder)
        assertEquals("A", stored("s2").sectionId)
    }

    @Test
    fun `step and move to the end of unsectioned, no-ops write nothing`() {
        seed()
        val vm = BoardViewModel("P", c)
        val event = captureUndo { vm.step("a1", 1, msg) }
        assertEquals("A 2/2 same", event.message)
        assertEquals(listOf("a2", "a1"), vm.state.value.columns.first { it.sectionId == "A" }.cards.map { it.id })
        val toNone = captureUndo { vm.move("b1", CardTarget(null, null), msg) }
        assertEquals("- 1/1", toNone.message)
        assertNull(stored("b1").sectionId)
        assertTrue(vm.state.value.showUnsectioned)
        val before = c.repository.snapshot.value
        vm.step("a1", 1, msg)
        vm.move("a2", CardTarget("A", 0), msg)
        assertEquals(before, c.repository.snapshot.value)
    }

    @Test
    fun `list view model switches the project to board and back`() {
        seed()
        val vm = ListViewModel(ListSpec.Project("P"), c)
        assertEquals(ViewMode.LIST, vm.state.value.project?.viewMode)
        vm.setViewMode(ViewMode.BOARD)
        assertEquals(ViewMode.BOARD, c.repository.snapshot.value.projects.first().viewMode)
        assertEquals(ViewMode.BOARD, vm.state.value.project?.viewMode)
        vm.setViewMode(ViewMode.LIST)
        assertEquals(ViewMode.LIST, c.repository.snapshot.value.projects.first().viewMode)
    }

    @Test
    fun `on the phone the toggle only writes the local entry and leaves project viewMode alone (W23)`() {
        seed()
        val vm = ListViewModel(ListSpec.Project("P"), c)
        val before = c.repository.snapshot.value
        vm.setViewMode(ViewMode.BOARD, wide = false)
        assertEquals(before, c.repository.snapshot.value)
        assertEquals(ViewMode.LIST, c.repository.snapshot.value.projects.first().viewMode)
        assertEquals(setOf("P=board"), c.devicePrefs.boardViewModePhone.value)
        assertEquals(setOf("P=board"), vm.phoneViewModes.value)

        // Der lokale Eintrag hat am Handy Vorrang, breit gilt project.viewMode.
        val project = vm.state.value.project!!
        assertEquals(ViewMode.BOARD, de.todoplaner.app.ui.list.effectiveViewMode(project.viewMode, vm.phoneViewModes.value, "P", wide = false))
        assertEquals(ViewMode.LIST, de.todoplaner.app.ui.list.effectiveViewMode(project.viewMode, vm.phoneViewModes.value, "P", wide = true))

        // Umschalten am Handy ersetzt den Eintrag, breit schreibt wieder das Projekt.
        vm.setViewMode(ViewMode.LIST, wide = false)
        assertEquals(setOf("P=list"), c.devicePrefs.boardViewModePhone.value)
        vm.setViewMode(ViewMode.BOARD, wide = true)
        assertEquals(ViewMode.BOARD, c.repository.snapshot.value.projects.first().viewMode)
        assertEquals(setOf("P=list"), c.devicePrefs.boardViewModePhone.value)
    }
}

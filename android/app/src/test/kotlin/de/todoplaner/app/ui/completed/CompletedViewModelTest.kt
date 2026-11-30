package de.todoplaner.app.ui.completed

import de.todoplaner.app.FakeClock
import de.todoplaner.app.MainDispatcherRule
import de.todoplaner.app.T0
import de.todoplaner.app.TestContainer
import de.todoplaner.app.domain.COMPLETED_PAGE_SIZE
import de.todoplaner.app.domain.CompletedItem
import de.todoplaner.app.domain.UndoEvent
import de.todoplaner.app.domain.UndoKind
import de.todoplaner.app.domain.projectChoices
import de.todoplaner.app.project
import de.todoplaner.app.task
import de.todoplaner.app.ui.format.DateWords
import de.todoplaner.core.logic.INBOX_CRITERION
import de.todoplaner.core.model.CompletedGroup
import de.todoplaner.core.model.CompletedKind
import de.todoplaner.core.model.Completion
import de.todoplaner.core.model.Freq
import de.todoplaner.core.model.Recurrence
import de.todoplaner.core.model.RecurrenceBasis
import de.todoplaner.core.model.Record
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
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

/** Erledigt-Ansicht (AP19): Gruppen, Projektwahl, Nachladen, Wiederöffnen, Verlauf, Leere. */
class CompletedViewModelTest {
    @get:Rule
    val main = MainDispatcherRule()

    // Mittwoch, 2026-11-25, 13:00 in Berlin.
    private val now = Instant.parse("2026-11-25T12:00:00Z")
    private val today = LocalDate.of(2026, 11, 25)
    private val c by lazy { TestContainer(FakeClock(now)) }
    private val data get() = c.repository.snapshot.value
    private fun stored(id: String) = data.tasks.first { it.id == id }
    private fun write(vararg records: Record) = runBlocking { c.repository.write(records.toList()) }
    private fun at(text: String) = Instant.parse(text)
    private fun completion(id: String, taskId: String, at: String, due: LocalDate? = null) =
        Completion(id = id, createdAt = T0, updatedAt = T0, taskId = taskId, completedAt = Instant.parse(at), deadlineDate = due)

    private fun CompletedViewModel.rows() = state.value.items.filterIsInstance<CompletedItem.Row>().map { it.row }
    private fun CompletedViewModel.ids() = rows().map { it.entryId }
    private fun CompletedViewModel.headers() = state.value.items.filterIsInstance<CompletedItem.Header>().map { it.group }

    private fun undoEvents(): List<UndoEvent> {
        val events = ArrayList<UndoEvent>()
        CoroutineScope(Dispatchers.Main).launch { c.undo.events.collect { events += it } }
        return events
    }

    private val words = DateWords("Heute", "Morgen", "Gestern", java.util.Locale.GERMANY)

    @Test
    fun `groups newest first with headings, empty groups are left out`() {
        write(
            project("P", "Uni"),
            task("a", "Referat", projectId = "P", completedAt = at("2026-11-25T10:00:00Z")),
            task("b", "Einkauf", completedAt = at("2026-11-24T17:30:00Z")),
            task("c", "Steuer", completedAt = at("2026-11-10T08:15:00Z")),
            task("open", "Offen"),
        )
        val vm = CompletedViewModel(c)
        assertEquals(listOf(CompletedGroup.TODAY, CompletedGroup.YESTERDAY, CompletedGroup.OLDER), vm.headers())
        assertEquals(listOf("a", "b", "c"), vm.ids())
        val rows = vm.rows()
        assertEquals("Uni", rows[0].projectName)
        assertNull(rows[1].projectName)
        // Heute/Gestern nur Uhrzeit, sonst Datum und Uhrzeit; vorgelesen immer mit Tag.
        assertEquals("11:00", visibleTime(rows[0], today, words))
        assertEquals("18:30", visibleTime(rows[1], today, words))
        assertEquals("Di., 10. Nov. 09:15", visibleTime(rows[2], today, words))
        assertEquals("Heute 11:00", spokenTime(rows[0], today, words))
        assertEquals("Gestern 18:30", spokenTime(rows[1], today, words))
    }

    @Test
    fun `this week uses the week start from the settings`() {
        // Montag 23.11.: mit Wochenanfang Montag „Diese Woche“, mit Sonntag ebenfalls; Sonntag 22.11. nur mit Sonntag.
        write(
            task("mo", completedAt = at("2026-11-23T10:00:00Z")),
            task("so", completedAt = at("2026-11-22T10:00:00Z")),
        )
        val vm = CompletedViewModel(c)
        assertEquals(listOf(CompletedGroup.WEEK, CompletedGroup.OLDER), vm.rows().map { it.group })
        write(de.todoplaner.core.model.Settings(createdAt = T0, updatedAt = T0, weekStart = 7))
        assertEquals(listOf(CompletedGroup.WEEK, CompletedGroup.WEEK), vm.rows().map { it.group })
    }

    @Test
    fun `subtasks name their parent`() {
        write(
            task("p", "Umzug", completedAt = at("2026-11-25T09:00:00Z")),
            task("s", "Kisten", parentId = "p", completedAt = at("2026-11-25T08:00:00Z")),
        )
        val vm = CompletedViewModel(c)
        assertEquals("Umzug", vm.rows().first { it.taskId == "s" }.parentTitle)
        assertNull(vm.rows().first { it.taskId == "p" }.parentTitle)
    }

    @Test
    fun `history rows of recurring tasks have no checkbox data and keep the due date`() {
        val daily = Recurrence(Freq.DAILY, 1, basis = RecurrenceBasis.DEADLINE)
        write(
            task("r", "Gießen", deadline = today.plusDays(1)).copy(recurrence = daily),
            completion("c1", "r", "2026-11-25T07:00:00Z", today),
            completion("c2", "r", "2026-11-24T07:00:00Z", today.minusDays(1)).copy(deleted = true),
        )
        val vm = CompletedViewModel(c)
        val row = vm.rows().single()
        assertEquals(CompletedKind.COMPLETION, row.kind)
        assertTrue(row.isHistory)
        assertEquals("c1", row.entryId)
        assertEquals("r", row.taskId)
        assertEquals(today, row.dueWas)

        // Ein versehentliches Wiederöffnen über die Verlaufszeile ändert nichts (die Aufgabe ist offen).
        val before = stored("r")
        vm.reopen("r")
        assertEquals(before, stored("r"))
    }

    @Test
    fun `empty states with and without a project choice`() {
        write(project("P", "Uni"), project("Q", "Haushalt"), task("a", projectId = "P", completedAt = at("2026-11-25T10:00:00Z")))
        val vm = CompletedViewModel(c)
        assertFalse(vm.state.value.isEmpty)
        vm.setFilter("Q")
        assertTrue(vm.state.value.isEmpty)
        assertEquals("Q", vm.state.value.filter)

        val empty = CompletedViewModel(TestContainer(FakeClock(now)))
        assertTrue(empty.state.value.isEmpty)
        assertNull(empty.state.value.filter)
    }

    @Test
    fun `project choices list all, inbox, projects in order and archived ones last, without deleted`() {
        val choices = projectChoices(
            listOf(
                project("Q", "Haushalt", sortOrder = 2048.0),
                project("A", "Alt", sortOrder = 512.0, archived = true),
                project("P", "Uni", sortOrder = 1024.0),
                project("X", "Weg").copy(deleted = true),
            ),
        )
        assertEquals(listOf(null, INBOX_CRITERION, "P", "Q", "A"), choices.map { it.value })
        assertEquals(listOf(false, false, false, false, true), choices.map { it.archived })
    }

    @Test
    fun `filters by project, inbox and archived project and the choice lives in the session`() {
        write(
            project("P", "Uni"),
            project("A", "Alt", archived = true),
            project("X", "Weg").copy(deleted = true),
            task("a", projectId = "P", completedAt = at("2026-11-25T10:00:00Z")),
            task("b", completedAt = at("2026-11-25T09:00:00Z")),
            task("c", projectId = "A", completedAt = at("2026-11-25T08:00:00Z")),
            task("d", projectId = "X", completedAt = at("2026-11-25T07:00:00Z")),
        )
        val vm = CompletedViewModel(c)
        assertEquals(listOf("a", "b", "c", "d"), vm.ids())
        vm.setFilter("P")
        assertEquals(listOf("a"), vm.ids())
        vm.setFilter(INBOX_CRITERION)
        assertEquals(listOf("b", "d"), vm.ids())
        vm.setFilter("A")
        assertEquals(listOf("c"), vm.ids())

        // Ein neues ViewModel (Ansicht verlassen und wieder geöffnet) behält die Wahl.
        assertEquals(listOf("c"), CompletedViewModel(c).ids())

        // Wird das gewählte Projekt gelöscht, gilt wieder „alle“.
        write(project("A", "Alt", archived = true).copy(deleted = true))
        assertNull(vm.state.value.filter)
    }

    @Test
    fun `pages of 50 load more near the end, headings span page borders`() {
        val records = (0 until 120).map { i ->
            task("t%03d".format(i), completedAt = now.minusSeconds((i + 1) * 3600L))
        }
        write(*records.toTypedArray())
        val vm = CompletedViewModel(c)
        assertEquals(COMPLETED_PAGE_SIZE, vm.rows().size)
        assertEquals(120, vm.state.value.total)
        assertTrue(vm.state.value.hasMore)
        vm.loadMore()
        assertEquals(100, vm.rows().size)
        vm.loadMore()
        assertEquals(120, vm.rows().size)
        assertFalse(vm.state.value.hasMore)
        vm.loadMore()
        assertEquals(120, vm.rows().size)
        val headers = vm.headers()
        assertEquals(headers.distinct(), headers)

        // Neue Projektwahl beginnt wieder mit einer Seite.
        vm.setFilter(INBOX_CRITERION)
        assertEquals(COMPLETED_PAGE_SIZE, vm.rows().size)
    }

    @Test
    fun `reopening removes the entry, undo brings it back`() = runBlocking {
        write(project("P", "Uni"), task("a", projectId = "P", completedAt = at("2026-11-25T10:00:00Z")))
        val vm = CompletedViewModel(c)
        val events = undoEvents()

        vm.reopen("a")
        assertNull(stored("a").completedAt)
        assertTrue(vm.state.value.isEmpty)
        assertEquals(UndoKind.REOPENED, events.single().kind)

        c.clock.advanceMillis(5)
        c.undo.undo(events.single())
        assertEquals(at("2026-11-25T10:00:00Z"), stored("a").completedAt)
        assertEquals(listOf("a"), vm.ids())
    }

    @Test
    fun `reopening a subtask also reopens its completed parent, in one undo step`() = runBlocking {
        write(
            task("p", "Umzug", completedAt = at("2026-11-25T09:00:00Z")),
            task("s", "Kisten", parentId = "p", completedAt = at("2026-11-25T08:00:00Z")),
            task("s2", "Strom", parentId = "p", completedAt = at("2026-11-25T07:00:00Z")),
        )
        val vm = CompletedViewModel(c)
        val events = undoEvents()

        vm.reopen("s")
        assertNull(stored("s").completedAt)
        assertNull(stored("p").completedAt)
        assertNotNull(stored("s2").completedAt)
        assertEquals(listOf("s2"), vm.ids())
        val event = events.single()
        assertEquals(UndoKind.REOPENED, event.kind)
        assertEquals(setOf("s", "p"), event.revert.map { it.id }.toSet())

        c.clock.advanceMillis(5)
        c.undo.undo(event)
        assertEquals(at("2026-11-25T08:00:00Z"), stored("s").completedAt)
        assertEquals(at("2026-11-25T09:00:00Z"), stored("p").completedAt)
        assertEquals(listOf("p", "s", "s2"), vm.ids())
    }

    @Test
    fun `reopening a subtask under an open parent leaves the parent alone`() = runBlocking {
        write(task("p", "Umzug"), task("s", "Kisten", parentId = "p", completedAt = at("2026-11-25T08:00:00Z")))
        val vm = CompletedViewModel(c)
        val parent = stored("p")
        vm.reopen("s")
        assertNull(stored("s").completedAt)
        assertEquals(parent, stored("p"))
    }

    @Test
    fun `follows data changes, e g after a sync`() {
        write(task("a"))
        val vm = CompletedViewModel(c)
        assertTrue(vm.state.value.isEmpty)
        write(stored("a").copy(completedAt = at("2026-11-25T11:00:00Z")))
        assertEquals(listOf("a"), vm.ids())
    }
}

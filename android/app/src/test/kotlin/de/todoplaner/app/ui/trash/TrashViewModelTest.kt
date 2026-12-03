package de.todoplaner.app.ui.trash

import de.todoplaner.app.FakeClock
import de.todoplaner.app.MainDispatcherRule
import de.todoplaner.app.T0
import de.todoplaner.app.TestContainer
import de.todoplaner.app.domain.TRASH_PAGE_SIZE
import de.todoplaner.app.domain.UndoEvent
import de.todoplaner.app.domain.UndoKind
import de.todoplaner.app.project
import de.todoplaner.app.section
import de.todoplaner.app.task
import de.todoplaner.app.ui.format.DateWords
import de.todoplaner.core.logic.deleteCascade
import de.todoplaner.core.logic.withDeletion
import de.todoplaner.core.model.Record
import de.todoplaner.core.model.Reminder
import de.todoplaner.core.model.ReminderKind
import de.todoplaner.core.model.Task
import de.todoplaner.core.model.TrashKind
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import java.time.Instant
import java.time.LocalDate

/** Papierkorb (AP20): Zeilen, Wiederherstellen mit Rückgängig, Endgültig löschen, Leeren, Seiten. */
class TrashViewModelTest {
    @get:Rule
    val main = MainDispatcherRule()

    // Mittwoch, 2026-11-25, 13:00 in Berlin.
    private val now = Instant.parse("2026-11-25T12:00:00Z")
    private val today = LocalDate.of(2026, 11, 25)
    private val clock = FakeClock(now)
    private val c by lazy { TestContainer(clock) }
    private val data get() = c.repository.snapshot.value
    private fun write(vararg records: Record) = runBlocking { c.repository.write(records.toList()) }
    private fun delete(id: String) = runBlocking { c.repository.write(deleteCascade(data, id)) }
    private fun reminder(id: String, taskId: String) =
        Reminder(id = id, createdAt = T0, updatedAt = T0, taskId = taskId, kind = ReminderKind.ABSOLUTE, at = Instant.parse("2026-11-30T08:00:00Z"))

    private fun TrashViewModel.ids() = state.value.rows.map { it.id }

    private fun undoEvents(): List<UndoEvent> {
        val events = ArrayList<UndoEvent>()
        CoroutineScope(Dispatchers.Main).launch { c.undo.events.collect { events += it } }
        return events
    }

    private fun notices(vm: TrashViewModel): List<TrashNotice> {
        val list = ArrayList<TrashNotice>()
        CoroutineScope(Dispatchers.Main).launch { vm.notices.collect { list += it } }
        return list
    }

    /** Projekt mit Abschnitt, zwei Aufgaben, einer Unteraufgabe und einer Erinnerung. */
    private fun seedProject() = write(
        project("P", "Umzug"),
        section("S", "P"),
        task("a", "Kisten", projectId = "P", sectionId = "S"),
        task("b", "Makler", projectId = "P"),
        task("s", "Klebeband", projectId = "P", sectionId = "S", parentId = "a"),
        reminder("r", "a"),
    )

    /** Datensätze ohne `updatedAt` (Vergleich für den Rundlauf). */
    private fun normalized(): Map<String, Record> =
        (data.projects + data.sections + data.tasks + data.reminders)
            .associate { it.type + ":" + it.id to withUpdatedAtT0(it) }

    private fun withUpdatedAtT0(r: Record): Record = when (r) {
        is de.todoplaner.core.model.Project -> r.copy(updatedAt = T0)
        is de.todoplaner.core.model.Section -> r.copy(updatedAt = T0)
        is Task -> r.copy(updatedAt = T0)
        is Reminder -> r.copy(updatedAt = T0)
        else -> r
    }

    @Test
    fun `rows show kind, project, parent, subtask count and are newest first`() {
        seedProject()
        write(task("i", "Einkauf"))
        delete("i")
        clock.advanceMillis(60_000)
        delete("s")
        clock.advanceMillis(60_000)
        delete("P")
        val vm = TrashViewModel(c)
        assertEquals(listOf("P", "s", "i"), vm.ids())
        val (p, s, i) = vm.state.value.rows
        assertEquals(TrashKind.PROJECT, p.kind)
        assertEquals("Umzug", p.title)
        // a und b gehören zur Gruppe des Projekts; s war schon vorher allein gelöscht.
        assertEquals(2, p.count)
        assertEquals("teal", p.projectColor)
        assertEquals(TrashKind.TASK, s.kind)
        assertEquals("Kisten", s.parentTitle)
        // Das Projekt ist inzwischen gelöscht: „Eingang“.
        assertNull(s.projectName)
        assertNull(i.projectName)
        assertEquals(0, i.count)
        assertEquals(today, vm.state.value.today)
    }

    @Test
    fun `a task row counts the subtasks deleted with it`() {
        seedProject()
        delete("a")
        val row = TrashViewModel(c).state.value.rows.single()
        assertEquals("a", row.id)
        assertEquals("Umzug", row.projectName)
        assertEquals(1, row.count)
        assertNull(row.parentTitle)
    }

    @Test
    fun `deleted-at text uses time for today and yesterday, otherwise the date`() {
        val words = DateWords("Heute", "Morgen", "Gestern", java.util.Locale.GERMANY)
        val zone = clock.zone()
        assertEquals("Heute 13:00", trashTimeText(now.atZone(zone), today, words))
        assertEquals("Gestern 09:30", trashTimeText(Instant.parse("2026-11-24T08:30:00Z").atZone(zone), today, words))
        assertFalse(trashTimeText(Instant.parse("2026-11-20T08:30:00Z").atZone(zone), today, words).contains(":"))
    }

    @Test
    fun `restoring a project brings back its group in one undo step, undo deletes it again`() = runBlocking {
        seedProject()
        delete("b")
        clock.advanceMillis(1_000)
        delete("P")
        val events = undoEvents()
        val vm = TrashViewModel(c)
        assertEquals(listOf("P", "b"), vm.ids())

        vm.restore("P") { "mit $it" }
        val event = events.single()
        assertEquals(UndoKind.RESTORED, event.kind)
        assertNull(event.message)
        assertEquals(listOf("b"), vm.ids())
        assertFalse(data.projects.single().deleted)
        assertTrue(data.tasks.filter { it.id != "b" }.none { it.deleted || it.deletedWith != null })
        assertTrue(data.tasks.single { it.id == "b" }.deleted)

        c.undo.undo(event)
        assertEquals(listOf("P", "b"), vm.ids())
        assertTrue(data.tasks.single { it.id == "a" }.let { it.deleted && it.deletedWith == "P" })
    }

    @Test
    fun `restoring a subtask whose parent is in the trash names the parent`() {
        seedProject()
        delete("s")
        clock.advanceMillis(1_000)
        delete("a")
        val events = undoEvents()
        val vm = TrashViewModel(c)
        vm.restore("s") { "Wiederhergestellt, mit „$it“" }
        assertEquals("Wiederhergestellt, mit „Kisten“", events.single().message)
        assertTrue(data.tasks.none { it.deleted })
        assertTrue(vm.state.value.isEmpty)
    }

    @Test
    fun `round trip delete then restore gives the same records apart from updatedAt`() {
        seedProject()
        val before = normalized()
        delete("P")
        TrashViewModel(c).restore("P") { it }
        assertEquals(before, normalized())
    }

    @Test
    fun `purging one entry turns its group into tombstones and leaves other roots`() {
        seedProject()
        write(task("i", "Einkauf"))
        delete("i")
        clock.advanceMillis(1_000)
        delete("a")
        val vm = TrashViewModel(c)
        val notices = notices(vm)
        vm.purge(listOf("a"))
        assertEquals(listOf(TrashNotice.PURGED), notices)
        assertEquals(listOf("i"), vm.ids())
        assertEquals(setOf("a", "s", "r"), c.memory.tombstones.value.keys)
        assertTrue(data.tasks.none { it.id == "a" || it.id == "s" })
        assertTrue(data.reminders.isEmpty())
        // Grabstein = nur der Umschlag.
        val stone = c.memory.tombstones.value.getValue("a")
        assertEquals(setOf("type", "id", "createdAt", "updatedAt", "deleted"), stone.keys)
        // Nicht betroffen: das Projekt, die andere Aufgabe und die andere Wurzel.
        assertFalse(data.projects.single().deleted)
        assertFalse(data.tasks.single { it.id == "b" }.deleted)
        assertTrue(data.tasks.single { it.id == "i" }.deleted)
    }

    @Test
    fun `emptying removes all entries, also those not shown yet, and the empty text appears`() {
        val many = (1..TRASH_PAGE_SIZE + 5).map { task("t$it") }
        runBlocking { c.repository.write(many) }
        runBlocking { c.repository.write(many.map { withDeletion(it, true, it.id) }) }
        val vm = TrashViewModel(c)
        val notices = notices(vm)
        assertEquals(TRASH_PAGE_SIZE, vm.state.value.shown)
        assertTrue(vm.state.value.hasMore)
        vm.loadMore()
        assertEquals(TRASH_PAGE_SIZE + 5, vm.state.value.shown)
        assertFalse(vm.state.value.hasMore)

        vm.empty()
        assertEquals(listOf(TrashNotice.EMPTIED), notices)
        assertTrue(vm.state.value.isEmpty)
        assertEquals(TRASH_PAGE_SIZE + 5, c.memory.tombstones.value.size)
        assertTrue(data.tasks.isEmpty())
    }

    @Test
    fun `entries older than 30 days are not shown`() {
        write(task("alt"))
        delete("alt")
        clock.advanceMillis(31L * 24 * 60 * 60 * 1000)
        val vm = TrashViewModel(c)
        assertTrue(vm.state.value.isEmpty)
        assertTrue(vm.state.value.allIds.isEmpty())
    }

    @Test
    fun `the list follows data changes such as a sync`() {
        val vm = TrashViewModel(c)
        assertTrue(vm.state.value.isEmpty)
        write(task("x"))
        delete("x")
        assertEquals(listOf("x"), vm.ids())
    }
}

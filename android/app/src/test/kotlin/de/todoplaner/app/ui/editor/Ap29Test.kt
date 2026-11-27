package de.todoplaner.app.ui.editor

import de.todoplaner.app.BERLIN
import de.todoplaner.app.MainDispatcherRule
import de.todoplaner.app.T0
import de.todoplaner.app.TestContainer
import de.todoplaner.core.repo.SyncStatus
import de.todoplaner.app.domain.defaultReminderFor
import de.todoplaner.app.project
import de.todoplaner.app.task
import de.todoplaner.app.ui.manage.buildCatalog
import de.todoplaner.app.ui.nav.EditorRoute
import de.todoplaner.app.ui.quickadd.QuickAddViewModel
import de.todoplaner.app.ui.sidebar.SidebarEntry
import de.todoplaner.app.ui.sidebar.SidebarTarget
import de.todoplaner.app.ui.sidebar.buildSidebar
import de.todoplaner.core.model.Record
import de.todoplaner.core.model.Reminder
import de.todoplaner.core.model.ReminderKind
import de.todoplaner.core.model.Settings
import de.todoplaner.core.model.SettingsValues
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import java.time.LocalDate
import java.time.LocalTime

/** AP29: Dauer (W16), Standard-Erinnerung (W17), Zähler (W19). */
class Ap29Test {
    @get:Rule
    val main = MainDispatcherRule()

    private val c by lazy { TestContainer() }
    private val today = LocalDate.of(2026, 11, 15)
    private val data get() = c.repository.snapshot.value
    private fun write(vararg records: Record) = runBlocking { c.repository.write(records.toList()) }
    private fun reminders(taskId: String) = data.reminders.filter { !it.deleted && it.taskId == taskId }
    private val defaults = SettingsValues()
    private val nine = LocalTime.of(9, 0)

    // --- Regel „wann“ ---

    @Test
    fun `rule - new task with deadline gets 1 day without time and 1 h with time`() {
        assertEquals(1440, defaultReminderFor(false, today, null, false, defaults))
        assertEquals(60, defaultReminderFor(false, today, nine, false, defaults))
    }

    @Test
    fun `rule - no deadline, deadline before, existing reminder or setting off give none`() {
        assertNull(defaultReminderFor(false, null, null, false, defaults))
        assertNull(defaultReminderFor(true, today, null, false, defaults))
        assertNull(defaultReminderFor(false, today, null, true, defaults))
        assertNull(defaultReminderFor(false, today, null, false, defaults.copy(defaultReminderAllDayMin = -1)))
        assertNull(defaultReminderFor(false, today, nine, false, defaults.copy(defaultReminderTimedMin = -1)))
        assertEquals(1440, defaultReminderFor(false, today, null, false, defaults.copy(defaultReminderTimedMin = -1)))
        assertEquals(0, defaultReminderFor(false, today, nine, false, defaults.copy(defaultReminderTimedMin = 0)))
    }

    @Test
    fun `list menu - deadline set later adds the reminder in the same write`() = runBlocking {
        write(task("t"))
        assertTrue(c.taskActions.setDeadline("t", today, null))
        val r = reminders("t").single()
        assertEquals(ReminderKind.BEFORE_DEADLINE, r.kind)
        assertEquals(1440, r.offsetMin)
    }

    @Test
    fun `list menu - changing an existing deadline adds nothing`() = runBlocking {
        write(task("t", deadline = today))
        assertFalse(c.taskActions.setDeadline("t", today.plusDays(2), nine))
        assertTrue(reminders("t").isEmpty())
    }

    @Test
    fun `list menu - existing reminder or setting off adds nothing`() = runBlocking {
        val now = c.clock.now()
        write(
            task("a"), task("b"),
            Reminder("r", now, now, taskId = "a", kind = ReminderKind.ABSOLUTE, at = now.plusSeconds(3600)),
            Settings(createdAt = now, updatedAt = now, defaultReminderTimedMin = -1),
        )
        assertFalse(c.taskActions.setDeadline("a", today, null))
        assertEquals(listOf("r"), reminders("a").map { it.id })
        assertFalse(c.taskActions.setDeadline("b", today, nine))
        assertTrue(reminders("b").isEmpty())
    }

    // --- Editor ---

    @Test
    fun `editor - new task with deadline from the view comes with the reminder and saves it`() {
        val vm = EditorViewModel(EditorRoute(deadline = "2026-11-15"), c)
        val draft = vm.state.value.draft
        assertEquals(listOf(1440), draft.reminders.map { it.offsetMin })
        assertFalse(vm.state.value.dirty)
        vm.setTitle("Abgabe")
        assertTrue(vm.save())
        assertEquals(1440, reminders(vm.taskId).single().offsetMin)
    }

    @Test
    fun `editor - default reminder follows the time while unchanged and goes with the deadline`() {
        val vm = EditorViewModel(EditorRoute(), c)
        assertTrue(vm.state.value.draft.reminders.isEmpty())
        vm.setDeadline(today, null)
        assertEquals(listOf(1440), vm.state.value.draft.reminders.map { it.offsetMin })
        vm.setDeadline(today, LocalTime.of(14, 0))
        assertEquals(listOf(60), vm.state.value.draft.reminders.map { it.offsetMin })
        vm.setDeadline(null, null)
        assertTrue(vm.state.value.draft.reminders.isEmpty())
        vm.setDeadline(today, null)
        assertEquals(listOf(1440), vm.state.value.draft.reminders.map { it.offsetMin })
    }

    @Test
    fun `editor - a removed default reminder stays away in this editing session`() {
        val vm = EditorViewModel(EditorRoute(), c)
        vm.setDeadline(today, null)
        val id = vm.state.value.draft.reminders.single().id
        vm.removeReminder(id)
        vm.setDeadline(today, nine)
        vm.setDeadline(today.plusDays(1), null)
        assertTrue(vm.state.value.draft.reminders.isEmpty())
        vm.setTitle("Ohne")
        assertTrue(vm.save())
        assertTrue(reminders(vm.taskId).isEmpty())
    }

    @Test
    fun `editor - existing task with deadline gets none, without deadline gets one`() {
        write(task("with", deadline = today), task("without"))
        val dated = EditorViewModel(EditorRoute(taskId = "with"), c)
        dated.setDeadline(null, null)
        dated.setDeadline(today.plusDays(3), null)
        assertTrue(dated.state.value.draft.reminders.isEmpty())
        val without = EditorViewModel(EditorRoute(taskId = "without"), c)
        without.setDeadline(today, nine)
        assertEquals(listOf(60), without.state.value.draft.reminders.map { it.offsetMin })
    }

    @Test
    fun `editor - state of the default reminder survives the saved draft`() {
        val vm = EditorViewModel(EditorRoute(), c)
        vm.setDeadline(today, null)
        val decoded = EditorDraftCodec.decode(EditorDraftCodec.encode(vm.state.value.draft))
        assertEquals(vm.state.value.draft, decoded)
    }

    @Test
    fun `editor - sum of open subtasks as placeholder, own value replaces it`() {
        write(
            task("m"),
            task("s1", parentId = "m").copy(durationMin = 60),
            task("s2", parentId = "m").copy(durationMin = 90),
            task("s3", parentId = "m", completedAt = T0).copy(durationMin = 30),
        )
        assertEquals(150, EditorViewModel(EditorRoute(taskId = "m"), c).state.value.subtaskSum)
        // Unteraufgabe und neue Aufgabe haben keine Summe.
        assertNull(EditorViewModel(EditorRoute(taskId = "s1"), c).state.value.subtaskSum)
        assertNull(EditorViewModel(EditorRoute(), c).state.value.subtaskSum)
        val vm = EditorViewModel(EditorRoute(taskId = "m"), c)
        vm.setDuration(45)
        assertTrue(vm.save())
        assertEquals(45, data.tasks.first { it.id == "m" }.durationMin)
    }

    @Test
    fun `duration input - hours, clock and errors`() {
        assertEquals(DurationInput.Ok(90), durationInput("1,5 h"))
        assertEquals(DurationInput.Ok(90), durationInput("1h30"))
        assertEquals(DurationInput.Ok(90), durationInput("1:30"))
        assertEquals(DurationInput.Ok(90), durationInput("90"))
        assertEquals(DurationInput.Ok(null), durationInput("  "))
        assertEquals(DurationInput.Unknown, durationInput("1,5"))
        assertEquals(DurationInput.Unknown, durationInput("anderthalb"))
        assertEquals(DurationInput.OutOfRange, durationInput("3"))
        assertEquals(DurationInput.OutOfRange, durationInput("25 h"))
    }

    // --- Schnelleingabe ---

    @Test
    fun `quick add - choosing a date prefills the reminder chip, clearing removes it for good`() {
        val vm = QuickAddViewModel(c)
        vm.open(EditorRoute())
        vm.setDeadline(today, null)
        assertEquals(listOf(1440), vm.session!!.draft.reminders.map { it.offsetMin })
        vm.setDeadline(today, nine)
        assertEquals(listOf(60), vm.session!!.draft.reminders.map { it.offsetMin })
        vm.clearReminder()
        vm.setDeadline(today.plusDays(1), null)
        assertTrue(vm.session!!.draft.reminders.isEmpty())
    }

    @Test
    fun `quick add - from today the reminder is there and is written on send`() {
        val vm = QuickAddViewModel(c)
        vm.open(EditorRoute(deadline = "2026-11-15"))
        assertEquals(listOf(1440), vm.session!!.draft.reminders.map { it.offsetMin })
        vm.setTitle("Lesen")
        assertTrue(vm.send())
        val task = data.tasks.single()
        assertEquals(1440, reminders(task.id).single().offsetMin)
        // Nach dem Senden wieder vorbelegt.
        assertEquals(listOf(1440), vm.session!!.draft.reminders.map { it.offsetMin })
    }

    // --- Zähler (W19) ---

    @Test
    fun `counters - sidebar and folder list count started main tasks, 0 is missing`() {
        write(
            project("uni", "Uni"), project("leer", "Leer"),
            task("a", projectId = "uni"), task("b", projectId = "uni"),
            task("sub", projectId = "uni", parentId = "a"),
            task("later", projectId = "uni").copy(startDate = today.plusDays(1)),
            task("done", projectId = "uni", completedAt = T0),
            task("i1"),
        )
        val items = buildSidebar(data, today, BERLIN)
        val uni = items.filterIsInstance<SidebarEntry.Item>().first { it.target.id == "uni" }
        assertEquals(2, uni.count)
        assertEquals(0, items.filterIsInstance<SidebarEntry.Item>().first { it.target.id == "leer" }.count)
        assertEquals(1, items.filterIsInstance<SidebarEntry.View>().first { it.target == SidebarTarget.INBOX }.count)

        val catalog = buildCatalog(data, SyncStatus(), today)
        assertEquals(2, catalog.projects.first { it.id == "uni" }.openCount)
        assertEquals(0, catalog.projects.first { it.id == "leer" }.openCount)
        assertEquals(1, catalog.inboxCount)
    }
}

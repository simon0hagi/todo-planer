package de.todoplaner.app.ui.editor

import de.todoplaner.app.MainDispatcherRule
import de.todoplaner.app.TestContainer
import de.todoplaner.app.domain.FieldError
import de.todoplaner.app.domain.SizeLevel
import de.todoplaner.app.label
import de.todoplaner.app.project
import de.todoplaner.app.section
import de.todoplaner.app.task
import de.todoplaner.app.ui.nav.EditorRoute
import de.todoplaner.core.model.Freq
import de.todoplaner.core.model.Record
import de.todoplaner.core.model.Recurrence
import de.todoplaner.core.model.RecurrenceBasis
import de.todoplaner.core.model.Reminder
import de.todoplaner.core.model.ReminderKind
import androidx.lifecycle.SavedStateHandle
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import java.time.LocalDate
import java.time.LocalTime

class EditorViewModelTest {
    @get:Rule
    val main = MainDispatcherRule()

    private val c by lazy { TestContainer() }
    private val today = LocalDate.of(2026, 11, 15)
    private val data get() = c.repository.snapshot.value
    private fun stored(id: String) = data.tasks.first { it.id == id }
    private fun write(vararg records: Record) = runBlocking { c.repository.write(records.toList()) }
    private val monthly = Recurrence(Freq.MONTHLY, 1, basis = RecurrenceBasis.DEADLINE)

    @Test
    fun `new task takes project, section, label and deadline from the view`() {
        write(project("p"), section("s", "p"), label("l"))
        val vm = EditorViewModel(EditorRoute(projectId = "p", sectionId = "s", labelId = "l", deadline = "2026-11-15"), c)
        val draft = vm.state.value.draft
        assertEquals(EditorMode.NEW, vm.state.value.mode)
        assertEquals("p" to "s", draft.projectId to draft.sectionId)
        assertEquals(listOf("l"), draft.labelIds)
        assertEquals(today, draft.deadlineDate)
        assertFalse(vm.state.value.dirty)
    }

    @Test
    fun `unknown presets are ignored`() {
        val vm = EditorViewModel(EditorRoute(projectId = "gone", sectionId = "gone", labelId = "gone", deadline = "kein Datum"), c)
        val draft = vm.state.value.draft
        assertNull(draft.projectId)
        assertNull(draft.sectionId)
        assertTrue(draft.labelIds.isEmpty())
        assertNull(draft.deadlineDate)
    }

    @Test
    fun `saving without a title shows the error and writes nothing`() {
        val vm = EditorViewModel(EditorRoute(), c)
        assertTrue(vm.state.value.errors.isEmpty())
        assertFalse(vm.save())
        assertEquals(FieldError.REQUIRED, vm.state.value.errors[EditorField.TITLE])
        assertTrue(data.tasks.isEmpty())
        assertFalse(vm.closed.value)
    }

    @Test
    fun `saving writes task, subtasks and reminders`() {
        write(project("p"), task("other", projectId = "p", sortOrder = 1024.0))
        val vm = EditorViewModel(EditorRoute(projectId = "p"), c)
        vm.setTitle("  Fenster putzen ")
        vm.setDescription("Mit Essig.")
        vm.setPriority(1)
        vm.setDeadline(LocalDate.of(2026, 11, 30), LocalTime.of(14, 0))
        vm.setDuration(45)
        vm.setRecurrence(monthly)
        assertNull(vm.addSubtask("Eimer holen"))
        assertEquals(FieldError.REQUIRED, vm.addSubtask("   "))
        assertTrue(vm.addReminder(ReminderKind.BEFORE_DEADLINE, null, 30))
        assertFalse(vm.addReminder(ReminderKind.BEFORE_DEADLINE, null, 50_000))
        assertFalse(vm.addReminder(ReminderKind.ABSOLUTE, null, null))
        assertTrue(vm.state.value.dirty)

        assertTrue(vm.save())
        assertTrue(vm.closed.value)
        val task = stored(vm.taskId)
        assertEquals("Fenster putzen", task.title)
        assertEquals("Mit Essig.", task.description)
        assertEquals(1, task.priority)
        assertEquals("p", task.projectId)
        assertEquals(LocalDate.of(2026, 11, 30) to LocalTime.of(14, 0), task.deadlineDate to task.deadlineTime)
        assertEquals(45, task.durationMin)
        // UI-LEITFADEN: monthDay bei monatlich immer gesetzt (Tag der Deadline).
        assertEquals(monthly.copy(monthDay = 30), task.recurrence)
        assertEquals(2048.0, task.sortOrder, 0.0)

        val sub = data.tasks.single { it.parentId == vm.taskId }
        assertEquals("Eimer holen" to "p", sub.title to sub.projectId)
        // Standard-Erinnerung (W17, 1 h bei Uhrzeit) aus dem Setzen der Deadline und die eigene.
        assertEquals(
            listOf(Triple(vm.taskId, ReminderKind.BEFORE_DEADLINE, 60), Triple(vm.taskId, ReminderKind.BEFORE_DEADLINE, 30)),
            data.reminders.map { Triple(it.taskId, it.kind, it.offsetMin) },
        )
    }

    @Test
    fun `recurrence needs a deadline`() {
        val vm = EditorViewModel(EditorRoute(), c)
        vm.setTitle("Miete")
        vm.setRecurrence(Recurrence(Freq.YEARLY, 1, basis = RecurrenceBasis.DEADLINE))
        // Ohne Deadline wird heute gesetzt.
        assertEquals(today, vm.state.value.draft.deadlineDate)
        assertTrue(vm.save())
        assertEquals(15, stored(vm.taskId).recurrence?.monthDay)
    }

    @Test
    fun `removing the deadline removes time and recurrence`() {
        val vm = EditorViewModel(EditorRoute(deadline = "2026-11-15"), c)
        vm.setTitle("x")
        vm.setRecurrence(Recurrence(Freq.DAILY, 1, basis = RecurrenceBasis.COMPLETION))
        vm.setDeadline(null, LocalTime.of(8, 0))
        assertTrue(vm.save())
        val task = stored(vm.taskId)
        assertNull(task.deadlineDate)
        assertNull(task.deadlineTime)
        assertNull(task.recurrence)
    }

    @Test
    fun `weekly recurrence keeps weekdays but no monthDay`() {
        val vm = EditorViewModel(EditorRoute(deadline = "2026-11-16"), c)
        vm.setTitle("x")
        vm.setRecurrence(Recurrence(Freq.WEEKLY, 2, weekdays = listOf(5, 1, 1, 9), monthDay = 3, basis = RecurrenceBasis.DEADLINE))
        assertTrue(vm.save())
        assertEquals(Recurrence(Freq.WEEKLY, 2, weekdays = listOf(1, 5), basis = RecurrenceBasis.DEADLINE), stored(vm.taskId).recurrence)
    }

    @Test
    fun `editing keeps an untouched monthDay and follows a changed deadline`() {
        write(task("t", deadline = LocalDate.of(2026, 11, 30)).copy(recurrence = monthly.copy(monthDay = 31)))

        val untouched = EditorViewModel(EditorRoute(taskId = "t"), c)
        untouched.setTitle("neu")
        assertTrue(untouched.save())
        assertEquals(31, stored("t").recurrence?.monthDay)

        val moved = EditorViewModel(EditorRoute(taskId = "t"), c)
        moved.setDeadline(LocalDate.of(2026, 12, 5), null)
        assertTrue(moved.save())
        assertEquals(5, stored("t").recurrence?.monthDay)
    }

    @Test
    fun `editing an existing task with subtasks and reminders`() {
        val now = c.clock.now()
        write(
            project("p"), project("q", sortOrder = 2048.0),
            task("t", title = "alt", projectId = "p"),
            task("keep", projectId = "p", parentId = "t", sortOrder = 1024.0),
            task("drop", projectId = "p", parentId = "t", sortOrder = 2048.0),
            Reminder("r1", now, now, taskId = "t", kind = ReminderKind.BEFORE_DEADLINE, offsetMin = 10),
        )
        val vm = EditorViewModel(EditorRoute(taskId = "t"), c)
        assertEquals(EditorMode.EDIT, vm.state.value.mode)
        assertEquals(listOf("keep", "drop"), vm.state.value.draft.subtasks.map { it.id })
        assertEquals(listOf("r1"), vm.state.value.draft.reminders.map { it.id })

        vm.setProject("q")
        vm.removeSubtask("drop")
        vm.toggleSubtask("keep")
        vm.removeReminder("r1")
        assertTrue(vm.save())

        assertEquals("q", stored("t").projectId)
        // Unteraufgaben ziehen mit um (DATENMODELL.md).
        assertEquals("q", stored("keep").projectId)
        assertTrue(stored("keep").completedAt != null)
        assertTrue(stored("drop").deleted)
        assertTrue(data.reminders.single().deleted)
    }

    @Test
    fun `a subtask has no project of its own`() {
        write(project("p"), section("s", "p"), task("parent", projectId = "p", sectionId = "s"))
        val vm = EditorViewModel(EditorRoute(parentId = "parent"), c)
        assertTrue(vm.state.value.isSubtask)
        assertEquals("parent", vm.state.value.parentTitle)
        vm.setTitle("Teil")
        assertTrue(vm.save())
        val sub = stored(vm.taskId)
        assertEquals(Triple("parent", "p", "s"), Triple(sub.parentId, sub.projectId, sub.sectionId))
    }

    @Test
    fun `a task that no longer exists`() {
        val vm = EditorViewModel(EditorRoute(taskId = "gone"), c)
        assertEquals(EditorMode.MISSING, vm.state.value.mode)
        assertFalse(vm.save())
    }

    @Test
    fun `delete and complete from the editor`() {
        write(task("t"), task("u"))
        val delete = EditorViewModel(EditorRoute(taskId = "t"), c)
        delete.delete()
        assertTrue(delete.closed.value)
        assertTrue(stored("t").deleted)

        val complete = EditorViewModel(EditorRoute(taskId = "u"), c)
        complete.setTitle("erledigt")
        complete.saveAndToggleComplete()
        assertEquals("erledigt", stored("u").title)
        assertTrue(stored("u").completedAt != null)
    }

    @Test
    fun `description counter counts code points and warns near the limit`() {
        val vm = EditorViewModel(EditorRoute(), c)
        vm.setTitle("x")
        vm.setDescription("ä\uD83D\uDE00b")
        assertEquals(3, vm.state.value.descriptionLength)
        assertEquals(SizeLevel.OK, vm.state.value.sizeLevel)

        vm.setDescription("a".repeat(10_001))
        // Zu lang wird sofort gezeigt, nicht erst beim Speichern.
        assertEquals(FieldError.TOO_LONG, vm.state.value.errors[EditorField.DESCRIPTION])
        assertFalse(vm.save())
        assertTrue(data.tasks.isEmpty())
    }

    @Test
    fun `size warning from 80 percent of 32 KiB, saving still works`() {
        val vm = EditorViewModel(EditorRoute(), c)
        vm.setTitle("x")
        val base = vm.state.value.recordBytes
        // 4 Byte je Zeichen: Zielgröße knapp unter der Speichergrenze (32 KiB − 512 Byte).
        vm.setDescription("\uD83D\uDE00".repeat((32 * 1024 - 512 - 100 - base) / 4))
        val state = vm.state.value
        assertTrue(state.descriptionLength < 10_000)
        assertTrue(state.recordBytes in (32 * 1024 * 8 / 10)..(32 * 1024 - 512))
        assertEquals(SizeLevel.WARN, state.sizeLevel)
        assertNull(state.errors[EditorField.DESCRIPTION])
        assertTrue(vm.save())
        assertEquals(1, data.tasks.size)
    }

    @Test
    fun `a description within the character limit but above 32 KiB cannot be saved`() {
        val vm = EditorViewModel(EditorRoute(), c)
        vm.setTitle("x")
        vm.setDescription("\uD83D\uDE00".repeat(9_000))
        val state = vm.state.value
        assertEquals(9_000, state.descriptionLength)
        assertEquals(SizeLevel.TOO_LARGE, state.sizeLevel)
        assertEquals(FieldError.TOO_LARGE, state.errors[EditorField.DESCRIPTION])
        assertFalse(vm.save())
        assertTrue(data.tasks.isEmpty())

        vm.setDescription("kurz")
        assertTrue(vm.save())
    }
    @Test
    fun `title and description presets fill a new task in the inbox without deadline`() {
        val vm = EditorViewModel(EditorRoute(title = "Example Domain", description = "https://example.com/"), c)
        val draft = vm.state.value.draft
        assertEquals("Example Domain" to "https://example.com/", draft.title to draft.description)
        assertNull(draft.projectId)
        assertNull(draft.deadlineDate)
        assertFalse(vm.state.value.dirty)
        assertTrue(vm.save())
        val saved = data.tasks.single()
        assertEquals("Example Domain", saved.title)
        assertEquals("https://example.com/", saved.description)
        assertNull(saved.projectId)
        assertNull(saved.deadlineDate)
        assertTrue(vm.closed.value)
    }

    @Test
    fun `draft survives a process restart through the saved state`() {
        val handle = SavedStateHandle()
        val route = EditorRoute(title = "Geteilt", description = "Text", nonce = 7)
        val first = EditorViewModel(route, c, handle)
        first.setTitle("Geändert")
        first.setDeadline(today, LocalTime.of(14, 30))
        first.setRecurrence(monthly)
        assertTrue(first.addReminder(ReminderKind.BEFORE_DEADLINE, null, 30))
        assertNull(first.addSubtask("Teil"))
        // Neuer Prozess: gleiche Vorgaben, Entwurf aus dem gesicherten Zustand.
        val restored = EditorViewModel(route, c, SavedStateHandle(mapOf(EditorViewModel.SAVED_DRAFT to handle.get<String>(EditorViewModel.SAVED_DRAFT))))
        assertEquals(first.state.value.draft, restored.state.value.draft)
        assertTrue(restored.state.value.dirty)
    }

    @Test
    fun `unreadable saved draft falls back to the presets`() {
        val vm = EditorViewModel(EditorRoute(title = "Vorgabe"), c, SavedStateHandle(mapOf(EditorViewModel.SAVED_DRAFT to "{kaputt")))
        assertEquals("Vorgabe", vm.state.value.draft.title)
        assertFalse(vm.state.value.dirty)
    }

    @Test
    fun `view model key leaves out the long texts`() {
        val key = EditorRoute(title = "T", description = "x".repeat(10_000), nonce = 3).viewModelKey()
        assertEquals(EditorRoute(nonce = 3).viewModelKey(), key)
    }
}

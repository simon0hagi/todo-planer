package de.todoplaner.app.domain

import de.todoplaner.app.MainDispatcherRule
import de.todoplaner.app.TestContainer
import de.todoplaner.app.project
import de.todoplaner.app.section
import de.todoplaner.app.task
import de.todoplaner.core.model.Freq
import de.todoplaner.core.model.Recurrence
import de.todoplaner.core.model.RecurrenceBasis
import de.todoplaner.core.model.Reminder
import de.todoplaner.core.model.ReminderKind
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
import java.time.LocalDate
import java.time.LocalTime

class ActionsTest {
    @get:Rule
    val main = MainDispatcherRule()

    private val c by lazy { TestContainer() }
    private val today = LocalDate.of(2026, 11, 15)
    private val data get() = c.repository.snapshot.value
    private fun stored(id: String) = data.tasks.first { it.id == id }

    /** Sammelt die Ereignisse für die Leiste „… · Rückgängig“. */
    private fun undoEvents(): List<UndoEvent> {
        val events = ArrayList<UndoEvent>()
        CoroutineScope(Dispatchers.Main).launch { c.undo.events.collect { events += it } }
        return events
    }

    @Test
    fun `completing marks the task and its open subtasks, undo restores them`() = runBlocking {
        c.repository.write(listOf(task("t"), task("s1", parentId = "t"), task("s2", parentId = "t")))
        val events = undoEvents()

        c.taskActions.toggleComplete("t")
        assertTrue(data.tasks.all { it.completedAt != null })
        assertEquals(UndoKind.COMPLETED, events.single().kind)

        c.clock.advanceMillis(5)
        c.undo.undo(events.single())
        assertTrue(data.tasks.all { it.completedAt == null })
    }

    @Test
    fun `completing a recurring task moves the deadline and undo removes the history entry`() = runBlocking {
        val daily = Recurrence(Freq.DAILY, 1, basis = RecurrenceBasis.DEADLINE)
        c.repository.write(listOf(task("t", deadline = today).copy(recurrence = daily)))
        val events = undoEvents()

        c.taskActions.toggleComplete("t")
        assertNull(stored("t").completedAt)
        assertEquals(today.plusDays(1), stored("t").deadlineDate)
        assertEquals(today, data.completions.single().deadlineDate)

        c.undo.undo(events.single())
        assertEquals(today, stored("t").deadlineDate)
        assertTrue(data.completions.single().deleted)
    }

    @Test
    fun `reopening a completed task`() = runBlocking {
        c.repository.write(listOf(task("t", completedAt = c.clock.now())))
        c.taskActions.toggleComplete("t")
        assertNull(stored("t").completedAt)
    }

    @Test
    fun `setting a deadline keeps monthDay in step and removing it drops time and recurrence`() = runBlocking {
        val monthly = Recurrence(Freq.MONTHLY, 1, monthDay = 15, basis = RecurrenceBasis.DEADLINE)
        c.repository.write(listOf(task("t", deadline = today).copy(recurrence = monthly)))

        c.taskActions.setDeadline("t", LocalDate.of(2026, 11, 30), LocalTime.of(14, 0))
        assertEquals(30, stored("t").recurrence?.monthDay)
        assertEquals(LocalTime.of(14, 0), stored("t").deadlineTime)

        c.taskActions.setDeadline("t", null, LocalTime.of(9, 0))
        assertNull(stored("t").deadlineDate)
        assertNull(stored("t").deadlineTime)
        assertNull(stored("t").recurrence)
    }

    @Test
    fun `deleting a task takes subtasks and reminders along, undo brings them back`() = runBlocking {
        val reminder = Reminder("r", c.clock.now(), c.clock.now(), taskId = "t", kind = ReminderKind.BEFORE_DEADLINE, offsetMin = 30)
        c.repository.write(listOf(task("t"), task("s", parentId = "t"), reminder, task("other")))
        val events = undoEvents()

        c.taskActions.delete("t")
        assertTrue(stored("t").deleted && stored("s").deleted && data.reminders.single().deleted)
        assertFalse(stored("other").deleted)
        assertEquals(UndoKind.TASK_DELETED, events.single().kind)

        c.undo.undo(events.single())
        assertFalse(stored("t").deleted || stored("s").deleted || data.reminders.single().deleted)
    }

    @Test
    fun `moving a task by menu changes only its sortOrder`() = runBlocking {
        c.repository.write(listOf(task("a", sortOrder = 1024.0), task("b", sortOrder = 2048.0), task("c", sortOrder = 3072.0)))
        c.taskActions.moveBy("a", 1)
        assertEquals(listOf("b", "a", "c"), data.tasks.sortedBy { it.sortOrder }.map { it.id })
        assertEquals(2048.0, stored("b").sortOrder, 0.0)
        c.taskActions.moveBy("a", -5)
        assertEquals(listOf("a", "b", "c"), data.tasks.sortedBy { it.sortOrder }.map { it.id })
    }

    @Test
    fun `projects sections and labels`() = runBlocking {
        val p1 = c.catalogActions.createProject("  Arbeit ", "teal")
        val p2 = c.catalogActions.createProject("Zuhause", "orange")
        assertEquals("Arbeit", data.projects.first { it.id == p1 }.name)
        assertEquals(listOf(1024.0, 2048.0), data.projects.map { it.sortOrder })

        c.catalogActions.moveProject(p2, -1)
        assertEquals(listOf(p2, p1), data.projects.sortedBy { it.sortOrder }.map { it.id })

        val s1 = c.catalogActions.createSection(p1, "Planung")
        val s2 = c.catalogActions.createSection(p1, "Nachbereitung")
        c.catalogActions.moveSection(s2, -1)
        assertEquals(listOf(s2, s1), data.sections.sortedBy { it.sortOrder }.map { it.id })
        c.catalogActions.renameSection(s1, "Plan")
        assertEquals("Plan", data.sections.first { it.id == s1 }.name)

        c.catalogActions.setArchived(p1, true)
        assertTrue(data.projects.first { it.id == p1 }.archived)

        val label = c.catalogActions.createLabel("Telefon", "blue")
        c.catalogActions.updateLabel(label, "Anrufe", "red")
        assertEquals("Anrufe" to "red", data.labels.single().let { it.name to it.color })
    }

    @Test
    fun `deleting a project with content cascades and can be undone`() = runBlocking {
        c.repository.write(
            listOf(
                project("p"), section("s", "p"),
                task("t", projectId = "p", sectionId = "s"), task("sub", projectId = "p", sectionId = "s", parentId = "t"),
                task("inbox"),
            ),
        )
        assertTrue(c.catalogActions.projectHasContent("p"))
        assertFalse(c.catalogActions.projectHasContent("empty"))
        val events = undoEvents()

        c.catalogActions.deleteProject("p")
        assertTrue(data.projects.single().deleted && data.sections.single().deleted)
        assertTrue(stored("t").deleted && stored("sub").deleted)
        assertFalse(stored("inbox").deleted)
        assertEquals(UndoKind.PROJECT_DELETED, events.single().kind)

        c.undo.undo(events.single())
        assertFalse(data.projects.single().deleted || data.sections.single().deleted || stored("t").deleted || stored("sub").deleted)
    }

    @Test
    fun `deleting a section keeps its tasks and deleting a label removes it from tasks`() = runBlocking {
        c.repository.write(listOf(project("p"), section("s", "p"), task("t", projectId = "p", sectionId = "s", labelIds = listOf("l1", "l2"))))
        val label = c.catalogActions.createLabel("Telefon", "blue")
        c.repository.write(listOf(stored("t").copy(labelIds = listOf(label, "unknown"))))
        val events = undoEvents()

        c.catalogActions.deleteSection("s")
        assertNull(stored("t").sectionId)
        assertFalse(stored("t").deleted)
        c.catalogActions.deleteLabel(label)
        assertEquals(listOf("unknown"), stored("t").labelIds)

        c.undo.undo(events[1])
        assertEquals(listOf(label, "unknown"), stored("t").labelIds)
        assertNotNull(data.labels.single { !it.deleted })
    }
}

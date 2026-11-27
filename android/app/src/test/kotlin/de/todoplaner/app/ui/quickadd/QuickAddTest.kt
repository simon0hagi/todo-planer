package de.todoplaner.app.ui.quickadd

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import de.todoplaner.app.MainDispatcherRule
import de.todoplaner.app.TestContainer
import de.todoplaner.app.label
import de.todoplaner.app.project
import de.todoplaner.app.section
import de.todoplaner.app.task
import de.todoplaner.app.ui.editor.EditorDraft
import de.todoplaner.app.ui.editor.EditorMode
import de.todoplaner.app.ui.editor.EditorViewModel
import de.todoplaner.app.ui.editor.buildTaskRecords
import de.todoplaner.app.ui.nav.EditorRoute
import de.todoplaner.core.model.Record
import de.todoplaner.core.model.ReminderKind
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

/** Schnelleingabe (UI-LEITFADEN „Vorgaben für AP26“). */
class QuickAddTest {
    @get:Rule
    val main = MainDispatcherRule()

    private val c by lazy { TestContainer() }
    private val today = LocalDate.of(2026, 11, 15)
    private val data get() = c.repository.snapshot.value
    private fun write(vararg records: Record) = runBlocking { c.repository.write(records.toList()) }
    private fun vm() = QuickAddViewModel(c)

    @Test
    fun `opening takes the presets of the view`() {
        write(project("p"), section("s", "p"), label("l"))
        val vm = vm()
        assertFalse(vm.isOpen)

        vm.open(EditorRoute(deadline = today.toString()))
        assertTrue(vm.isOpen)
        assertEquals(today, vm.session!!.draft.deadlineDate)
        assertNull(vm.session!!.draft.projectId)
        assertEquals("", vm.session!!.draft.title)

        vm.open(EditorRoute(projectId = "p", sectionId = "s"))
        assertEquals("p" to "s", vm.session!!.draft.projectId to vm.session!!.draft.sectionId)
        assertNull(vm.session!!.draft.deadlineDate)

        vm.open(EditorRoute(labelId = "l", priority = 2))
        assertEquals(listOf("l"), vm.session!!.draft.labelIds)
        assertEquals(2, vm.session!!.draft.priority)
    }

    @Test
    fun `unknown presets are dropped like in the editor`() {
        val draft = QuickAddLogic.start(EditorRoute(projectId = "weg", sectionId = "weg", labelId = "weg", deadline = "kaputt"), data) { "neu" }
        assertEquals(EditorDraft(), draft)
    }

    @Test
    fun `send is blocked while the title is empty or too long`() {
        val vm = vm()
        vm.open(EditorRoute())
        assertFalse(QuickAddLogic.canSend(vm.session!!.draft))
        assertFalse(vm.send())
        vm.setTitle("   ")
        assertFalse(vm.send())
        vm.setTitle("x".repeat(501))
        assertFalse(QuickAddLogic.canSend(vm.session!!.draft))
        assertNotNull(QuickAddLogic.titleError(vm.session!!.draft))
        assertFalse(vm.send())
        assertTrue(data.tasks.isEmpty())
        // Ein leerer Titel zeigt keinen Fehler, er sperrt nur das Senden.
        vm.setTitle("")
        assertNull(QuickAddLogic.titleError(vm.session!!.draft))
    }

    @Test
    fun `send creates the task, stays open and resets to the presets`() {
        write(project("p"), project("q"), section("s", "p"))
        val vm = vm()
        vm.open(EditorRoute(projectId = "p", sectionId = "s"))
        vm.setTitle("  Milch kaufen ")
        vm.setProject("q", null)
        vm.setDeadline(today.plusDays(1))
        vm.setPriority(1)
        assertTrue(vm.setReminder(ReminderKind.BEFORE_DEADLINE, null, 30))

        assertTrue(vm.send())

        val created = data.tasks.single()
        assertEquals("Milch kaufen", created.title)
        assertEquals("q", created.projectId)
        assertNull(created.sectionId)
        assertEquals(today.plusDays(1), created.deadlineDate)
        assertEquals(1, created.priority)
        assertEquals(30, data.reminders.single { it.taskId == created.id }.offsetMin)

        assertTrue(vm.isOpen)
        val reset = vm.session!!.draft
        assertEquals("", reset.title)
        assertEquals("p" to "s", reset.projectId to reset.sectionId)
        assertNull(reset.deadlineDate)
        assertEquals(4, reset.priority)
        assertTrue(reset.reminders.isEmpty())

        // Mehrere hintereinander
        vm.setTitle("Brot")
        assertTrue(vm.send())
        assertEquals(2, data.tasks.size)
        assertEquals("s", data.tasks.first { it.title == "Brot" }.sectionId)
    }

    @Test
    fun `send uses the same way as the editor`() {
        write(project("p"), task("before", projectId = "p", sortOrder = 2048.0))
        val draft = EditorDraft(title = "Neu", projectId = "p", priority = 3, deadlineDate = today)
        val now = Instant.parse("2026-11-15T10:00:00Z")
        val editor = EditorViewModel(EditorRoute(projectId = "p"), c)
        val fromEditor = editor.buildRecords(draft, data, now)
        val fromQuickAdd = buildTaskRecords(editor.taskId, null, draft, data, now)
        assertEquals(fromEditor, fromQuickAdd)
        // Neue Aufgabe ans Ende ihrer Gruppe, wie im Editor.
        val created = fromQuickAdd.single() as de.todoplaner.core.model.Task
        assertTrue(created.sortOrder > 2048.0)
    }

    @Test
    fun `closing drops the input without asking`() {
        val vm = vm()
        vm.open(EditorRoute())
        vm.setTitle("Halb getippt")
        vm.close()
        assertFalse(vm.isOpen)
        vm.open(EditorRoute())
        assertEquals("", vm.session!!.draft.title)
        assertTrue(data.tasks.isEmpty())
    }

    @Test
    fun `plus hands title and values to the editor`() {
        write(project("p"), section("s", "p"), label("l"))
        val vm = vm()
        vm.open(EditorRoute(labelId = "l"))
        vm.setTitle("Steuer")
        vm.setProject("p", "s")
        vm.setDeadline(today.plusDays(2))
        vm.setPriority(2)
        assertTrue(vm.setReminder(ReminderKind.ABSOLUTE, Instant.parse("2026-11-16T08:00:00Z"), null))

        val route = vm.toEditor(nonce = 7)!!
        assertFalse(vm.isOpen)
        assertFalse(vm.animateClose)
        assertEquals(7L, route.nonce)
        assertNull(route.taskId)
        // Vorbelegung der Ansicht bleibt die Grundlage.
        assertEquals("l", route.labelId)

        val editor = EditorViewModel(route, c)
        val state = editor.state.value
        assertEquals(EditorMode.NEW, state.mode)
        assertEquals("Steuer", state.draft.title)
        assertEquals("p" to "s", state.draft.projectId to state.draft.sectionId)
        assertEquals(today.plusDays(2), state.draft.deadlineDate)
        assertEquals(2, state.draft.priority)
        assertEquals(listOf("l"), state.draft.labelIds)
        assertEquals(ReminderKind.ABSOLUTE, state.draft.reminders.single().kind)
        // Noch nicht gespeichert; Schließen fragt nach.
        assertTrue(data.tasks.isEmpty())
        assertTrue(state.dirty)
        assertTrue(editor.save())
        assertEquals("Steuer", data.tasks.single().title)
    }

    @Test
    fun `quick draft does not change the editor view model key`() {
        val base = EditorRoute(projectId = "p", nonce = 3)
        assertEquals(base.viewModelKey(), base.copy(quickDraft = "{\"title\":\"x\"}").viewModelKey())
    }

    @Test
    fun `without a date only the absolute reminder is possible`() {
        val vm = vm()
        vm.open(EditorRoute())
        assertTrue(QuickAddLogic.onlyAbsoluteReminder(vm.session!!.draft))
        assertFalse(vm.setReminder(ReminderKind.BEFORE_DEADLINE, null, 30))
        assertFalse(vm.setReminder(ReminderKind.BEFORE_BLOCK, null, 30))
        assertTrue(vm.setReminder(ReminderKind.ABSOLUTE, Instant.parse("2026-11-16T08:00:00Z"), null))

        vm.setDeadline(today)
        assertFalse(QuickAddLogic.onlyAbsoluteReminder(vm.session!!.draft))
        assertTrue(vm.setReminder(ReminderKind.BEFORE_DEADLINE, null, 10))
        assertEquals(1, vm.session!!.draft.reminders.size)

        // Datum entfernen: die Erinnerung zur Deadline entfällt.
        vm.setDeadline(null)
        assertTrue(vm.session!!.draft.reminders.isEmpty())
        vm.clearReminder()
        assertTrue(vm.session!!.draft.reminders.isEmpty())
    }

    @Test
    fun `inbox has no sections and titles stay on one line`() {
        val draft = QuickAddLogic.withProject(EditorDraft(projectId = "p", sectionId = "s"), null, "s")
        assertNull(draft.projectId)
        assertNull(draft.sectionId)
        assertEquals("a b c", QuickAddLogic.cleanTitle("a\nb\r\nc"))
    }

    @Test
    fun `project choices list active projects with their sections`() {
        write(
            project("b", sortOrder = 2.0), project("a", sortOrder = 1.0), project("x", archived = true),
            section("s2", "a", sortOrder = 2.0), section("s1", "a", sortOrder = 1.0),
        )
        val choices = QuickAddLogic.projectChoices(data)
        assertEquals(listOf("a", "b"), choices.map { it.project.id })
        assertEquals(listOf("s1", "s2"), choices.first().sections.map { it.id })
        assertTrue(choices[1].sections.isEmpty())
    }

    @Test
    fun `the bar grows out of the plus button`() {
        val origin = Rect(Offset(900f, 1700f), Size(150f, 150f))
        val target = Rect(Offset(0f, 1500f), Size(1080f, 300f))
        assertEquals(origin, quickAddContainerRect(origin, target, 0f))
        assertEquals(target, quickAddContainerRect(origin, target, 1f))
        val half = quickAddContainerRect(origin, target, 0.5f)
        assertEquals(450f, half.left, 0.01f)
        assertEquals(1600f, half.top, 0.01f)
        // Ohne sichtbares „+“ steht die Fläche gleich da und blendet nur ein.
        assertEquals(target, quickAddContainerRect(null, target, 0.2f))
        assertEquals(0.2f, quickAddContentAlpha(0.2f, fromOrigin = false), 0.001f)
        // Aus dem „+“: erst verblasst das Symbol, dann blendet der Inhalt ein.
        assertEquals(1f, quickAddIconAlpha(0f), 0.001f)
        assertEquals(0f, quickAddIconAlpha(0.3f), 0.001f)
        assertEquals(0f, quickAddContentAlpha(0.3f, fromOrigin = true), 0.001f)
        assertEquals(1f, quickAddContentAlpha(1f, fromOrigin = true), 0.001f)
        assertEquals(200, QUICK_ADD_TRANSFORM_MS)
    }
}

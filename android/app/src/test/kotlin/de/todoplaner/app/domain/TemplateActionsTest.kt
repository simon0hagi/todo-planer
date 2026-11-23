package de.todoplaner.app.domain

import de.todoplaner.app.MainDispatcherRule
import de.todoplaner.app.T0
import de.todoplaner.app.TestContainer
import de.todoplaner.app.label
import de.todoplaner.app.project
import de.todoplaner.app.section
import de.todoplaner.app.task
import de.todoplaner.app.ui.manage.buildCatalog
import de.todoplaner.core.logic.templateFromProject
import de.todoplaner.core.model.Project
import de.todoplaner.core.model.Template
import de.todoplaner.core.repo.SyncStatus
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import java.time.LocalDate

/** Vorlagen (O15, AP16): speichern, daraus anlegen, umbenennen, löschen – jeweils mit Rückgängig. */
class TemplateActionsTest {
    @get:Rule
    val main = MainDispatcherRule()

    private val c by lazy { TestContainer() }
    private val data get() = c.repository.snapshot.value

    private fun undoEvents(): List<UndoEvent> {
        val events = ArrayList<UndoEvent>()
        CoroutineScope(Dispatchers.Main).launch { c.undo.events.collect { events += it } }
        return events
    }

    private suspend fun seed() {
        c.repository.write(
            listOf(
                project("p", name = "Umzug", sortOrder = 1024.0),
                project("q", name = "Anderes", sortOrder = 4096.0),
                section("sA", "p", 1024.0),
                section("sB", "p", 2048.0),
                label("l1"),
                task("a", title = "Kartons", projectId = "p", deadline = LocalDate.of(2026, 12, 1), labelIds = listOf("l1"), sortOrder = 1024.0),
                task("b", title = "Termin", projectId = "p", sectionId = "sA", priority = 2, sortOrder = 1024.0),
                task("b1", title = "Kalender", projectId = "p", sectionId = "sA", parentId = "b", sortOrder = 1024.0),
                task("c", title = "Bücher", projectId = "p", sectionId = "sB", sortOrder = 1024.0, completedAt = T0),
            ),
        )
    }

    @Test
    fun `saving a project as template, undo removes it`() = runBlocking {
        seed()
        val events = undoEvents()
        val result = c.catalogActions.saveTemplate("p", "  Umzug-Vorlage ")
        val id = (result as SaveTemplateResult.Saved).id
        val stored = data.templates.single { it.id == id }
        assertEquals("Umzug-Vorlage", stored.name)
        assertEquals(templateFromProject(data, "p")!!.toJson(), stored.content)
        assertEquals(UndoKind.TEMPLATE_SAVED, events.single().kind)

        c.clock.advanceMillis(5)
        c.undo.undo(events.single())
        assertTrue(data.templates.single().deleted)
    }

    @Test
    fun `too large templates are not saved`() = runBlocking {
        c.repository.write(
            listOf(project("q", name = "Gross")) +
                (1..4).map { task("g$it", projectId = "q", description = "x".repeat(if (it == 4) 5_000 else 9_000)) },
        )
        assertEquals(SaveTemplateResult.TooLarge, c.catalogActions.saveTemplate("q", "Gross"))
        assertTrue(data.templates.isEmpty())
        assertEquals(SaveTemplateResult.Missing, c.catalogActions.saveTemplate("gibt-es-nicht", "X"))
    }

    @Test
    fun `creating from a template appends the project and undo removes everything in one step`() = runBlocking {
        seed()
        val saved = c.catalogActions.saveTemplate("p", "Umzug") as SaveTemplateResult.Saved
        val events = undoEvents()
        val newId = checkNotNull(c.catalogActions.createFromTemplate(saved.id, "Umzug 2027"))

        val created = data.projects.single { it.id == newId }
        assertEquals("Umzug 2027", created.name)
        assertEquals(4096.0 + 1024.0, created.sortOrder, 0.0)
        // Rundlauf: das neue Projekt ergibt dieselbe Vorlage.
        assertEquals(templateFromProject(data, "p"), templateFromProject(data, newId))
        val event = events.single()
        assertEquals(UndoKind.PROJECT_FROM_TEMPLATE, event.kind)
        assertEquals(1 + 2 + 3, event.revert.size)

        c.clock.advanceMillis(5)
        c.undo.undo(event)
        assertTrue(data.projects.single { it.id == newId }.deleted)
        assertTrue(data.sections.filter { it.projectId == newId }.all { it.deleted })
        assertTrue(data.tasks.filter { it.projectId == newId }.all { it.deleted })
    }

    @Test
    fun `unreadable version creates nothing`() = runBlocking {
        val content = Json.parseToJsonElement("""{"version":2,"tasks":[]}""").jsonObject
        c.repository.write(listOf(Template(id = "t9", createdAt = T0, updatedAt = T0, name = "Neu", content = content)))
        assertNull(c.catalogActions.createFromTemplate("t9", "X"))
        assertTrue(data.projects.isEmpty())
        val item = buildCatalog(data, SyncStatus()).templates.single()
        assertNull(item.counts)
    }

    @Test
    fun `rename and delete with undo, catalog lists by name with counts`() = runBlocking {
        seed()
        val a = (c.catalogActions.saveTemplate("p", "b-Vorlage") as SaveTemplateResult.Saved).id
        c.catalogActions.saveTemplate("q", "A-Vorlage")
        assertEquals(listOf("A-Vorlage", "b-Vorlage"), buildCatalog(data, SyncStatus()).templates.map { it.name })
        assertEquals(TemplateCounts(2, 3), buildCatalog(data, SyncStatus()).templates.last().counts)

        c.catalogActions.renameTemplate(a, " Neu ")
        assertEquals("Neu", data.templates.single { it.id == a }.name)

        val events = undoEvents()
        c.catalogActions.deleteTemplate(a)
        assertTrue(data.templates.single { it.id == a }.deleted)
        assertEquals(UndoKind.TEMPLATE_DELETED, events.single().kind)
        c.clock.advanceMillis(5)
        c.undo.undo(events.single())
        assertTrue(!data.templates.single { it.id == a }.deleted)
        assertEquals(listOf<Project>(), data.projects.filter { it.deleted })
    }
}

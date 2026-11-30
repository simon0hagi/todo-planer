package de.todoplaner.core.logic

import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.model.Label
import de.todoplaner.core.model.Project
import de.todoplaner.core.model.Section
import de.todoplaner.core.model.Task
import de.todoplaner.core.model.ViewMode
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import java.time.Instant
import java.time.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * Vorlagen (LOGIC.md 12): Rundlauf Projekt → Vorlage → neues Projekt → Vorlage und tolerantes
 * Lesen von `content`. Die gemeinsamen Testfälle laufen in [SharedVectorsTest].
 */
class TemplatesTest {
    private val t0 = Instant.parse("2026-01-01T00:00:00Z")
    private val now = Instant.parse("2026-11-23T18:00:00Z")

    private fun counter(prefix: String): () -> String {
        var i = 0
        return { "$prefix${++i}" }
    }

    private fun task(
        id: String,
        title: String,
        sortOrder: Double,
        sectionId: String? = null,
        parentId: String? = null,
        priority: Int = 4,
        description: String = "",
        labelIds: List<String> = emptyList(),
        durationMin: Int? = null,
        deadlineDate: LocalDate? = null,
        completedAt: Instant? = null,
    ) = Task(
        id = id, createdAt = t0, updatedAt = t0, title = title, description = description, priority = priority,
        projectId = "p1", sectionId = sectionId, parentId = parentId, labelIds = labelIds,
        deadlineDate = deadlineDate, durationMin = durationMin, completedAt = completedAt, sortOrder = sortOrder,
    )

    private val labels = listOf(
        Label("l1", t0, t0, name = "l1", color = "gray"),
        Label("l2", t0, t0, name = "l2", color = "gray"),
    )

    private val source = DataSnapshot(
        projects = listOf(Project("p1", t0, t0, name = "Umzug", color = "violet", sortOrder = 2048.0, viewMode = ViewMode.BOARD)),
        sections = listOf(
            Section("sb", t0, t0, projectId = "p1", name = "Packen", sortOrder = 5.0),
            Section("sa", t0, t0, projectId = "p1", name = "Planen", sortOrder = 1.0),
            Section("sleer", t0, t0, projectId = "p1", name = "Leer", sortOrder = 9.0),
        ),
        labels = labels,
        tasks = listOf(
            task("x1", "Ohne Abschnitt", 3.0, priority = 1, deadlineDate = LocalDate.of(2026, 12, 1)),
            task("x1a", "Unter x1", 7.0, parentId = "x1", durationMin = 45),
            task("a1", "Termin", 10.0, sectionId = "sa", description = "Mit Notiz", labelIds = listOf("l2", "l1")),
            task("a1b", "Zweite", 20.0, sectionId = "sa", parentId = "a1"),
            task("a1a", "Erste", 10.0, sectionId = "sa", parentId = "a1"),
            task("a2", "Danach", 11.0, sectionId = "sa"),
            task("b1", "Bücher", -4.0, sectionId = "sb", priority = 3),
            task("done", "Fertig", 0.0, sectionId = "sb", completedAt = now),
        ),
    )

    @Test
    fun `Rundlauf ergibt denselben Inhalt`() {
        val content = assertNotNull(templateFromProject(source, "p1"))
        val created = instantiateTemplate(content.toJson(), "Umzug 2027", 4096.0, labels, now, counter("n"))
        assertEquals(1 + 3 + 7, created.size)
        val project = created.filterIsInstance<Project>().single()
        assertEquals("Umzug 2027", project.name)
        assertEquals("violet", project.color)
        assertEquals(ViewMode.BOARD, project.viewMode)
        assertEquals(4096.0, project.sortOrder)

        val again = templateFromProject(
            DataSnapshot(
                projects = listOf(project),
                sections = created.filterIsInstance<Section>(),
                tasks = created.filterIsInstance<Task>(),
                labels = labels,
            ),
            project.id,
        )
        assertEquals(content, again)
        assertEquals(content.toJson(), again?.toJson())
        assertEquals(7, templateStats(content.toJson())?.second)
    }

    @Test
    fun `keine Deadlines und nichts Erledigtes`() {
        val content = assertNotNull(templateFromProject(source, "p1")).toJson()
        val tasks = instantiateTemplate(content, "X", 0.0, labels, now, counter("n")).filterIsInstance<Task>()
        assertTrue(tasks.none { it.title == "Fertig" })
        assertTrue(tasks.all { it.deadlineDate == null && it.recurrence == null && it.completedAt == null })
    }

    private fun json(text: String): JsonObject = Json.parseToJsonElement(text).jsonObject

    private fun run(content: String) = instantiateTemplate(json(content), "Neu", 1024.0, emptyList(), now, counter("n"))

    @Test
    fun `ohne lesbare Version entsteht nichts`() {
        assertEquals(emptyList(), run("""{}"""))
        assertEquals(emptyList(), run("""{"version":"1"}"""))
        assertEquals(emptyList(), run("""{"version":2}"""))
        assertNull(templateStats(json("""{"version":2}""")))
    }

    @Test
    fun `fehlende Listen ergeben ein leeres Projekt mit Vorgaben`() {
        val created = run("""{"version":1}""")
        val p = created.single() as Project
        assertEquals("gray", p.color)
        assertEquals(ViewMode.LIST, p.viewMode)
    }

    @Test
    fun `unpassende Eintraege werden uebersprungen, unpassende Werte ersetzt`() {
        val created = run(
            """
            {"version":1,"future":{"x":1},"project":{"color":42,"viewMode":"kanban"},
             "sections":[null,"x",{"key":"s1"},{"key":"s1","name":"A"},{"key":"s1","name":"doppelt"},{"name":"ohne"}],
             "tasks":[
               {"key":"t0","title":""},
               {"key":"t1","title":"Gut","sectionKey":"s1","priority":9,"durationMin":2,"description":7,"labelIds":"l1","extra":true},
               {"key":"t1","title":"Doppelt"},
               {"key":"t2","title":"Kind von unlesbarem","parentKey":"t0"},
               {"key":"t3","title":"Vorwärts","parentKey":"t4"},
               {"key":"t4","title":"Später"},
               {"key":"t5","title":"Selbst","parentKey":"t5"}
             ]}
            """,
        )
        val sections = created.filterIsInstance<Section>()
        assertEquals(listOf("A"), sections.map { it.name })
        val tasks = created.filterIsInstance<Task>()
        assertEquals(listOf("Gut", "Kind von unlesbarem", "Vorwärts", "Später", "Selbst"), tasks.map { it.title })
        val first = tasks.first()
        assertEquals(4, first.priority)
        assertNull(first.durationMin)
        assertEquals("", first.description)
        assertEquals(emptyList(), first.labelIds)
        assertEquals(sections.single().id, first.sectionId)
        assertTrue(tasks.all { it.parentId == null })
        assertEquals(listOf(1024.0, 2048.0, 3072.0, 4096.0), tasks.drop(1).map { it.sortOrder })
        val p = created.filterIsInstance<Project>().single()
        assertEquals("gray", p.color)
        assertEquals(ViewMode.LIST, p.viewMode)
    }
}

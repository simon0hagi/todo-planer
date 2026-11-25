package de.todoplaner.core.logic

import de.todoplaner.core.model.Project
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import java.time.Instant
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs

/** Ergänzende Prüfungen des Codecs, die sich nicht sprachneutral als Testfall ausdrücken lassen. */
class RecordCodecTest {
    private val t = Instant.parse("2026-11-15T14:30:00Z")

    private fun project(sortOrder: Double) =
        Project(id = "p1", createdAt = t, updatedAt = t, name = "Uni", color = "blue", sortOrder = sortOrder)

    @Test
    fun `Zeitpunkte werden immer mit Millisekunden geschrieben`() {
        assertEquals("2026-11-15T14:30:00.000Z", formatInstant(t))
        assertEquals("2026-11-15T14:30:00.123Z", formatInstant(Instant.parse("2026-11-15T14:30:00.123456789Z")))
        assertEquals("\"2026-11-15T14:30:00.000Z\"", encodeRecord(project(0.0))["createdAt"].toString())
    }

    @Test
    fun `ganzzahliges sortOrder wird ohne Nachkommastelle geschrieben, wie in JavaScript`() {
        assertEquals("1024", encodeRecord(project(1024.0))["sortOrder"].toString())
        assertEquals("0", encodeRecord(project(-0.0))["sortOrder"].toString())
        assertEquals("1536.5", encodeRecord(project(1536.5))["sortOrder"].toString())
        assertEquals("-1024", encodeRecord(project(-1024.0))["sortOrder"].toString())
    }

    @Test
    fun `sortOrder 1024 und 1024_0 lesen denselben Wert`() {
        for (text in listOf("1024", "1024.0", "1.024e3", "1024E0")) {
            val raw = Json.parseToJsonElement(
                """{"type":"project","id":"p1","createdAt":"2026-11-15T14:30:00.000Z","updatedAt":"2026-11-15T14:30:00.000Z",
                   "deleted":false,"name":"Uni","color":"blue","sortOrder":$text,"archived":false,"viewMode":"list"}""",
            ).jsonObject
            val result = assertIs<ParseResult.Valid>(parseRecord(raw), text)
            assertEquals(1024.0, (result.record as Project).sortOrder, text)
        }
    }

    @Test
    fun `Rundlauf Datensatz - JSON - Datensatz ist verlustfrei`() {
        val p = project(1536.25)
        assertEquals(ParseResult.Valid(p), parseRecord(encodeRecord(p)))
    }

    @Test
    fun `parseRecord wirft bei beliebigem Unsinn nie`() {
        val values = listOf(
            JsonNull, JsonPrimitive(1), JsonPrimitive("x"), JsonPrimitive(true), JsonPrimitive(1e308),
            JsonArray(emptyList()), JsonObject(emptyMap()),
        )
        val types = listOf("project", "section", "task", "label", "reminder", "timeBlock", "completion", "filter", "template", "settings")
        val fields = listOf(
            "id", "createdAt", "updatedAt", "deleted", "name", "color", "sortOrder", "archived", "viewMode", "projectId",
            "title", "description", "priority", "sectionId", "parentId", "labelIds", "deadlineDate", "deadlineTime",
            "startDate", "durationMin", "recurrence", "completedAt", "taskId", "kind", "at", "offsetMin", "startAt", "endAt",
            "criteria", "content", "weekStart",
        )
        for (type in types) {
            for (field in fields) {
                for (v in values) {
                    val raw = JsonObject(mapOf("type" to JsonPrimitive(type), field to v))
                    parseRecord(raw) // darf nicht werfen
                }
            }
            parseRecord(JsonObject(mapOf("type" to JsonPrimitive(type))))
        }
        assertIs<ParseResult.Invalid>(parseRecord(JsonObject(emptyMap())))
        assertIs<ParseResult.Invalid>(parseRecord(JsonObject(mapOf("type" to JsonNull))))
    }

    @Test
    fun `Schaltsekunde 23_59_60 ist kein gueltiger Zeitpunkt`() {
        val raw = Json.parseToJsonElement(
            """{"type":"label","id":"l1","createdAt":"2026-12-31T23:59:60.000Z","updatedAt":"2026-11-15T14:30:00.000Z",
               "deleted":false,"name":"x","color":"red"}""",
        ).jsonObject
        assertIs<ParseResult.Invalid>(parseRecord(raw))
    }

    @Test
    fun `ohne Rohfassung ist mergeRecord gleich encodeRecord`() {
        val p = project(2048.0)
        assertEquals(encodeRecord(p), mergeRecord(null, p))
    }
}

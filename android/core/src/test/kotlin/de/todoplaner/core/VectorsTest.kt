package de.todoplaner.core

import de.todoplaner.core.testing.Vectors
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * Phase 0: prüft nur, dass die gemeinsamen Testfälle lesbar und wohlgeformt sind.
 * Die eigentlichen Prüfungen der Logik gegen diese Fälle entstehen in AP5 und AP6.
 */
class VectorsTest {
    @Test
    fun `Dateien aus Phase 0 sind vorhanden`() {
        val expected = listOf(
            "notifications", "recurrence", "sync-client", "sync-server",
            "views-inbox", "views-today", "views-upcoming",
        )
        assertTrue(Vectors.list().containsAll(expected), "gefunden: ${Vectors.list()}")
    }

    @Test
    fun `alle Dateien sind wohlgeformt`() {
        for (name in Vectors.list()) {
            val file = Vectors.load(name)
            assertTrue(file.getValue("area").jsonPrimitive.isString, "$name: area")
            assertTrue(file.getValue("function").jsonPrimitive.isString, "$name: function")

            val cases = file.getValue("cases").jsonArray.map { it.jsonObject }
            assertTrue(cases.isNotEmpty(), "$name: keine Fälle")

            val names = cases.map { it.getValue("name").jsonPrimitive.content }
            assertEquals(names.size, names.toSet().size, "$name: Fallnamen müssen eindeutig sein")

            for (case in cases) {
                val ok = "steps" in case || ("input" in case && "expected" in case)
                assertTrue(ok, "$name / ${case["name"]}: input+expected oder steps fehlt")
            }
        }
    }
}

package de.todoplaner.core

import de.todoplaner.core.testing.Vectors
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * Prüft, dass die gemeinsamen Testfälle lesbar und wohlgeformt sind. Ausgeführt werden sie in
 * logic/SharedVectorsTest.kt (Logik) bzw. server/tests (sync-server).
 */
class VectorsTest {
    @Test
    fun `Dateien aus Phase 0 und dem Abgleich nach Welle 1 sind vorhanden`() {
        val expected = listOf(
            // Phase 0
            "notifications", "recurrence", "sync-client", "sync-server",
            "views-inbox", "views-today", "views-upcoming",
            // Abgleich AP2/AP5
            "completeTask", "dayView", "deleteCascade", "localDate", "mergeRecord", "needsRenumber",
            "parseRecord", "projectView", "renumber", "reopenTask", "resolveSettings", "sortOrderBetween",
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

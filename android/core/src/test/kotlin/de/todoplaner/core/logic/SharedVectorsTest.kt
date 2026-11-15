package de.todoplaner.core.logic

import de.todoplaner.core.testing.Vectors
import de.todoplaner.core.testing.vectorFileNode
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.DynamicNode
import org.junit.jupiter.api.TestFactory
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * Führt jeden Fall jeder Datei in spec/vectors gegen die Kotlin-Logik aus. Ausgenommen sind nur
 * die Dateien in [Vectors.RUN_ELSEWHERE] (Abgleich/Server). Eine Datei ohne Läufer lässt den Test
 * fehlschlagen.
 */
class SharedVectorsTest {
    @TestFactory
    fun `spec-vectors`(): List<DynamicNode> {
        val files = Vectors.list().filterNot { it in Vectors.RUN_ELSEWHERE }
        assertTrue(files.isNotEmpty(), "keine Testfall-Dateien gefunden")
        return files.map { vectorFileNode(it, Vectors.load(it)) }
    }

    @Test
    fun `anderswo ausgefuehrte Dateien sind vorhanden und haben die erwartete Funktion`() {
        val files = Vectors.list()
        for ((name, function) in Vectors.RUN_ELSEWHERE) {
            assertTrue(name in files, "$name fehlt in spec/vectors")
            assertEquals(function, Vectors.load(name).getValue("function").jsonPrimitive.content, name)
        }
    }
}

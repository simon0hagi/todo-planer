package de.todoplaner.core.logic

import de.todoplaner.core.testing.RUNNERS
import de.todoplaner.core.testing.Vectors
import de.todoplaner.core.testing.dynamicTests
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.TestFactory
import kotlin.test.Test
import kotlin.test.assertTrue

/** Gemeinsame Testfälle aus spec/vectors (ohne sync-*, die gehören zu AP1/AP3/AP6). */
class SharedVectorsTest {
    private fun file(name: String): List<DynamicTest> = dynamicTests("spec/vectors/$name.json", Vectors.load(name))

    @TestFactory
    fun recurrence() = file("recurrence")

    @TestFactory
    fun notifications() = file("notifications")

    @TestFactory
    fun `views-today`() = file("views-today")

    @TestFactory
    fun `views-upcoming`() = file("views-upcoming")

    @TestFactory
    fun `views-inbox`() = file("views-inbox")

    @Test
    fun `jede Logik-Datei hat einen Test`() {
        val covered = setOf("recurrence", "notifications", "views-today", "views-upcoming", "views-inbox")
        val logicFiles = Vectors.list().filterNot { it.startsWith("sync-") }
        val missing = logicFiles - covered
        assertTrue(missing.isEmpty(), "neue Testfall-Dateien ohne Test: $missing")
        for (name in logicFiles) {
            val function = Vectors.load(name).getValue("function").jsonPrimitive.content
            assertTrue(function in RUNNERS, "$name: kein Läufer für $function")
        }
    }
}

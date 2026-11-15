package de.todoplaner.core.testing

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import org.junit.jupiter.api.DynamicTest
import kotlin.test.Test
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertTrue

/** Prüft die Testhilfe selbst: Sie muss Abweichungen auch wirklich melden. */
class VectorHarnessTest {
    private fun j(text: String) = Json.parseToJsonElement(text)

    @Test
    fun `jsonEquals vergleicht Zahlen nach Wert, sonst genau`() {
        assertTrue(jsonEquals(j("1024"), j("1024.0")))
        assertTrue(jsonEquals(j("""{"a":1,"b":[1.5,null]}"""), j("""{"b":[1.50,null],"a":1e0}""")))
        assertFalse(jsonEquals(j("\"1024\""), j("1024")))
        assertFalse(jsonEquals(j("""["a","b"]"""), j("""["b","a"]""")))
        assertFalse(jsonEquals(j("""{"a":null}"""), j("{}")))
        assertFalse(jsonEquals(j("null"), j("false")))
        assertFalse(jsonEquals(j("1024"), j("1024.0001")))
    }

    @Test
    fun `falsche Erwartung laesst den Fall mit seinem Namen fehlschlagen`() {
        val file = j(
            """{"area":"x","function":"inboxView","cases":[
                 {"name":"absichtlich falsch","input":{"tasks":[{"id":"a"}]},"expected":["b"]}]}""",
        ).jsonObject
        val test = dynamicTests("selbsttest", file).single()
        val error = assertFailsWith<AssertionError> { test.executable.execute() }
        assertTrue(error.message!!.contains("absichtlich falsch"), error.message)
    }

    @Test
    fun `Datei ohne Laeufer laesst den Test fehlschlagen`() {
        val file = j("""{"area":"x","function":"gibtEsNicht","cases":[{"name":"a","input":{},"expected":1}]}""").jsonObject
        val node = vectorFileNode("neu", file)
        val test = assertIs<DynamicTest>(node)
        val error = assertFailsWith<AssertionError> { test.executable.execute() }
        assertTrue(error.message!!.contains("gibtEsNicht"), error.message)
    }
}

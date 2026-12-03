package de.todoplaner.app.i18n

import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.File

/**
 * No user-visible German in Kotlin (AP31): every string literal in `src/main/kotlin` (comments
 * left out) is checked with [GermanText]. All UI texts come from resources.
 */
class NoHardcodedGermanTest {
    /** Files whose literals are not UI texts. */
    private val allowedFiles = setOf(
        // Sample data for the in-memory preview only (user data, never translated).
        "DemoData.kt",
    )

    private val literal = Regex("\"((?:[^\"\\\\]|\\\\.)*)\"")

    @Test
    fun `no German string literals in app sources`() {
        val root = File("src/main/kotlin")
        val hits = root.walkTopDown().filter { it.isFile && it.extension == "kt" && it.name !in allowedFiles }.flatMap { file ->
            var inBlockComment = false
            file.readLines().mapIndexedNotNull { index, raw ->
                var line = raw.trim()
                if (inBlockComment) {
                    if (!line.contains("*/")) return@mapIndexedNotNull null
                    line = line.substringAfter("*/")
                    inBlockComment = false
                }
                if (line.startsWith("/*") && !line.contains("*/")) {
                    inBlockComment = true
                    return@mapIndexedNotNull null
                }
                if (line.startsWith("//") || line.startsWith("*") || line.startsWith("/*")) return@mapIndexedNotNull null
                // Trailing comment: "//" that is not part of a URL like "https://".
                line = line.replace(Regex("(?<![:\"])//.*$"), "")
                literal.findAll(line).mapNotNull { m -> GermanText.find(m.groupValues[1])?.let { "${file.name}:${index + 1}: ${m.value} ($it)" } }
                    .firstOrNull()
            }
        }.toList()
        assertEquals("German literals in Kotlin sources", emptyList<String>(), hits)
    }
}

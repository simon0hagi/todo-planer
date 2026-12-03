package de.todoplaner.app.i18n

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.w3c.dom.Element
import java.io.File
import javax.xml.parsers.DocumentBuilderFactory

/**
 * Catalog completeness (AP31): English base (`values/`) and German (`values-de/`) have the same
 * keys, no empty values, the same placeholders, and the English file contains no German.
 */
class StringCatalogTest {
    private data class Entry(val values: Map<String, String>, val translatable: Boolean)

    private fun load(path: String): Map<String, Entry> {
        val file = File(path)
        assertTrue("missing $path (working dir ${File(".").absolutePath})", file.isFile)
        val doc = DocumentBuilderFactory.newInstance().newDocumentBuilder().parse(file)
        val result = linkedMapOf<String, Entry>()
        val root = doc.documentElement
        val nodes = root.childNodes
        for (i in 0 until nodes.length) {
            val e = nodes.item(i) as? Element ?: continue
            val name = e.getAttribute("name")
            val translatable = e.getAttribute("translatable") != "false"
            result[name] = when (e.tagName) {
                "string" -> Entry(mapOf("" to e.textContent), translatable)
                "plurals" -> {
                    val items = e.getElementsByTagName("item")
                    Entry((0 until items.length).associate { j ->
                        val item = items.item(j) as Element
                        item.getAttribute("quantity") to item.textContent
                    }, translatable)
                }
                else -> error("unexpected <${e.tagName}> $name")
            }
        }
        return result
    }

    private val english = load("src/main/res/values/strings.xml")
    private val german = load("src/main/res/values-de/strings.xml")
    private val placeholder = Regex("%(\\d+\\$)?[sd]")

    @Test
    fun `same keys in both languages`() {
        val translatable = english.filterValues { it.translatable }.keys
        assertEquals(translatable.sorted(), german.keys.sorted())
        assertTrue("German must not contain untranslatable keys", german.keys.none { english[it]?.translatable == false })
    }

    @Test
    fun `no empty values and the same plural quantities`() {
        (english + german.mapKeys { "de:" + it.key }).forEach { (key, entry) ->
            entry.values.forEach { (q, v) -> assertTrue("$key $q is empty", v.isNotBlank()) }
        }
        german.forEach { (key, entry) ->
            assertEquals("plural quantities of $key", english.getValue(key).values.keys, entry.values.keys)
        }
    }

    @Test
    fun `same placeholders in both languages`() {
        german.forEach { (key, entry) ->
            val en = english.getValue(key).values.values.flatMap { placeholder.findAll(it).map { m -> m.value } }.toSet()
            val de = entry.values.values.flatMap { placeholder.findAll(it).map { m -> m.value } }.toSet()
            assertEquals("placeholders of $key", en, de)
        }
    }

    @Test
    fun `English texts contain no German`() {
        val hits = english.filterValues { it.translatable }.flatMap { (key, entry) ->
            entry.values.values.mapNotNull { v -> GermanText.find(v)?.let { "$key: \"$v\" ($it)" } }
        }
        assertEquals("German in values/strings.xml", emptyList<String>(), hits)
    }

    @Test
    fun `German texts are really German`() {
        // Spot check that the German file was not overwritten with English.
        assertEquals("Heute", german.getValue("nav_today").values[""])
        assertEquals("Sprache", german.getValue("settings_language").values[""])
        assertEquals("Today", english.getValue("nav_today").values[""])
    }
}

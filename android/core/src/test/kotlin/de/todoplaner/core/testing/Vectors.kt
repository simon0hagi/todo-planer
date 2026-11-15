package de.todoplaner.core.testing

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import java.io.File

/**
 * Zugriff auf die gemeinsamen Testfälle in spec/vectors (docs/LOGIK.md, Abschnitt 8) und auf
 * vorgeschlagene Testfälle in spec/proposed (gleiches Format, noch nicht abgeglichen).
 */
object Vectors {
    private val specDir: File by lazy {
        File(
            System.getProperty("specDir")
                ?: error("Systemeigenschaft specDir fehlt (wird in core/build.gradle.kts gesetzt)"),
        )
    }

    private val dir: File get() = File(specDir, "vectors")
    private val proposedDir: File get() = File(specDir, "proposed")

    /** Namen aller Testfall-Dateien ohne Endung, z. B. `recurrence`. */
    fun list(): List<String> = namesIn(dir)

    /** Lädt eine Testfall-Datei als JSON-Objekt. */
    fun load(name: String): JsonObject = loadFrom(dir, name)

    /** Namen aller vorgeschlagenen Testfall-Dateien ohne Endung, z. B. `ap5-deleteCascade`. */
    fun listProposed(): List<String> = namesIn(proposedDir)

    /** Lädt eine vorgeschlagene Testfall-Datei als JSON-Objekt. */
    fun loadProposed(name: String): JsonObject = loadFrom(proposedDir, name)

    private fun namesIn(d: File): List<String> =
        (d.listFiles { f -> f.extension == "json" } ?: emptyArray())
            .map { it.nameWithoutExtension }
            .sorted()

    private fun loadFrom(d: File, name: String): JsonObject =
        Json.parseToJsonElement(File(d, "$name.json").readText(Charsets.UTF_8)).jsonObject
}

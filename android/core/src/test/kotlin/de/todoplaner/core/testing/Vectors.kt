package de.todoplaner.core.testing

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import java.io.File

/** Zugriff auf die gemeinsamen Testfälle in spec/vectors (docs/LOGIK.md, Abschnitte 8 und 9). */
object Vectors {
    private val dir: File by lazy {
        val specDir = System.getProperty("specDir")
            ?: error("Systemeigenschaft specDir fehlt (wird in core/build.gradle.kts gesetzt)")
        File(specDir, "vectors")
    }

    /**
     * Testfall-Dateien, die nicht zur Logik in `core` gehören und anderswo ausgeführt werden
     * (Datei → Funktion). Jede andere Datei muss einen Läufer in [RUNNERS] haben. Gleiche Liste in
     * web/src/core/testing/vectors.ts.
     */
    val RUN_ELSEWHERE: Map<String, String> = mapOf(
        // Abgleich der Clients (AP3/AP6)
        "sync-client" to "applySyncResponse",
        // server/tests/vectors.test.js
        "sync-server" to "handleRequest",
    )

    /** Namen aller Testfall-Dateien ohne Endung, z. B. `recurrence`. */
    fun list(): List<String> =
        (dir.listFiles { f -> f.extension == "json" } ?: emptyArray())
            .map { it.nameWithoutExtension }
            .sorted()

    /** Lädt eine Testfall-Datei als JSON-Objekt. */
    fun load(name: String): JsonObject =
        Json.parseToJsonElement(File(dir, "$name.json").readText(Charsets.UTF_8)).jsonObject
}

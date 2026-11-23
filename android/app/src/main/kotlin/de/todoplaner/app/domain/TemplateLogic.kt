package de.todoplaner.app.domain

import de.todoplaner.app.data.InMemoryRepository
import de.todoplaner.core.logic.templateStats
import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.model.Template
import kotlinx.serialization.json.JsonObject
import java.time.Instant

/*
 * Vorlagen (O15, AP16): Hilfen für die Oberfläche ohne Compose. Gegenstück zu
 * web/src/features/templates/templates.ts.
 */

/** Nicht gelöschte Vorlagen nach Name (ohne Groß/Klein), dann id. */
fun sortedTemplates(data: DataSnapshot): List<Template> =
    data.templates.filter { !it.deleted }.sortedWith(compareBy<Template>({ it.name.lowercase() }, { it.id }))

/** Größe des künftigen Vorlagen-Datensatzes als JSON in UTF-8 (wie beim Speichern gezählt). */
fun estimateTemplateBytes(name: String, content: JsonObject): Int {
    val placeholder = Instant.parse("2026-01-01T00:00:00Z")
    val record = Template(
        id = "00000000-0000-4000-8000-000000000000",
        createdAt = placeholder,
        updatedAt = placeholder,
        name = name.trim(),
        content = content,
    )
    return InMemoryRepository.recordJsonBytes(record)
}

/** Anzahl Abschnitte und Aufgaben einer Vorlage. */
data class TemplateCounts(val sections: Int, val tasks: Int)

/** `null` = diese Version kann die Vorlage nicht lesen. */
fun templateCounts(content: JsonObject): TemplateCounts? = templateStats(content)?.let { (s, t) -> TemplateCounts(s, t) }

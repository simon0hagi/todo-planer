package de.todoplaner.core.logic

import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.model.Label
import de.todoplaner.core.model.Project
import de.todoplaner.core.model.Record
import de.todoplaner.core.model.Section
import de.todoplaner.core.model.Task
import de.todoplaner.core.model.ViewMode
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.put
import java.time.Instant

/*
 * Vorlagen (O15) – docs/LOGIK.md Abschnitt 12. Gegenstück zu web/src/core/template.ts.
 *
 * [templateFromProject] hält die Struktur eines Projekts als `template.content` (Version 1) fest,
 * [instantiateTemplate] legt daraus ein neues Projekt an. `content` ist im Datenmodell ein freies
 * JSON-Objekt (es kann von einem anderen Gerät oder einer neueren Version stammen); es wird deshalb
 * tolerant gelesen: unbekannte Felder werden ignoriert, unpassende Einträge übersprungen, unpassende
 * Einzelwerte durch die Vorgabe ersetzt.
 */

const val TEMPLATE_VERSION: Int = 1

data class TemplateSection(val key: String, val name: String)

data class TemplateTask(
    val key: String,
    val sectionKey: String?,
    val parentKey: String?,
    val title: String,
    val description: String,
    val priority: Int,
    val labelIds: List<String>,
    val durationMin: Int?,
)

data class TemplateContent(
    val color: String,
    val viewMode: ViewMode,
    val sections: List<TemplateSection>,
    val tasks: List<TemplateTask>,
) {
    /** JSON-Fassung für `template.content`; alle Felder einer Aufgabe stehen immer da. */
    fun toJson(): JsonObject = buildJsonObject {
        put("version", TEMPLATE_VERSION)
        put("project", buildJsonObject { put("color", color); put("viewMode", viewMode.json) })
        put("sections", buildJsonArray { sections.forEach { s -> add(buildJsonObject { put("key", s.key); put("name", s.name) }) } })
        put(
            "tasks",
            buildJsonArray {
                tasks.forEach { t ->
                    add(
                        buildJsonObject {
                            put("key", t.key)
                            put("sectionKey", t.sectionKey)
                            put("parentKey", t.parentKey)
                            put("title", t.title)
                            put("description", t.description)
                            put("priority", t.priority)
                            put("labelIds", JsonArray(t.labelIds.map(::JsonPrimitive)))
                            put("durationMin", t.durationMin)
                        },
                    )
                }
            },
        )
    }
}

/** Liefert `null` für ein unbekanntes oder gelöschtes Projekt. */
fun templateFromProject(data: DataSnapshot, projectId: String): TemplateContent? {
    val project = data.projects.lastOrNull { it.id == projectId }
    if (project == null || project.deleted) return null

    val view = projectView(data, projectId)
    val tasksById = TaskIndex(data.tasks).byId
    val sectionsById = data.sections.associateBy { it.id }

    val sections = mutableListOf<TemplateSection>()
    val sectionKeys = mutableMapOf<String, String>()
    for (group in view.sections) {
        val section = group.sectionId?.let(sectionsById::get) ?: continue
        val key = "s${sections.size + 1}"
        sectionKeys[section.id] = key
        sections += TemplateSection(key, section.name)
    }

    val tasks = mutableListOf<TemplateTask>()
    fun entry(t: Task, sectionKey: String?, parentKey: String?): String {
        val key = "t${tasks.size + 1}"
        tasks += TemplateTask(key, sectionKey, parentKey, t.title, t.description, t.priority, t.labelIds, t.durationMin)
        return key
    }
    for (group in view.sections) {
        val sectionKey = group.sectionId?.let(sectionKeys::get)
        for (item in group.tasks) {
            val task = tasksById[item.taskId] ?: continue
            val parentKey = entry(task, sectionKey, null)
            for (subId in item.subtaskIds) tasksById[subId]?.let { entry(it, null, parentKey) }
        }
    }
    return TemplateContent(project.color, project.viewMode, sections, tasks)
}

// ---------------------------------------------------------------------------
// Tolerantes Lesen von `content`
// ---------------------------------------------------------------------------

private fun JsonElement?.textOrNull(): String? = (this as? JsonPrimitive)?.takeIf { it.isString }?.content

private fun String.codePointLength(): Int = codePointCount(0, length)

private fun JsonElement?.textIn(min: Int, max: Int): String? = textOrNull()?.takeIf { it.codePointLength() in min..max }

private fun JsonElement?.intIn(min: Int, max: Int): Int? {
    val p = this as? JsonPrimitive ?: return null
    if (p.isString || p is JsonNull) return null
    val d = p.doubleOrNull ?: return null
    if (d != Math.floor(d) || d < min || d > max) return null
    return d.toInt()
}

private fun JsonElement?.keyOrNull(): String? = textOrNull()?.takeIf { it.isNotEmpty() }

private fun JsonElement?.list(): List<JsonElement> = (this as? JsonArray) ?: emptyList()

/** Ist [content] eine Vorlage, die diese Version lesen kann? */
fun isReadableTemplate(content: JsonObject): Boolean = content["version"].intIn(TEMPLATE_VERSION, TEMPLATE_VERSION) != null

/** Anzahl lesbarer Abschnitte und Aufgaben (für die Vorlagen-Liste); `null` bei anderer Version. */
fun templateStats(content: JsonObject): Pair<Int, Int>? =
    if (!isReadableTemplate(content)) null else readSections(content).size to readTasks(content).size

/** Abschnitte mit gültigem Namen; doppelte Schlüssel: der erste gewinnt. */
private fun readSections(content: JsonObject): List<TemplateSection> {
    val seen = mutableSetOf<String>()
    return content["sections"].list().mapNotNull { raw ->
        val obj = raw as? JsonObject ?: return@mapNotNull null
        val key = obj["key"].keyOrNull() ?: return@mapNotNull null
        val name = obj["name"].textIn(1, 120) ?: return@mapNotNull null
        if (!seen.add(key)) null else TemplateSection(key, name)
    }
}

/** Aufgaben mit gültigem Titel; unpassende Einzelwerte → Vorgabe. Doppelte Schlüssel: der erste gewinnt. */
private fun readTasks(content: JsonObject): List<TemplateTask> {
    val seen = mutableSetOf<String>()
    return content["tasks"].list().mapNotNull { raw ->
        val obj = raw as? JsonObject ?: return@mapNotNull null
        val key = obj["key"].keyOrNull() ?: return@mapNotNull null
        val title = obj["title"].textIn(1, 500) ?: return@mapNotNull null
        if (!seen.add(key)) return@mapNotNull null
        TemplateTask(
            key = key,
            sectionKey = obj["sectionKey"].keyOrNull(),
            parentKey = obj["parentKey"].keyOrNull(),
            title = title,
            description = obj["description"].textIn(0, 10_000) ?: "",
            priority = obj["priority"].intIn(1, 4) ?: 4,
            labelIds = obj["labelIds"].list().mapNotNull { it.textOrNull() }.distinct(),
            durationMin = obj["durationMin"].intIn(5, 1440),
        )
    }
}

/**
 * Neue Datensätze aus einer Vorlage in der Reihenfolge Projekt, Abschnitte, Aufgaben.
 *
 * - `version` ≠ 1 → leere Liste.
 * - ids aus [newId] nacheinander: Projekt, Abschnitte, Aufgaben in Listenreihenfolge (übersprungene
 *   Einträge verbrauchen keine id).
 * - `parentKey` gilt nur, wenn er auf eine **frühere** Aufgabe ohne Elternaufgabe zeigt; sonst wird
 *   die Aufgabe eine ohne Elternaufgabe (`sectionKey` gilt dann).
 * - `labelIds`: nur vorhandene, nicht gelöschte Labels, Reihenfolge bleibt, höchstens 20.
 */
fun instantiateTemplate(
    content: JsonObject,
    name: String,
    projectSortOrder: Double,
    labels: List<Label>,
    now: Instant,
    newId: () -> String,
): List<Record> {
    if (!isReadableTemplate(content)) return emptyList()
    val rawProject = content["project"] as? JsonObject ?: JsonObject(emptyMap())

    val project = Project(
        id = newId(),
        createdAt = now,
        updatedAt = now,
        name = name,
        color = rawProject["color"].textIn(1, 20) ?: "gray",
        sortOrder = projectSortOrder,
        archived = false,
        viewMode = if (rawProject["viewMode"].textOrNull() == ViewMode.BOARD.json) ViewMode.BOARD else ViewMode.LIST,
    )

    val sectionIds = mutableMapOf<String, String>()
    val sections = readSections(content).mapIndexed { i, s ->
        Section(
            id = newId(),
            createdAt = now,
            updatedAt = now,
            projectId = project.id,
            name = s.name,
            sortOrder = (i + 1) * SORT_ORDER_STEP,
        ).also { sectionIds[s.key] = it.id }
    }

    val liveLabels = labels.filter { !it.deleted }.map { it.id }.toSet()
    // Schlüssel früherer Aufgaben ohne Elternaufgabe → neue Aufgabe.
    val topLevel = mutableMapOf<String, Task>()
    // Nächste sortOrder je Geschwistergruppe; die Präfixe trennen Elternaufgaben und Abschnitte.
    val counters = mutableMapOf<String, Int>()
    fun nextSortOrder(group: String): Double {
        val n = (counters[group] ?: 0) + 1
        counters[group] = n
        return n * SORT_ORDER_STEP
    }

    val tasks = readTasks(content).map { t ->
        val parent = t.parentKey?.let(topLevel::get)
        val sectionId = if (parent != null) parent.sectionId else t.sectionKey?.let(sectionIds::get)
        val group = if (parent != null) "p:${parent.id}" else "s:${sectionId.orEmpty()}"
        Task(
            id = newId(),
            createdAt = now,
            updatedAt = now,
            title = t.title,
            description = t.description,
            priority = t.priority,
            projectId = project.id,
            sectionId = sectionId,
            parentId = parent?.id,
            labelIds = t.labelIds.filter { it in liveLabels }.take(20),
            durationMin = t.durationMin,
            sortOrder = nextSortOrder(group),
        ).also { if (parent == null) topLevel[t.key] = it }
    }
    return listOf(project) + sections + tasks
}

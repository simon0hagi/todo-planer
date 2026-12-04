package de.todoplaner.core.testing

import de.todoplaner.core.logic.ParseResult
import de.todoplaner.core.logic.parseRecord
import de.todoplaner.core.model.Completion
import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.model.Filter
import de.todoplaner.core.model.Label
import de.todoplaner.core.model.Project
import de.todoplaner.core.model.Record
import de.todoplaner.core.model.Reminder
import de.todoplaner.core.model.Section
import de.todoplaner.core.model.Settings
import de.todoplaner.core.model.Task
import de.todoplaner.core.model.Template
import de.todoplaner.core.model.TimeBlock
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.math.BigDecimal

/*
 * Verkürzte Datensätze aus Testfällen auffüllen (docs/LOGIC.md, Abschnitt 8) und JSON
 * vergleichen.
 *
 * Vorgaben über die Tabelle in LOGIC.md hinaus (dort nicht geregelt; spielen nur eine Rolle,
 * solange Eingabe und Erwartung mit denselben Werten aufgefüllt werden):
 * - `createdAt`/`updatedAt`: FILL_INSTANT
 * - `name` (project, section, label, filter, template): gleich der `id`
 * - `color`: `gray`; `archived`: false; `viewMode`: `list`; `criteria`/`content`: `{}`
 * - `id` bei `settings`: `settings`
 */

/** Vorgabe für `createdAt`/`updatedAt` in verkürzten Datensätzen. */
const val FILL_INSTANT = "2026-01-01T00:00:00.000Z"

/** Sammlung im Testfall-Eingang → `type` ihrer Datensätze. */
val COLLECTION_TYPES: Map<String, String> = linkedMapOf(
    "projects" to Project.TYPE,
    "sections" to Section.TYPE,
    "tasks" to Task.TYPE,
    "labels" to Label.TYPE,
    "reminders" to Reminder.TYPE,
    "timeBlocks" to TimeBlock.TYPE,
    "completions" to Completion.TYPE,
    "filters" to Filter.TYPE,
    "templates" to Template.TYPE,
)

/** Füllt einen verkürzten Datensatz der Art [type] mit den Vorgaben auf. */
fun fillRecord(type: String, short: JsonObject): JsonObject {
    val m = LinkedHashMap<String, JsonElement>()
    m["type"] = JsonPrimitive(type)
    if (type == Settings.TYPE) m["id"] = JsonPrimitive(Settings.ID)
    m["createdAt"] = JsonPrimitive(FILL_INSTANT)
    m["updatedAt"] = JsonPrimitive(FILL_INSTANT)
    m["deleted"] = JsonPrimitive(false)
    val id = short["id"]?.jsonPrimitive?.content ?: Settings.ID
    val idJson = JsonPrimitive(id)
    when (type) {
        Project.TYPE -> {
            m["name"] = idJson; m["color"] = JsonPrimitive("gray"); m["sortOrder"] = JsonPrimitive(0)
            m["archived"] = JsonPrimitive(false); m["viewMode"] = JsonPrimitive("list")
        }

        Section.TYPE -> {
            m["name"] = idJson; m["sortOrder"] = JsonPrimitive(0)
        }

        Task.TYPE -> {
            m["title"] = idJson; m["description"] = JsonPrimitive(""); m["priority"] = JsonPrimitive(4)
            for (f in listOf("projectId", "sectionId", "parentId", "deadlineDate", "deadlineTime", "startDate", "durationMin", "recurrence", "completedAt")) {
                m[f] = JsonNull
            }
            m["labelIds"] = JsonArray(emptyList()); m["sortOrder"] = JsonPrimitive(0)
        }

        Label.TYPE -> {
            m["name"] = idJson; m["color"] = JsonPrimitive("gray")
        }

        Reminder.TYPE -> {
            m["at"] = JsonNull; m["offsetMin"] = JsonNull
        }

        TimeBlock.TYPE -> m["doneAt"] = JsonNull

        Completion.TYPE -> m["deadlineDate"] = JsonNull

        Filter.TYPE -> {
            m["name"] = idJson; m["color"] = JsonPrimitive("gray"); m["sortOrder"] = JsonPrimitive(0)
            m["criteria"] = JsonObject(emptyMap())
        }

        Template.TYPE -> {
            m["name"] = idJson; m["content"] = JsonObject(emptyMap())
        }
    }
    m.putAll(short)
    return JsonObject(m)
}

/** Verkürzter Datensatz → Datensatz; Testfall-Fehler, wenn er nach dem Auffüllen ungültig ist. */
fun recordOf(type: String, short: JsonObject): Record =
    when (val result = parseRecord(fillRecord(type, short))) {
        is ParseResult.Valid -> result.record
        else -> error("Datensatz im Testfall ungültig ($result): $short")
    }

/** Verkürzter Datensatz mit eigenem Feld `type` (z. B. in erwarteten Ergebnislisten). */
fun typedRecordOf(short: JsonObject): Record = recordOf(short.getValue("type").jsonPrimitive.content, short)

inline fun <reified T : Record> recordsOf(input: JsonObject, collection: String): List<T> {
    val type = COLLECTION_TYPES.getValue(collection)
    return input[collection]?.jsonArray.orEmpty().map { recordOf(type, it.jsonObject) as T }
}

/** Baut den Datenbestand aus den Sammlungen eines Testfall-Eingangs (fehlend = leer). */
fun snapshotOf(input: JsonObject): DataSnapshot {
    val settingsJson = input["settings"]
    return DataSnapshot(
        projects = recordsOf(input, "projects"),
        sections = recordsOf(input, "sections"),
        tasks = recordsOf(input, "tasks"),
        labels = recordsOf(input, "labels"),
        reminders = recordsOf(input, "reminders"),
        timeBlocks = recordsOf(input, "timeBlocks"),
        completions = recordsOf(input, "completions"),
        filters = recordsOf(input, "filters"),
        templates = recordsOf(input, "templates"),
        settings = if (settingsJson == null || settingsJson is JsonNull) {
            null
        } else {
            recordOf(Settings.TYPE, settingsJson.jsonObject) as Settings
        },
    )
}

/**
 * Inhaltlicher JSON-Vergleich: Zahlen nach Wert (`1024` = `1024.0`), Objekte ohne Rücksicht auf
 * die Reihenfolge der Schlüssel, Listen in Reihenfolge.
 */
fun jsonEquals(a: JsonElement, b: JsonElement): Boolean = when {
    a is JsonNull || b is JsonNull -> a is JsonNull && b is JsonNull
    a is JsonObject && b is JsonObject -> a.keys == b.keys && a.keys.all { jsonEquals(a.getValue(it), b.getValue(it)) }
    a is JsonArray && b is JsonArray -> a.size == b.size && a.indices.all { jsonEquals(a[it], b[it]) }
    a is JsonPrimitive && b is JsonPrimitive -> {
        if (a.isString || b.isString) {
            a.isString == b.isString && a.content == b.content
        } else {
            val x = a.content.toBigDecimalOrNull()
            val y = b.content.toBigDecimalOrNull()
            if (x != null && y != null) x.compareTo(y) == 0 else a.content == b.content
        }
    }
    else -> false
}

private fun String.toBigDecimalOrNull(): BigDecimal? = try {
    BigDecimal(this)
} catch (e: NumberFormatException) {
    null
}

package de.todoplaner.core.logic

import de.todoplaner.core.model.Completion
import de.todoplaner.core.model.DeadlineCriterion
import de.todoplaner.core.model.Filter
import de.todoplaner.core.model.FilterCriteria
import de.todoplaner.core.model.Freq
import de.todoplaner.core.model.Label
import de.todoplaner.core.model.LabelMode
import de.todoplaner.core.model.Project
import de.todoplaner.core.model.Record
import de.todoplaner.core.model.Recurrence
import de.todoplaner.core.model.RecurrenceBasis
import de.todoplaner.core.model.Reminder
import de.todoplaner.core.model.ReminderKind
import de.todoplaner.core.model.ScheduledCriterion
import de.todoplaner.core.model.Section
import de.todoplaner.core.model.Settings
import de.todoplaner.core.model.Task
import de.todoplaner.core.model.Template
import de.todoplaner.core.model.TimeBlock
import de.todoplaner.core.model.ViewMode
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import kotlin.math.abs
import kotlin.math.floor

/*
 * Codec zwischen rohem JSON (docs/DATA-MODEL.md, spec/schema/records.schema.json) und den Typen
 * aus model/Records.kt.
 *
 * - parseRecord prüft nach dem Schema, wirft nie.
 * - encodeRecord schreibt alle bekannten Felder (Gegenrichtung).
 * - mergeRecord legt die bekannten Felder über eine gespeicherte Rohfassung, unbekannte Felder
 *   bleiben erhalten.
 *
 * Bewusst NICHT geprüft:
 * - das Format von ids: weder `id` (laut LOGIC.md Abschnitt 7) noch Verweise (`projectId`,
 *   `sectionId`, `parentId`, `labelIds`, `taskId`), die laut Schema UUIDs sein müssten
 *   (LOGIC.md Abschnitt 8: „Die Logik darf ids nicht prüfen“). Es muss nur Text sein.
 *   Ausnahme: `settings` muss die id `settings` haben (sonst wäre die id nicht darstellbar).
 * - Regeln aus DATA-MODEL.md, die nicht im Schema stehen (z. B. `deadlineTime` nur mit
 *   `deadlineDate`, `endAt` nach `startAt`).
 *
 * Textlängen zählen Unicode-Codepunkte (wie JSON Schema `minLength`/`maxLength`).
 * JSON-Schema-„integer“ akzeptiert auch Zahlen wie `2.0` (ganzzahliger Wert).
 */

/** Ergebnis von [parseRecord]. */
sealed interface ParseResult {
    /** Gültiger Datensatz einer bekannten Art. */
    data class Valid(val record: Record) : ParseResult

    /** `type` ist Text, aber keine bekannte Art: speichern und weiterreichen, nicht anzeigen. */
    data class Unknown(val type: String) : ParseResult

    /** Schema verletzt (auch: `type` fehlt oder ist kein Text): speichern, nicht anzeigen. */
    data class Invalid(val reason: String) : ParseResult
}

/** Alle bekannten Werte von `type`. */
val RECORD_TYPES: List<String> = listOf(
    Project.TYPE, Section.TYPE, Task.TYPE, Label.TYPE, Reminder.TYPE,
    TimeBlock.TYPE, Completion.TYPE, Filter.TYPE, Template.TYPE, Settings.TYPE,
)

/** Rohes JSON-Objekt → Datensatz, „unbekannt“ oder „ungültig“. Wirft nie. */
fun parseRecord(raw: JsonObject): ParseResult {
    val typeElement = raw["type"]
    val type = (typeElement as? JsonPrimitive)?.takeIf { it !is JsonNull && it.isString }?.content
        ?: return ParseResult.Invalid("type fehlt oder ist kein Text")
    if (type !in RECORD_TYPES) return ParseResult.Unknown(type)
    return try {
        ParseResult.Valid(decode(type, Reader(raw, "")))
    } catch (e: InvalidRecordException) {
        ParseResult.Invalid(e.message ?: "ungültig")
    } catch (e: RuntimeException) {
        // Sicherheitsnetz: nie werfen, auch nicht bei unerwarteten Fehlern.
        ParseResult.Invalid("ungültig: ${e.javaClass.simpleName}")
    }
}

/** Datensatz → rohes JSON-Objekt mit allen bekannten Feldern. */
fun encodeRecord(record: Record): JsonObject = buildJsonObject {
    put("type", record.type)
    put("id", record.id)
    put("createdAt", formatInstant(record.createdAt))
    put("updatedAt", formatInstant(record.updatedAt))
    put("deleted", record.deleted)
    record.deletedWith?.let { put("deletedWith", it) }
    when (record) {
        is Project -> {
            put("name", record.name)
            put("color", record.color)
            put("sortOrder", numberJson(record.sortOrder))
            put("archived", record.archived)
            put("viewMode", record.viewMode.json)
        }

        is Section -> {
            put("projectId", record.projectId)
            put("name", record.name)
            put("sortOrder", numberJson(record.sortOrder))
        }

        is Task -> {
            put("title", record.title)
            put("description", record.description)
            put("priority", record.priority)
            put("projectId", record.projectId)
            put("sectionId", record.sectionId)
            put("parentId", record.parentId)
            put("labelIds", buildJsonArray { record.labelIds.forEach { add(JsonPrimitive(it)) } })
            put("deadlineDate", record.deadlineDate?.toString())
            put("deadlineTime", record.deadlineTime?.let(::formatTime))
            put("startDate", record.startDate?.toString())
            put("durationMin", record.durationMin)
            put("recurrence", record.recurrence?.let(::encodeRecurrence) ?: JsonNull)
            put("completedAt", record.completedAt?.let(::formatInstant))
            put("sortOrder", numberJson(record.sortOrder))
        }

        is Label -> {
            put("name", record.name)
            put("color", record.color)
        }

        is Reminder -> {
            put("taskId", record.taskId)
            put("kind", record.kind.json)
            put("at", record.at?.let(::formatInstant))
            put("offsetMin", record.offsetMin)
        }

        is TimeBlock -> {
            put("taskId", record.taskId)
            put("startAt", formatInstant(record.startAt))
            put("endAt", formatInstant(record.endAt))
            // W25 (LOGIC.md 21): always written, like `startDate`; missing on read means null.
            put("doneAt", record.doneAt?.let(::formatInstant))
        }

        is Completion -> {
            put("taskId", record.taskId)
            put("completedAt", formatInstant(record.completedAt))
            put("deadlineDate", record.deadlineDate?.toString())
        }

        is Filter -> {
            put("name", record.name)
            put("color", record.color)
            put("sortOrder", numberJson(record.sortOrder))
            put("criteria", encodeCriteria(record.criteria))
        }

        is Template -> {
            put("name", record.name)
            put("content", record.content)
        }

        is Settings -> {
            // Nur gesetzte Felder; fehlend = Vorgabe.
            record.dailyCapacityMin?.let { put("dailyCapacityMin", it) }
            record.defaultBlockMin?.let { put("defaultBlockMin", it) }
            record.weekStart?.let { put("weekStart", it) }
            record.defaultReminderTime?.let { put("defaultReminderTime", formatTime(it)) }
            record.plannerStartHour?.let { put("plannerStartHour", it) }
            record.purgeMonths?.let { put("purgeMonths", it) }
            record.defaultReminderAllDayMin?.let { put("defaultReminderAllDayMin", it) }
            record.defaultReminderTimedMin?.let { put("defaultReminderTimedMin", it) }
        }
    }
}

/**
 * Legt [record] über die gespeicherte Rohfassung [raw] (oder keine): bekannte Felder werden
 * überschrieben, unbekannte bleiben unverändert. Das gilt auch innerhalb von `recurrence` und
 * `criteria`, wenn beide Fassungen dort ein Objekt haben. Bekannte, optionale Felder, die der
 * Datensatz nicht (mehr) hat (Einstellungen, Filterkriterien mit Wert `null`), werden entfernt.
 */
fun mergeRecord(raw: JsonObject?, record: Record): JsonObject {
    val encoded = encodeRecord(record)
    val result = LinkedHashMap<String, JsonElement>(raw ?: emptyMap())
    for (field in BASE_OPTIONAL_FIELDS + OPTIONAL_FIELDS[record.type].orEmpty()) {
        if (field !in encoded) result.remove(field)
    }
    for ((key, value) in encoded) {
        val old = result[key]
        result[key] = when {
            key == "recurrence" && old is JsonObject && value is JsonObject -> mergeNested(old, value, emptySet())
            key == "criteria" && old is JsonObject && value is JsonObject -> mergeNested(old, value, CRITERIA_FIELDS)
            else -> value
        }
    }
    return JsonObject(result)
}

/**
 * Grabstein zu einer gespeicherten Rohfassung (DATENMODELL „Löschen mit Folgen“, AP20):
 * `{ type, id, createdAt, updatedAt, deleted: true }`, ohne Inhalt und ohne unbekannte Felder –
 * bewusst **nicht** über [mergeRecord]. `createdAt` kommt aus [stored] (fehlt es dort oder ist es
 * kein gültiger Zeitpunkt: [updatedAt]).
 *
 * `null`, wenn [stored] kein gelöschter Datensatz der Art [type] mit der id [id] ist: Nicht
 * gelöschte Datensätze werden nie zu Grabsteinen.
 */
fun tombstoneOf(stored: JsonObject?, type: String, id: String, updatedAt: Instant): JsonObject? {
    if (stored == null) return null
    fun text(name: String) = (stored[name] as? JsonPrimitive)?.takeIf { it !is JsonNull && it.isString }?.content
    val deleted = (stored["deleted"] as? JsonPrimitive)?.takeIf { it !is JsonNull && !it.isString }?.content == "true"
    if (text("type") != type || text("id") != id || !deleted) return null
    val createdAt = stored["createdAt"]
        ?.let { runCatching { asInstant(it, "createdAt") }.getOrNull() }
        ?: updatedAt
    return buildJsonObject {
        put("type", type)
        put("id", id)
        put("createdAt", formatInstant(createdAt))
        put("updatedAt", formatInstant(updatedAt))
        put("deleted", true)
    }
}

private fun mergeNested(old: JsonObject, new: JsonObject, optionalFields: Set<String>): JsonObject {
    val result = LinkedHashMap<String, JsonElement>(old)
    for (field in optionalFields) if (field !in new) result.remove(field)
    result.putAll(new)
    return JsonObject(result)
}

private val CRITERIA_FIELDS = setOf("priorities", "projectIds", "labelIds", "labelMode", "deadline", "scheduled")

/** Grundfelder jeder Art, die [encodeRecord] weglässt, wenn sie `null` sind (Wiederherstellen entfernt `deletedWith`). */
private val BASE_OPTIONAL_FIELDS = setOf("deletedWith")

/** Bekannte Felder, die [encodeRecord] weglässt, wenn sie `null` sind. */
private val OPTIONAL_FIELDS: Map<String, Set<String>> = mapOf(
    Settings.TYPE to setOf(
        "dailyCapacityMin", "defaultBlockMin", "weekStart", "defaultReminderTime", "plannerStartHour", "purgeMonths",
        "defaultReminderAllDayMin", "defaultReminderTimedMin",
    ),
)

// ---------------------------------------------------------------------------------------------
// Formate

private val INSTANT_FORMAT: DateTimeFormatter =
    DateTimeFormatter.ofPattern("uuuu-MM-dd'T'HH:mm:ss.SSS'Z'").withZone(ZoneOffset.UTC)
private val INSTANT_PATTERN = Regex("""^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$""")
private val DATE_PATTERN = Regex("""^\d{4}-\d{2}-\d{2}$""")
private val TIME_PATTERN = Regex("""^([01]\d|2[0-3]):[0-5]\d$""")
private val NUMBER_PATTERN = Regex("""^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$""")

/** Zeitpunkt immer mit Millisekunden, z. B. `2026-11-15T14:30:00.000Z` (kleinere Anteile entfallen). */
fun formatInstant(instant: Instant): String = INSTANT_FORMAT.format(instant)

/** Uhrzeit als `HH:mm`. */
fun formatTime(time: LocalTime): String = "%02d:%02d".format(time.hour, time.minute)

/**
 * Zahl so ausgeben, wie JavaScript sie schreibt: ganzzahlige Werte ohne `.0` (`1024`), sonst
 * mit Nachkommastellen. Beim Lesen sind beide Formen gleichwertig.
 */
internal fun numberJson(value: Double): JsonPrimitive =
    if (value == floor(value) && abs(value) < 9.007199254740992E15) JsonPrimitive(value.toLong()) else JsonPrimitive(value)

private fun encodeRecurrence(r: Recurrence): JsonObject = buildJsonObject {
    put("freq", r.freq.json)
    put("interval", r.interval)
    put("weekdays", buildJsonArray { r.weekdays.forEach { add(JsonPrimitive(it)) } })
    put("monthDay", r.monthDay)
    put("basis", r.basis.json)
}

private fun encodeCriteria(c: FilterCriteria): JsonObject = buildJsonObject {
    c.priorities?.let { list -> put("priorities", buildJsonArray { list.forEach { add(JsonPrimitive(it)) } }) }
    c.projectIds?.let { list -> put("projectIds", buildJsonArray { list.forEach { add(JsonPrimitive(it)) } }) }
    c.labelIds?.let { list -> put("labelIds", buildJsonArray { list.forEach { add(JsonPrimitive(it)) } }) }
    c.labelMode?.let { put("labelMode", it.json) }
    c.deadline?.let { put("deadline", it.json) }
    c.scheduled?.let { put("scheduled", it.json) }
}

// ---------------------------------------------------------------------------------------------
// Lesen

private class InvalidRecordException(message: String) : RuntimeException(message)

private fun fail(message: String): Nothing = throw InvalidRecordException(message)

/** Liest Felder aus [obj]; [path] steht vor Feldnamen in Fehlermeldungen. */
private class Reader(val obj: JsonObject, val path: String) {
    fun has(name: String): Boolean = name in obj

    fun element(name: String): JsonElement = obj[name] ?: fail("$path$name fehlt")

    fun isNull(name: String): Boolean = element(name) is JsonNull

    private fun where(name: String) = "$path$name"

    fun string(name: String, minLength: Int = 0, maxLength: Int = Int.MAX_VALUE): String =
        asString(element(name), where(name)).also { checkLength(it, minLength, maxLength, where(name)) }

    fun stringOrNull(name: String): String? = if (isNull(name)) null else string(name)

    fun bool(name: String): Boolean = asBoolean(element(name), where(name))

    fun number(name: String): Double = asNumber(element(name), where(name))

    fun int(name: String, min: Int, max: Int): Int = asInt(element(name), min, max, where(name))

    fun intOrNull(name: String, min: Int, max: Int): Int? = if (isNull(name)) null else int(name, min, max)

    fun instant(name: String): Instant = asInstant(element(name), where(name))

    fun instantOrNull(name: String): Instant? = if (isNull(name)) null else instant(name)

    fun date(name: String): LocalDate = asDate(element(name), where(name))

    fun dateOrNull(name: String): LocalDate? = if (isNull(name)) null else date(name)

    fun time(name: String): LocalTime = asTime(element(name), where(name))

    fun timeOrNull(name: String): LocalTime? = if (isNull(name)) null else time(name)

    fun array(name: String, maxItems: Int = Int.MAX_VALUE): JsonArray {
        val e = element(name) as? JsonArray ?: fail("${where(name)} ist keine Liste")
        if (e.size > maxItems) fail("${where(name)} hat mehr als $maxItems Einträge")
        return e
    }

    fun stringList(name: String, maxItems: Int = Int.MAX_VALUE): List<String> =
        array(name, maxItems).mapIndexed { i, e -> asString(e, "${where(name)}[$i]") }

    fun intList(name: String, min: Int, max: Int, unique: Boolean, maxItems: Int = Int.MAX_VALUE): List<Int> {
        val list = array(name, maxItems).mapIndexed { i, e -> asInt(e, min, max, "${where(name)}[$i]") }
        if (unique && list.toSet().size != list.size) fail("${where(name)} enthält doppelte Werte")
        return list
    }

    fun obj(name: String): JsonObject = element(name) as? JsonObject ?: fail("${where(name)} ist kein Objekt")

    fun <E : Enum<E>> enum(name: String, values: Array<E>, json: (E) -> String): E {
        val s = asString(element(name), where(name))
        return values.firstOrNull { json(it) == s } ?: fail("${where(name)}: unbekannter Wert")
    }

    /** Optionales Feld: fehlt → null; vorhanden → muss gültig sein (auch `null` ist dann ungültig). */
    fun <T> optional(name: String, read: Reader.(String) -> T): T? = if (has(name)) read(name) else null
}

private fun asString(e: JsonElement, where: String): String {
    if (e is JsonPrimitive && e !is JsonNull && e.isString) return e.content
    fail("$where ist kein Text")
}

private fun checkLength(s: String, min: Int, max: Int, where: String) {
    val n = s.codePointCount(0, s.length)
    if (n < min || n > max) fail("$where: Länge $n außerhalb $min–$max")
}

private fun asBoolean(e: JsonElement, where: String): Boolean {
    if (e is JsonPrimitive && e !is JsonNull && !e.isString) {
        when (e.content) {
            "true" -> return true
            "false" -> return false
        }
    }
    fail("$where ist kein Wahrheitswert")
}

private fun asNumber(e: JsonElement, where: String): Double {
    if (e is JsonPrimitive && e !is JsonNull && !e.isString && NUMBER_PATTERN.matches(e.content)) {
        val d = e.content.toDoubleOrNull()
        if (d != null && d.isFinite()) return d
    }
    fail("$where ist keine Zahl")
}

private fun asInt(e: JsonElement, min: Int, max: Int, where: String): Int {
    val d = asNumber(e, where)
    if (d != floor(d)) fail("$where ist keine Ganzzahl")
    if (d < min || d > max) fail("$where außerhalb $min–$max")
    return d.toInt()
}

private fun asInstant(e: JsonElement, where: String): Instant {
    val s = asString(e, where)
    if (!INSTANT_PATTERN.matches(s)) fail("$where ist kein Zeitpunkt")
    // Instant.parse nähme die Schaltsekunde 23:59:60 an; wie in TypeScript gilt nur 00–59.
    if (s.substring(17, 19).toInt() > 59) fail("$where ist kein gültiger Zeitpunkt")
    return try {
        Instant.parse(s)
    } catch (e: java.time.DateTimeException) {
        fail("$where ist kein gültiger Zeitpunkt")
    }
}

private fun asDate(e: JsonElement, where: String): LocalDate {
    val s = asString(e, where)
    if (!DATE_PATTERN.matches(s)) fail("$where ist kein Datum")
    return try {
        LocalDate.parse(s)
    } catch (e: java.time.DateTimeException) {
        fail("$where ist kein gültiges Datum")
    }
}

private fun asTime(e: JsonElement, where: String): LocalTime {
    val s = asString(e, where)
    if (!TIME_PATTERN.matches(s)) fail("$where ist keine Uhrzeit")
    return LocalTime.of(s.substring(0, 2).toInt(), s.substring(3, 5).toInt())
}

private const val COLOR_MAX = 20

private fun decode(type: String, r: Reader): Record {
    val id = r.string("id")
    val createdAt = r.instant("createdAt")
    val updatedAt = r.instant("updatedAt")
    val deleted = r.bool("deleted")
    // Optional (AP20): fehlt → null; vorhanden muss es Text sein (`null` ist ungültig).
    val deletedWith = r.optional("deletedWith") { string(it) }
    return when (type) {
        Project.TYPE -> Project(
            id = id, createdAt = createdAt, updatedAt = updatedAt, deleted = deleted, deletedWith = deletedWith,
            name = r.string("name", 1, 120),
            color = r.string("color", 1, COLOR_MAX),
            sortOrder = r.number("sortOrder"),
            archived = r.bool("archived"),
            viewMode = r.enum("viewMode", ViewMode.entries.toTypedArray()) { it.json },
        )

        Section.TYPE -> Section(
            id = id, createdAt = createdAt, updatedAt = updatedAt, deleted = deleted, deletedWith = deletedWith,
            projectId = r.string("projectId"),
            name = r.string("name", 1, 120),
            sortOrder = r.number("sortOrder"),
        )

        Task.TYPE -> Task(
            id = id, createdAt = createdAt, updatedAt = updatedAt, deleted = deleted, deletedWith = deletedWith,
            title = r.string("title", 1, 500),
            description = r.string("description", 0, 10_000),
            priority = r.int("priority", 1, 4),
            projectId = r.stringOrNull("projectId"),
            sectionId = r.stringOrNull("sectionId"),
            parentId = r.stringOrNull("parentId"),
            labelIds = r.stringList("labelIds", maxItems = 20),
            deadlineDate = r.dateOrNull("deadlineDate"),
            deadlineTime = r.timeOrNull("deadlineTime"),
            // Optional seit W5 (LOGIC.md 16): fehlt = `null`; `null` ist hier ausdrücklich erlaubt.
            startDate = if (r.has("startDate")) r.dateOrNull("startDate") else null,
            durationMin = r.intOrNull("durationMin", 5, 1440),
            recurrence = if (r.isNull("recurrence")) null else decodeRecurrence(r.element("recurrence"), "recurrence."),
            completedAt = r.instantOrNull("completedAt"),
            sortOrder = r.number("sortOrder"),
        )

        Label.TYPE -> Label(
            id = id, createdAt = createdAt, updatedAt = updatedAt, deleted = deleted, deletedWith = deletedWith,
            name = r.string("name", 1, 60),
            color = r.string("color", 1, COLOR_MAX),
        )

        Reminder.TYPE -> Reminder(
            id = id, createdAt = createdAt, updatedAt = updatedAt, deleted = deleted, deletedWith = deletedWith,
            taskId = r.string("taskId"),
            kind = r.enum("kind", ReminderKind.entries.toTypedArray()) { it.json },
            at = r.instantOrNull("at"),
            offsetMin = r.intOrNull("offsetMin", 0, 40_320),
        )

        TimeBlock.TYPE -> TimeBlock(
            id = id, createdAt = createdAt, updatedAt = updatedAt, deleted = deleted, deletedWith = deletedWith,
            taskId = r.string("taskId"),
            startAt = r.instant("startAt"),
            endAt = r.instant("endAt"),
            // Optional since W25 (LOGIC.md 21): missing = `null`; `null` is explicitly allowed here.
            doneAt = if (r.has("doneAt")) r.instantOrNull("doneAt") else null,
        )

        Completion.TYPE -> Completion(
            id = id, createdAt = createdAt, updatedAt = updatedAt, deleted = deleted, deletedWith = deletedWith,
            taskId = r.string("taskId"),
            completedAt = r.instant("completedAt"),
            deadlineDate = r.dateOrNull("deadlineDate"),
        )

        Filter.TYPE -> Filter(
            id = id, createdAt = createdAt, updatedAt = updatedAt, deleted = deleted, deletedWith = deletedWith,
            name = r.string("name", 1, 60),
            color = r.string("color", 1, COLOR_MAX),
            sortOrder = r.number("sortOrder"),
            criteria = decodeCriteria(Reader(r.obj("criteria"), "criteria.")),
        )

        Template.TYPE -> Template(
            id = id, createdAt = createdAt, updatedAt = updatedAt, deleted = deleted, deletedWith = deletedWith,
            name = r.string("name", 1, 120),
            content = r.obj("content"),
        )

        Settings.TYPE -> {
            if (id != Settings.ID) fail("settings muss die id \"settings\" haben")
            Settings(
                createdAt = createdAt, updatedAt = updatedAt, deleted = deleted, deletedWith = deletedWith,
                dailyCapacityMin = r.optional("dailyCapacityMin") { int(it, 0, 1440) },
                defaultBlockMin = r.optional("defaultBlockMin") { int(it, 5, 1440) },
                weekStart = r.optional("weekStart") { int(it, 1, 7) }?.also {
                    if (it != 1 && it != 7) fail("weekStart muss 1 oder 7 sein")
                },
                defaultReminderTime = r.optional("defaultReminderTime") { time(it) },
                plannerStartHour = r.optional("plannerStartHour") { int(it, 0, 23) },
                purgeMonths = r.optional("purgeMonths") { int(it, 1, 120) },
                // Seit W17 (LOGIC.md 19): −1 = aus.
                defaultReminderAllDayMin = r.optional("defaultReminderAllDayMin") { int(it, -1, 40_320) },
                defaultReminderTimedMin = r.optional("defaultReminderTimedMin") { int(it, -1, 40_320) },
            )
        }

        else -> fail("unbekannte Art $type")
    }
}

/** Liest ein `recurrence`-Objekt (wirft [InvalidRecordException]). */
private fun decodeRecurrence(e: JsonElement, path: String): Recurrence {
    val obj = e as? JsonObject ?: fail("${path.removeSuffix(".")} ist kein Objekt")
    val r = Reader(obj, path)
    return Recurrence(
        freq = r.enum("freq", Freq.entries.toTypedArray()) { it.json },
        interval = r.int("interval", 1, 365),
        weekdays = r.intList("weekdays", 1, 7, unique = true, maxItems = 7),
        monthDay = r.intOrNull("monthDay", 1, 31),
        basis = r.enum("basis", RecurrenceBasis.entries.toTypedArray()) { it.json },
    )
}

/** Liest ein `recurrence`-Objekt; `null` bei ungültigem Inhalt. Für Testhilfen und Importe. */
fun parseRecurrence(e: JsonElement): Recurrence? = try {
    decodeRecurrence(e, "recurrence.")
} catch (e: InvalidRecordException) {
    null
}

private fun decodeCriteria(r: Reader): FilterCriteria = FilterCriteria(
    priorities = r.optional("priorities") { intList(it, 1, 4, unique = true) },
    projectIds = r.optional("projectIds") { stringList(it) },
    labelIds = r.optional("labelIds") { stringList(it) },
    labelMode = r.optional("labelMode") { enum(it, LabelMode.entries.toTypedArray()) { m -> m.json } },
    deadline = r.optional("deadline") { enum(it, DeadlineCriterion.entries.toTypedArray()) { m -> m.json } },
    scheduled = r.optional("scheduled") { enum(it, ScheduledCriterion.entries.toTypedArray()) { m -> m.json } },
)

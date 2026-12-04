package de.todoplaner.core.testing

import de.todoplaner.core.logic.ParseResult
import de.todoplaner.core.logic.completeTask
import de.todoplaner.core.logic.completedView
import de.todoplaner.core.logic.computeNotifications
import de.todoplaner.core.logic.dayLoad
import de.todoplaner.core.logic.dayView
import de.todoplaner.core.logic.defaultReminderOffset
import de.todoplaner.core.logic.effectiveDuration
import de.todoplaner.core.logic.folderCounts
import de.todoplaner.core.logic.formatDuration
import de.todoplaner.core.logic.parseDuration
import de.todoplaner.core.logic.ParsedDuration
import de.todoplaner.core.logic.remainingDuration
import de.todoplaner.core.logic.deleteCascade
import de.todoplaner.core.logic.deletionGroup
import de.todoplaner.core.logic.duplicateTask
import de.todoplaner.core.logic.restoreCascade
import de.todoplaner.core.logic.trashView
import de.todoplaner.core.logic.encodeRecord
import de.todoplaner.core.logic.filterView
import de.todoplaner.core.logic.formatInstant
import de.todoplaner.core.logic.formatTime
import de.todoplaner.core.logic.inboxView
import de.todoplaner.core.logic.instantiateTemplate
import de.todoplaner.core.logic.localDate
import de.todoplaner.core.logic.mergeRecord
import de.todoplaner.core.logic.needsRenumber
import de.todoplaner.core.logic.nextOccurrence
import de.todoplaner.core.logic.parseRecord
import de.todoplaner.core.logic.parseRecurrence
import de.todoplaner.core.logic.projectView
import de.todoplaner.core.logic.renumber
import de.todoplaner.core.logic.reopenTask
import de.todoplaner.core.logic.resolveSettings
import de.todoplaner.core.logic.sortOrderBetween
import de.todoplaner.core.logic.templateFromProject
import de.todoplaner.core.logic.todayView
import de.todoplaner.core.logic.upcomingView
import de.todoplaner.core.model.Filter
import de.todoplaner.core.model.Label
import de.todoplaner.core.model.Record
import de.todoplaner.core.model.Settings
import de.todoplaner.core.model.Task
import de.todoplaner.core.model.TimeBlock
import de.todoplaner.core.sync.LocalRecord
import de.todoplaner.core.sync.SentRecord
import de.todoplaner.core.sync.SyncReply
import de.todoplaner.core.sync.SyncState
import de.todoplaner.core.sync.applyPurgeResponse
import de.todoplaner.core.sync.applySyncResponse
import de.todoplaner.core.logic.purgeSet
import de.todoplaner.core.sync.parseSyncReply
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.double
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import org.junit.jupiter.api.DynamicContainer
import org.junit.jupiter.api.DynamicNode
import org.junit.jupiter.api.DynamicTest
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId

/*
 * Führt Testfälle im Format aus LOGIC.md Abschnitt 8 gegen die Kotlin-Umsetzung aus. Jede
 * Funktion liefert ihr Ergebnis als JSON; verglichen wird mit [jsonEquals].
 */

/** Ergebnis und (ggf. aufgefüllte) Erwartung eines Falls. */
class Outcome(val actual: JsonElement, val expected: JsonElement)

private fun JsonObject.str(key: String): String = getValue(key).jsonPrimitive.content
private fun JsonObject.date(key: String): LocalDate = LocalDate.parse(str(key))
private fun JsonObject.instant(key: String): Instant = Instant.parse(str(key))
private fun JsonObject.zone(): ZoneId = ZoneId.of(str("zone"))
private fun JsonObject.optDouble(key: String): Double? =
    get(key)?.takeIf { it !is JsonNull }?.jsonPrimitive?.double

/**
 * LOGIC.md 16: In älteren Fällen fehlt `startDate` in erwarteten Aufgaben; es gilt dort `null`.
 * Kotlin kennt „fehlt“ und `null` nicht getrennt und schreibt das Feld immer (wie die Website).
 */
private fun withStartDate(obj: JsonObject): JsonObject {
    val type = (obj["type"] as? JsonPrimitive)?.content
    return when {
        type == Task.TYPE && "startDate" !in obj -> JsonObject(obj + ("startDate" to JsonNull))
        // LOGIC.md 21 / 8: in older cases `doneAt` is missing in expected time blocks; it is `null` there.
        type == TimeBlock.TYPE && "doneAt" !in obj -> JsonObject(obj + ("doneAt" to JsonNull))
        else -> obj
    }
}

private fun ids(list: List<String>): JsonArray = buildJsonArray { list.forEach { add(JsonPrimitive(it)) } }

/** Datensatzliste → JSON, nach `type`, dann `id` sortiert. */
private fun recordList(records: List<Record>): JsonArray =
    JsonArray(records.sortedWith(compareBy<Record> { it.type }.thenBy { it.id }).map(::encodeRecord))

/** Erwartete verkürzte Datensätze (mit `type`) auffüllen; Reihenfolge wie in der Datei. */
private fun expectedRecordList(expected: JsonElement): JsonArray =
    JsonArray(expected.jsonArray.map { encodeRecord(typedRecordOf(it.jsonObject)) })

/** Format aus LOGIC.md 9: `{ status: "valid", record }`, `{ status: "unknown", type }`, `{ status: "invalid" }`. */
private fun parseResultJson(result: ParseResult): JsonObject = when (result) {
    is ParseResult.Valid -> buildJsonObject {
        put("status", "valid")
        put("record", encodeRecord(result.record))
    }
    is ParseResult.Unknown -> buildJsonObject {
        put("status", "unknown")
        put("type", result.type)
    }
    is ParseResult.Invalid -> buildJsonObject { put("status", "invalid") }
}

/**
 * Einstellungs-Datensatz direkt aus dem aufgefüllten JSON, ohne [parseRecord]: So lassen sich auch
 * schemawidrige Ganzzahlen (z. B. `weekStart` 3) an [resolveSettings] geben (LOGIC.md 9).
 */
private fun settingsOf(short: JsonObject): Settings {
    val full = fillRecord(Settings.TYPE, short)
    fun int(key: String): Int? = full[key]?.jsonPrimitive?.int
    return Settings(
        createdAt = full.instant("createdAt"),
        updatedAt = full.instant("updatedAt"),
        deleted = full.getValue("deleted").jsonPrimitive.boolean,
        dailyCapacityMin = int("dailyCapacityMin"),
        defaultBlockMin = int("defaultBlockMin"),
        weekStart = int("weekStart"),
        defaultReminderTime = full["defaultReminderTime"]?.let { LocalTime.parse(it.jsonPrimitive.content) },
        plannerStartHour = int("plannerStartHour"),
        purgeMonths = int("purgeMonths"),
        defaultReminderAllDayMin = int("defaultReminderAllDayMin"),
        defaultReminderTimedMin = int("defaultReminderTimedMin"),
    )
}

/** `{ dirty, record }` aus sync-client.json; die Datensätze dort sind Rohfassungen und werden nicht aufgefüllt. */
private fun localRecordOf(e: JsonElement): LocalRecord =
    LocalRecord(e.jsonObject.getValue("record").jsonObject, e.jsonObject.getValue("dirty").jsonPrimitive.boolean)

/** Läufer für sync-client.json: Zustand, gesendete Datensätze, Antwort → neuer Zustand (SYNC.md, Schritte 3–6). */
private fun runApplySyncResponse(input: JsonObject, expected: JsonElement): Outcome {
    val stateJson = input.getValue("state").jsonObject
    val state = SyncState(
        cursor = stateJson.getValue("cursor").jsonPrimitive.content.toLong(),
        epoch = stateJson["epoch"]?.takeIf { it !is JsonNull }?.jsonPrimitive?.content,
        records = stateJson.getValue("records").jsonArray.map(::localRecordOf),
        // Fehlt es, gilt null (AP21).
        purgedBefore = stateJson["purgedBefore"]?.takeIf { it !is JsonNull }?.jsonPrimitive?.content,
    )
    val sent = input.getValue("sent").jsonArray.map { SentRecord(it.jsonObject.str("id"), it.jsonObject.str("updatedAt")) }
    // Die Antwort geht wie im Betrieb als Text durch die Prüfung.
    val result = when (val reply = parseSyncReply(input.getValue("response").toString())) {
        is SyncReply.Ok -> applySyncResponse(state, sent, reply.response)
        // purge: der Zustand enthält die vollständigen Rohfassungen (SYNC.md „Aufräumen“).
        is SyncReply.Purge -> applyPurgeResponse(state, reply.purge)
        else -> error("response im Testfall weder ok noch purge: $reply")
    }
    val actual = buildJsonObject {
        put("cursor", result.state.cursor)
        put("epoch", result.state.epoch)
        put("restart", result.restart)
        put("purgedBefore", result.state.purgedBefore)
        put(
            "records",
            buildJsonArray {
                result.state.records.forEach { r -> add(buildJsonObject { put("dirty", r.dirty); put("record", r.record) }) }
            },
        )
    }
    return Outcome(actual, expected)
}

/** Alle Funktionen, für die es einen Läufer gibt. */
val RUNNERS: Map<String, (JsonObject, JsonElement) -> Outcome> = mapOf(
    "applySyncResponse" to ::runApplySyncResponse,
    // purgeSet.json: Rohfassungen ohne Auffüllen (LOGIC.md 15).
    "purgeSet" to { input, expected ->
        val result = purgeSet(input.getValue("records").jsonArray.toList(), input.getValue("before").jsonPrimitive.content)
        val actual = buildJsonArray {
            result.forEach { e -> add(buildJsonObject { put("type", e.type); put("id", e.id) }) }
        }
        Outcome(actual, expected)
    },
    "nextOccurrence" to { input, expected ->
        val recurrence = parseRecurrence(input.getValue("recurrence")) ?: error("recurrence ungültig")
        val result = nextOccurrence(recurrence, input.date("deadlineDate"), input.date("completionDate"))
        Outcome(JsonPrimitive(result.toString()), expected)
    },
    "computeNotifications" to { input, expected ->
        val result = computeNotifications(snapshotOf(input), input.instant("now"), input.getValue("horizonDays").jsonPrimitive.int, input.zone())
        val actual = buildJsonArray {
            result.forEach { e ->
                add(buildJsonObject { put("key", e.key); put("taskId", e.taskId); put("fireAt", formatInstant(e.fireAt)) })
            }
        }
        Outcome(actual, expected)
    },
    "dayLoad" to { input, expected ->
        val l = dayLoad(snapshotOf(input), input.date("date"), input.zone())
        val actual = buildJsonObject {
            put("plannedMin", l.plannedMin)
            put("capacityMin", l.capacityMin)
            put("over", l.over)
        }
        Outcome(actual, expected)
    },
    "dayView" to { input, expected ->
        Outcome(ids(dayView(snapshotOf(input), input.date("date"), input.zone())), expected)
    },
    "todayView" to { input, expected ->
        val v = todayView(snapshotOf(input), input.date("today"), input.zone())
        Outcome(buildJsonObject { put("overdue", ids(v.overdue)); put("today", ids(v.today)) }, expected)
    },
    "upcomingView" to { input, expected ->
        val days = upcomingView(snapshotOf(input), input.date("from"), input.getValue("days").jsonPrimitive.int, input.zone())
        val actual = buildJsonArray {
            days.forEach { d -> add(buildJsonObject { put("date", d.date.toString()); put("taskIds", ids(d.taskIds)) }) }
        }
        Outcome(actual, expected)
    },
    "inboxView" to { input, expected -> Outcome(ids(inboxView(snapshotOf(input), input.date("today"))), expected) },
    "filterView" to { input, expected ->
        // Die Kriterien laufen wie im Betrieb durch den Codec (als Feld eines Filter-Datensatzes).
        val filter = recordOf(Filter.TYPE, buildJsonObject { put("id", "f"); put("criteria", input.getValue("criteria")) }) as Filter
        Outcome(ids(filterView(snapshotOf(input), filter.criteria, input.date("today"), input.instant("now"))), expected)
    },
    "completedView" to { input, expected ->
        val projectFilter = input["projectFilter"]?.takeIf { it !is JsonNull }?.jsonPrimitive?.content
        val entries = completedView(
            snapshotOf(input),
            input.date("today"),
            input.zone(),
            input.getValue("weekStart").jsonPrimitive.int,
            projectFilter,
        )
        val actual = buildJsonArray {
            entries.forEach { e ->
                add(
                    buildJsonObject {
                        put("kind", e.kind.json)
                        put("id", e.id)
                        put("taskId", e.taskId)
                        put("at", formatInstant(e.at))
                        put("group", e.group.json)
                    },
                )
            }
        }
        Outcome(actual, expected)
    },
    "projectView" to { input, expected ->
        val v = projectView(snapshotOf(input), input.str("projectId"))
        val actual = buildJsonObject {
            put(
                "sections",
                buildJsonArray {
                    v.sections.forEach { s ->
                        add(
                            buildJsonObject {
                                put("sectionId", s.sectionId)
                                put(
                                    "tasks",
                                    buildJsonArray {
                                        s.tasks.forEach { t ->
                                            add(buildJsonObject { put("taskId", t.taskId); put("subtaskIds", ids(t.subtaskIds)) })
                                        }
                                    },
                                )
                            },
                        )
                    }
                },
            )
        }
        Outcome(actual, expected)
    },
    "templateFromProject" to { input, expected ->
        Outcome(templateFromProject(snapshotOf(input), input.str("projectId"))?.toJson() ?: JsonNull, expected)
    },
    "instantiateTemplate" to { input, expected ->
        val labels = input["labels"]?.jsonArray.orEmpty().map { recordOf(Label.TYPE, it.jsonObject) as Label }
        val newIds = ArrayDeque(input["newIds"]?.jsonArray.orEmpty().map { it.jsonPrimitive.content })
        val result = instantiateTemplate(
            input.getValue("content").jsonObject,
            input.str("name"),
            input.getValue("projectSortOrder").jsonPrimitive.double,
            labels,
            input.instant("now"),
        ) { newIds.removeFirstOrNull() ?: error("newIds erschöpft") }
        Outcome(recordList(result), expectedRecordList(expected))
    },
    "completeTask" to { input, expected ->
        val task = recordOf(Task.TYPE, input.getValue("task").jsonObject) as Task
        val subtasks = input["subtasks"]?.jsonArray.orEmpty().map { recordOf(Task.TYPE, it.jsonObject) as Task }
        val newIds = ArrayDeque(input["newIds"]?.jsonArray.orEmpty().map { it.jsonPrimitive.content })
        val result = completeTask(task, subtasks, input.instant("now"), input.zone()) {
            newIds.removeFirstOrNull() ?: error("newIds erschöpft")
        }
        Outcome(recordList(result), expectedRecordList(expected))
    },
    "reopenTask" to { input, expected ->
        val task = recordOf(Task.TYPE, input.getValue("task").jsonObject) as Task
        Outcome(recordList(reopenTask(task)), expectedRecordList(expected))
    },
    "deleteCascade" to { input, expected ->
        Outcome(recordList(deleteCascade(snapshotOf(input), input.str("id"))), expectedRecordList(expected))
    },
    "duplicateTask" to { input, expected ->
        val newIds = ArrayDeque(input["newIds"]?.jsonArray.orEmpty().map { it.jsonPrimitive.content })
        val result = duplicateTask(snapshotOf(input), input.str("id"), input.instant("now")) {
            newIds.removeFirstOrNull() ?: error("newIds erschöpft")
        }
        Outcome(recordList(result), expectedRecordList(expected))
    },
    "deletionGroup" to { input, expected ->
        val refs = deletionGroup(snapshotOf(input), input.str("id"))
        val actual = buildJsonArray {
            refs.forEach { r -> add(buildJsonObject { put("type", r.type); put("id", r.id) }) }
        }
        Outcome(actual, expected)
    },
    "restoreCascade" to { input, expected ->
        Outcome(recordList(restoreCascade(snapshotOf(input), input.str("id"))), expectedRecordList(expected))
    },
    "trashView" to { input, expected ->
        val actual = buildJsonArray {
            trashView(snapshotOf(input), input.instant("now")).forEach { e ->
                add(
                    buildJsonObject {
                        put("kind", e.kind.json)
                        put("id", e.id)
                        put("deletedAt", formatInstant(e.deletedAt))
                    },
                )
            }
        }
        Outcome(actual, expected)
    },
    "sortOrderBetween" to { input, expected ->
        Outcome(JsonPrimitive(sortOrderBetween(input.optDouble("before"), input.optDouble("after"))), expected)
    },
    "needsRenumber" to { input, expected ->
        Outcome(JsonPrimitive(needsRenumber(input.optDouble("before"), input.optDouble("after"))), expected)
    },
    "renumber" to { input, expected ->
        val n = input.getValue("n").jsonPrimitive.int
        Outcome(buildJsonArray { renumber(n).forEach { add(JsonPrimitive(it)) } }, expected)
    },
    "resolveSettings" to { input, expected ->
        val s = input["settings"]?.takeIf { it !is JsonNull }?.let { settingsOf(it.jsonObject) }
        val v = resolveSettings(s)
        val actual = buildJsonObject {
            put("dailyCapacityMin", v.dailyCapacityMin)
            put("defaultBlockMin", v.defaultBlockMin)
            put("weekStart", v.weekStart)
            put("defaultReminderTime", formatTime(v.defaultReminderTime))
            put("plannerStartHour", v.plannerStartHour)
            put("purgeMonths", v.purgeMonths)
            put("defaultReminderAllDayMin", v.defaultReminderAllDayMin)
            put("defaultReminderTimedMin", v.defaultReminderTimedMin)
        }
        Outcome(actual, expected)
    },
    "defaultReminderOffset" to { input, expected ->
        val s = input["settings"]?.takeIf { it !is JsonNull }?.let { settingsOf(it.jsonObject) }
        val date = input["deadlineDate"]?.takeIf { it !is JsonNull }?.let { LocalDate.parse(it.jsonPrimitive.content) }
        val time = input["deadlineTime"]?.takeIf { it !is JsonNull }?.let { LocalTime.parse(it.jsonPrimitive.content) }
        Outcome(JsonPrimitive(defaultReminderOffset(resolveSettings(s), date, time)), expected)
    },
    "parseDuration" to { input, expected ->
        val actual = when (val r = parseDuration(input.str("text"))) {
            is ParsedDuration.Empty -> JsonNull
            is ParsedDuration.Invalid -> JsonPrimitive("invalid")
            is ParsedDuration.Minutes -> JsonPrimitive(r.value)
        }
        Outcome(actual, expected)
    },
    "formatDuration" to { input, expected ->
        Outcome(JsonPrimitive(formatDuration(input.getValue("min").jsonPrimitive.int)), expected)
    },
    "effectiveDuration" to { input, expected ->
        Outcome(JsonPrimitive(effectiveDuration(snapshotOf(input), input.str("id"))), expected)
    },
    "remainingDuration" to { input, expected ->
        Outcome(JsonPrimitive(remainingDuration(snapshotOf(input), input.str("id"))), expected)
    },
    "folderCounts" to { input, expected ->
        val counts = folderCounts(snapshotOf(input), input.date("today"))
        Outcome(buildJsonObject { counts.forEach { (k, v) -> put(k, v) } }, expected)
    },
    "localDate" to { input, expected ->
        Outcome(JsonPrimitive(localDate(input.instant("instant"), input.zone()).toString()), expected)
    },
    "parseRecord" to { input, expected ->
        val e = expected.jsonObject
        val record = e["record"]?.jsonObject
        Outcome(
            parseResultJson(parseRecord(input.getValue("raw").jsonObject)),
            if (record == null) expected else JsonObject(e + ("record" to withStartDate(record))),
        )
    },
    "mergeRecord" to { input, expected ->
        val raw = input["stored"]?.takeIf { it !is JsonNull }?.jsonObject
        val parsed = parseRecord(input.getValue("record").jsonObject)
        val record = (parsed as? ParseResult.Valid)?.record ?: error("record im Testfall ungültig: $parsed")
        Outcome(mergeRecord(raw, record), withStartDate(expected.jsonObject))
    },
)

/**
 * Alle Fälle der Datei [name] als Gruppe. Gibt es für ihre Funktion keinen Läufer, entsteht
 * stattdessen ein Test, der fehlschlägt.
 */
fun vectorFileNode(name: String, file: JsonObject): DynamicNode {
    val function = file.str("function")
    if (function !in RUNNERS) {
        return DynamicTest.dynamicTest("$name.json: kein Läufer für $function") {
            throw AssertionError("spec/vectors/$name.json: kein Läufer für Funktion $function")
        }
    }
    return DynamicContainer.dynamicContainer("$name.json ($function)", dynamicTests("spec/vectors/$name.json", file))
}

/** Ein dynamischer Test je Fall der Testfall-Datei [file]; [label] erscheint in Meldungen. */
fun dynamicTests(label: String, file: JsonObject): List<DynamicTest> {
    val function = file.str("function")
    val runner = RUNNERS[function] ?: error("$label: kein Läufer für Funktion $function")
    return file.getValue("cases").jsonArray.map { it.jsonObject }.map { case ->
        val name = case.str("name")
        DynamicTest.dynamicTest(name) {
            val outcome = try {
                runner(case.getValue("input").jsonObject, case.getValue("expected"))
            } catch (e: Throwable) {
                throw AssertionError("$label / $name: Ausnahme ${e.javaClass.simpleName}: ${e.message}", e)
            }
            if (!jsonEquals(outcome.actual, outcome.expected)) {
                throw AssertionError(
                    "$label / $name\n  erwartet: ${outcome.expected}\n  erhalten: ${outcome.actual}",
                )
            }
        }
    }
}

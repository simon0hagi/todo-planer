package de.todoplaner.core.logic

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import java.time.DateTimeException
import java.time.Instant

/*
 * Aufräumen (AP21) – LOGIK.md Abschnitt 15: purgeSet(records, before).
 *
 * Arbeitet auf **Rohfassungen** (JSON wie gespeichert), denn Grabsteine und unbekannte Arten sind
 * keine gültigen Datensätze. Dieselbe Funktion gibt es im Server (server/src/SyncCore.js) und in
 * der Website (web/src/core/purge.ts); Testfälle: spec/vectors/purgeSet.json.
 *
 * Gelesen werden nur der Umschlag (type, id, updatedAt, deleted), bei task completedAt und
 * parentId, bei reminder/timeBlock/completion taskId und bei completion completedAt.
 */

/** Ein zu entfernender Datensatz. [type] kann auch eine unbekannte Art sein. */
data class PurgeEntry(val type: String, val id: String)

private val STRICT_INSTANT = Regex("""^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$""")
private val PURGE_TYPE = Regex("""^[A-Za-z]{1,32}$""")
private const val MAX_ID_LENGTH = 64

/**
 * Zeitpunkt streng im Format `JJJJ-MM-TTThh:mm:ss.sssZ` mit echtem Datum, sonst `null`
 * (wie der Server: Text, der beim Zurückformatieren gleich bleibt).
 */
fun strictInstantOrNull(text: String?): Instant? {
    if (text == null || !STRICT_INSTANT.matches(text)) return null
    val instant = try {
        Instant.parse(text)
    } catch (e: DateTimeException) {
        return null
    }
    return instant.takeIf { formatInstant(it) == text }
}

private fun JsonElement?.textOrNull(): String? =
    (this as? JsonPrimitive)?.takeIf { it !is JsonNull && it.isString }?.content

private fun JsonElement?.booleanOrNull(): Boolean? {
    val p = (this as? JsonPrimitive)?.takeIf { it !is JsonNull && !it.isString } ?: return null
    return when (p.content) {
        "true" -> true
        "false" -> false
        else -> null
    }
}

private class Entry(val type: String, val id: String, val deleted: Boolean, val updatedAt: Instant, val raw: JsonObject)

/** Umschlag lesen (SYNC.md, Server Schritt 2); ohne gültigen Umschlag `null`. */
private fun envelopeOf(raw: JsonElement): Entry? {
    val obj = raw as? JsonObject ?: return null
    val id = obj["id"].textOrNull()?.takeIf { it.length in 1..MAX_ID_LENGTH } ?: return null
    val type = obj["type"].textOrNull()?.takeIf { PURGE_TYPE.matches(it) } ?: return null
    val deleted = obj["deleted"].booleanOrNull() ?: return null
    val updatedAt = strictInstantOrNull(obj["updatedAt"].textOrNull()) ?: return null
    return Entry(type, id, deleted, updatedAt, obj)
}

/**
 * Welche Datensätze endgültig entfernt werden (Grenze [before] = C). Ergebnis: jeder Datensatz
 * höchstens einmal, sortiert nach `type`, dann `id` (UTF-16-Codeeinheiten wie in JavaScript).
 */
fun purgeSet(records: List<JsonElement>, before: String): List<PurgeEntry> {
    val limit = strictInstantOrNull(before) ?: throw IllegalArgumentException("purgeSet: Grenze ist kein gültiger Zeitpunkt")
    fun older(instant: Instant?) = instant != null && instant < limit
    fun completedAt(e: Entry) = strictInstantOrNull(e.raw["completedAt"].textOrNull())

    val result = LinkedHashMap<String, PurgeEntry>()
    fun add(e: Entry) {
        result.getOrPut(e.id) { PurgeEntry(e.type, e.id) }
    }

    val tasks = LinkedHashMap<String, Entry>()
    val children = HashMap<String, MutableList<Entry>>()
    val attached = HashMap<String, MutableList<Entry>>()

    for (raw in records) {
        val entry = envelopeOf(raw) ?: continue // ohne gültigen Umschlag: nie entfernt
        if (entry.deleted) {
            // Regel 1: Gelöschtes jeder Art vor der Grenze.
            if (entry.updatedAt < limit) add(entry)
            continue
        }
        when (entry.type) {
            "task" -> {
                tasks[entry.id] = entry
                entry.raw["parentId"].textOrNull()?.let { children.getOrPut(it) { ArrayList() } += entry }
            }
            "reminder", "timeBlock" ->
                entry.raw["taskId"].textOrNull()?.let { attached.getOrPut(it) { ArrayList() } += entry }
            "completion" ->
                // Regel 3: Verlauf, wenn completedAt und updatedAt älter sind.
                if (older(completedAt(entry)) && entry.updatedAt < limit) add(entry)
        }
    }

    // Regel 2: erledigte einmalige Aufgaben samt Zubehör, nur als Ganzes.
    for ((id, task) in tasks) {
        if (!older(completedAt(task))) continue
        val parentId = task.raw["parentId"].textOrNull()
        if (parentId != null) {
            val parent = tasks[parentId]
            // Unteraufgabe einer vorhandenen, erledigten Elternaufgabe: gehört zu deren Baum.
            if (parent != null && completedAt(parent) != null) continue
        }
        val treeTasks = if (parentId == null) listOf(task) + children[id].orEmpty() else listOf(task)
        val tree = treeTasks + treeTasks.flatMap { attached[it.id].orEmpty() }
        if (tree.all { it.updatedAt < limit }) tree.forEach(::add)
    }

    return result.values.sortedWith(compareBy<PurgeEntry> { it.type }.thenBy { it.id })
}

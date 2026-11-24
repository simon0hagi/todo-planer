package de.todoplaner.core.sync

import de.todoplaner.core.logic.strictInstantOrNull
import de.todoplaner.core.repo.SyncErrorCode
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/*
 * Protokoll aus docs/SYNC.md („Aufruf“): Anfragen bauen, Antworten prüfen. Rein, ohne Netz.
 * Der Schlüssel taucht nur im gebauten Rumpf auf, nie in Fehlermeldungen.
 */

const val SYNC_PROTOCOL_VERSION = 1

/** Grenzen des Servers, die die App beim Hochladen einhalten muss. */
object SyncLimits {
    /** Höchstens so viele Datensätze je Anfrage. */
    const val MAX_CHANGES = 200

    /** Der Rumpf muss kleiner bleiben als das (UTF-8). */
    const val MAX_BODY_BYTES = 8 * 1024 * 1024

    /** Ein Datensatz als JSON, UTF-8 („32 KB“ in SYNC.md). */
    const val MAX_RECORD_BYTES = 32 * 1024

    const val MAX_ID_LENGTH = 64
    const val MAX_KEY_LENGTH = 512
}

private val TIME_PATTERN = Regex("""^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$""")

/** Geprüfte Antwort auf `sync`. */
sealed interface SyncReply {
    data class Ok(val response: SyncResponse) : SyncReply

    /** `ok: false`, `error: "purge"` (SYNC.md „Aufräumen“): kein Fehler, sondern ein Auftrag. */
    data class Purge(val purge: SyncPurge) : SyncReply

    /** `ok: false` mit einem Fehler aus der Tabelle in SYNC.md (unbekannte Werte → `SERVER`). */
    data class Failed(val error: SyncErrorCode) : SyncReply

    /** Kein JSON (z. B. eine Fehler- oder Anmeldeseite: falsche Adresse) → `NETWORK`. */
    data object NotJson : SyncReply

    /** JSON, aber nicht der erwartete Aufbau → `SERVER`. */
    data object Malformed : SyncReply
}

/** Geprüfte Antwort auf `ping`. */
sealed interface PingReply {
    data class Ok(val epoch: String) : PingReply
    data class Failed(val error: SyncErrorCode) : PingReply
    data object NotJson : PingReply
    data object Malformed : PingReply
}

/** Länge von [text] in UTF-8-Bytes, ohne ein Byte-Feld anzulegen. */
fun utf8Length(text: String): Int {
    var bytes = 0
    var i = 0
    while (i < text.length) {
        val c = text[i]
        when {
            c.code < 0x80 -> bytes += 1
            c.code < 0x800 -> bytes += 2
            Character.isHighSurrogate(c) && i + 1 < text.length && Character.isLowSurrogate(text[i + 1]) -> {
                bytes += 4
                i++
            }
            else -> bytes += 3
        }
        i++
    }
    return bytes
}

private fun quote(text: String): String = JsonPrimitive(text).toString()

private fun requestHead(key: String, action: String, deviceId: String): String =
    """{"v":$SYNC_PROTOCOL_VERSION,"key":${quote(key)},"action":"$action","deviceId":${quote(deviceId)}"""

/** Rumpf für `ping`. */
fun buildPingRequest(key: String, deviceId: String): String = requestHead(key, "ping", deviceId) + "}"

/**
 * Rumpf für `sync`. [changes] sind vollständige Datensätze als JSON-Text (so, wie sie lokal
 * gespeichert sind); sie werden unverändert eingesetzt. [purgedBefore] ist der schon angewendete
 * Aufräumstand und wird immer mitgesendet, auch als `null` (AP21).
 */
fun buildSyncRequest(
    key: String,
    deviceId: String,
    cursor: Long,
    changes: List<String>,
    purgedBefore: String? = null,
): String {
    val sb = StringBuilder(requestHead(key, "sync", deviceId))
    sb.append(",\"purgedBefore\":").append(purgedBefore?.let(::quote) ?: "null")
    sb.append(""","cursor":""").append(cursor).append(""","changes":[""")
    changes.forEachIndexed { i, raw ->
        if (i > 0) sb.append(',')
        sb.append(raw)
    }
    return sb.append("]}").toString()
}

/**
 * Wie viele der [candidates] (JSON-Texte, in Sendereihenfolge) in eine Anfrage passen: höchstens
 * [maxChanges] und so, dass der Rumpf unter [maxBodyBytes] bleibt. Mindestens einer, wenn es
 * welche gibt (ein einzelner Datensatz ist nie größer als das Limit des Servers).
 */
fun uploadBatchSize(
    candidates: List<String>,
    key: String,
    deviceId: String,
    cursor: Long,
    maxChanges: Int = SyncLimits.MAX_CHANGES,
    maxBodyBytes: Int = SyncLimits.MAX_BODY_BYTES,
    purgedBefore: String? = null,
): Int {
    var bytes = utf8Length(buildSyncRequest(key, deviceId, cursor, emptyList(), purgedBefore))
    var count = 0
    for (raw in candidates) {
        if (count >= maxChanges) break
        val add = utf8Length(raw) + if (count > 0) 1 else 0
        if (count > 0 && bytes + add >= maxBodyBytes) break
        bytes += add
        count++
    }
    return count
}

/** JSON-Wert oder `null`, wenn [text] kein JSON ist. */
private fun parseJsonOrNull(text: String): JsonElement? = try {
    // Der Parser nimmt auch nackte Wörter (`abc`) an; die sind kein JSON.
    Json.parseToJsonElement(text).takeUnless {
        it is JsonPrimitive && it !is JsonNull && !it.isString &&
            it.content != "true" && it.content != "false" && it.content.toDoubleOrNull() == null
    }
} catch (e: SerializationException) {
    null
} catch (e: IllegalArgumentException) {
    null
}

private fun JsonElement?.asStringOrNull(): String? =
    (this as? JsonPrimitive)?.takeIf { it !is JsonNull && it.isString }?.content

private fun JsonElement?.asBooleanOrNull(): Boolean? {
    val p = (this as? JsonPrimitive)?.takeIf { it !is JsonNull && !it.isString } ?: return null
    return when (p.content) {
        "true" -> true
        "false" -> false
        else -> null
    }
}

private fun JsonElement?.asCursorOrNull(): Long? {
    val p = (this as? JsonPrimitive)?.takeIf { it !is JsonNull && !it.isString } ?: return null
    return p.content.toLongOrNull()?.takeIf { it >= 0 }
}

private fun errorCode(name: String?): SyncErrorCode = when (name) {
    "auth" -> SyncErrorCode.AUTH
    "version" -> SyncErrorCode.VERSION
    "bad_request" -> SyncErrorCode.BAD_REQUEST
    "busy" -> SyncErrorCode.BUSY
    else -> SyncErrorCode.SERVER
}

/**
 * Ist [raw] ein Datensatz, wie ihn der Server speichert und annimmt (`id`, `type`, `updatedAt`
 * im festen Format, `deleted`)? Nur solche werden lokal gespeichert.
 */
fun isStorableRecord(raw: JsonObject): Boolean {
    val id = raw["id"].asStringOrNull() ?: return false
    val type = raw["type"].asStringOrNull() ?: return false
    val updatedAt = raw["updatedAt"].asStringOrNull() ?: return false
    return id.isNotEmpty() && type.isNotEmpty() && TIME_PATTERN.matches(updatedAt) &&
        raw["deleted"].asBooleanOrNull() != null
}

/** Prüft die Antwort auf `sync`. Wirft nie. Einträge in `changes`, die kein Datensatz sind, entfallen. */
fun parseSyncReply(text: String): SyncReply {
    val obj = (parseJsonOrNull(text) ?: return SyncReply.NotJson) as? JsonObject ?: return SyncReply.Malformed
    return when (obj["ok"].asBooleanOrNull()) {
        null -> SyncReply.Malformed
        false -> {
            val error = obj["error"].asStringOrNull()
            if (error == "purge") parsePurge(obj) else SyncReply.Failed(errorCode(error))
        }
        true -> {
            val epoch = obj["epoch"].asStringOrNull()?.takeIf { it.isNotEmpty() } ?: return SyncReply.Malformed
            val cursor = obj["cursor"].asCursorOrNull() ?: return SyncReply.Malformed
            val more = obj["more"].asBooleanOrNull() ?: return SyncReply.Malformed
            val changes = obj["changes"] as? JsonArray ?: return SyncReply.Malformed
            SyncReply.Ok(
                SyncResponse(
                    epoch = epoch,
                    cursor = cursor,
                    more = more,
                    changes = changes.filterIsInstance<JsonObject>().filter(::isStorableRecord),
                ),
            )
        }
    }
}

/** `purge` mit `epoch`, `purgedBefore` (Zeitpunkt) und `purgedCursor`; sonst [SyncReply.Malformed]. */
private fun parsePurge(obj: JsonObject): SyncReply {
    val epoch = obj["epoch"].asStringOrNull()?.takeIf { it.isNotEmpty() } ?: return SyncReply.Malformed
    val purgedBefore = obj["purgedBefore"].asStringOrNull()?.takeIf { strictInstantOrNull(it) != null }
        ?: return SyncReply.Malformed
    val purgedCursor = obj["purgedCursor"].asCursorOrNull() ?: return SyncReply.Malformed
    return SyncReply.Purge(SyncPurge(epoch, purgedBefore, purgedCursor))
}

/** Prüft die Antwort auf `ping`. Wirft nie. */
fun parsePingReply(text: String): PingReply {
    val obj = (parseJsonOrNull(text) ?: return PingReply.NotJson) as? JsonObject ?: return PingReply.Malformed
    return when (obj["ok"].asBooleanOrNull()) {
        null -> PingReply.Malformed
        false -> PingReply.Failed(errorCode(obj["error"].asStringOrNull()))
        true -> {
            val epoch = obj["epoch"].asStringOrNull()?.takeIf { it.isNotEmpty() } ?: return PingReply.Malformed
            PingReply.Ok(epoch)
        }
    }
}

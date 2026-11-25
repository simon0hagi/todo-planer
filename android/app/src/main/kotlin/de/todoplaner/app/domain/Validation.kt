package de.todoplaner.app.domain

import de.todoplaner.core.repo.Pairing
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import java.net.URI

/*
 * Eingabeprüfung nach docs/DATENMODELL.md. Textlängen zählen Unicode-Codepunkte (LOGIK.md §9).
 */

enum class FieldError {
    REQUIRED, TOO_LONG, TOO_LARGE, OUT_OF_RANGE, NOT_A_NUMBER, TOO_MANY, NEEDS_DEADLINE, INVALID_URL, INSECURE_URL,
    /** „Sichtbar ab“ liegt nach der Deadline (AP25). */
    AFTER_DEADLINE,
}

object Limits {
    const val PROJECT_NAME = 120
    const val SECTION_NAME = 120
    const val LABEL_NAME = 60
    const val TASK_TITLE = 500
    const val TASK_DESCRIPTION = 10_000
    const val MAX_LABELS = 20
    val DURATION = 5..1440
    val INTERVAL = 1..365
    val REMINDER_OFFSET = 0..40_320
    val DAILY_CAPACITY = 0..1440
    val DEFAULT_BLOCK = 5..1440
    val PLANNER_START_HOUR = 0..23

    /** Sync-Schlüssel: 1–512 Zeichen (SYNC.md, Kopplung). */
    const val SYNC_KEY = 512

    /** Ein Datensatz als JSON in UTF-8 (DATENMODELL.md, Grundregeln). */
    const val RECORD_BYTES = 32 * 1024

    /** Höchstgröße beim Speichern aus dem Editor: 512 Byte Reserve (UI-LEITFADEN, Festlegungen nach AP4). */
    const val RECORD_BYTES_SAVE = RECORD_BYTES - 512

    /** Ab hier warnt der Editor: 80 % von 32 KiB (wie die Website). */
    const val RECORD_BYTES_WARN = RECORD_BYTES * 8 / 10

    /** Ab so vielen Zeichen zeigt der Zähler der Beschreibung die Warnfarbe. */
    const val TASK_DESCRIPTION_WARN = 9_000
}

/** Wie nah ein Datensatz an der 32-KiB-Grenze ist. */
enum class SizeLevel { OK, WARN, TOO_LARGE }

fun sizeLevel(bytes: Int): SizeLevel = when {
    bytes > Limits.RECORD_BYTES_SAVE -> SizeLevel.TOO_LARGE
    bytes >= Limits.RECORD_BYTES_WARN -> SizeLevel.WARN
    else -> SizeLevel.OK
}

fun codePointLength(text: String): Int = text.codePointCount(0, text.length)

/** Pflichtname mit Höchstlänge; geprüft wird der getrimmte Text. */
fun validateName(name: String, maxLength: Int): FieldError? {
    val trimmed = name.trim()
    return when {
        trimmed.isEmpty() -> FieldError.REQUIRED
        codePointLength(trimmed) > maxLength -> FieldError.TOO_LONG
        else -> null
    }
}

fun validateDescription(text: String): FieldError? =
    if (codePointLength(text) > Limits.TASK_DESCRIPTION) FieldError.TOO_LONG else null

/** Ganzzahl in [range]; leerer Text ist erlaubt, wenn [optional] (Ergebnis `null`). */
sealed interface IntInput {
    data class Ok(val value: Int?) : IntInput
    data class Error(val error: FieldError) : IntInput
}

fun parseIntInput(text: String, range: IntRange, optional: Boolean): IntInput {
    val trimmed = text.trim()
    if (trimmed.isEmpty()) return if (optional) IntInput.Ok(null) else IntInput.Error(FieldError.REQUIRED)
    val value = trimmed.toIntOrNull() ?: return IntInput.Error(FieldError.NOT_A_NUMBER)
    return if (value in range) IntInput.Ok(value) else IntInput.Error(FieldError.OUT_OF_RANGE)
}

/**
 * Server-Adresse (SYNC.md, Kopplung): https; http nur für den Entwicklungsrechner (localhost,
 * 127.0.0.1, [::1], 10.0.2.2 = Rechner aus Sicht des Emulators). Keine Zugangsdaten und kein
 * `#…` in der Adresse. Die Datenhaltung prüft dasselbe noch einmal; hier geht es um eine
 * verständliche Meldung am Feld.
 */
fun validateServerUrl(url: String): FieldError? {
    val trimmed = url.trim()
    if (trimmed.isEmpty()) return FieldError.REQUIRED
    val uri = runCatching { URI(trimmed) }.getOrNull() ?: return FieldError.INVALID_URL
    val host = uri.host?.lowercase() ?: return FieldError.INVALID_URL
    if (uri.rawUserInfo != null || uri.rawFragment != null) return FieldError.INVALID_URL
    return when (uri.scheme?.lowercase()) {
        "https" -> null
        "http" -> if (host in DEV_HOSTS) null else FieldError.INSECURE_URL
        else -> FieldError.INVALID_URL
    }
}

private val DEV_HOSTS = setOf("localhost", "127.0.0.1", "[::1]", "10.0.2.2")

fun validateSyncKey(key: String): FieldError? {
    val trimmed = key.trim()
    return when {
        trimmed.isEmpty() -> FieldError.REQUIRED
        trimmed.length > Limits.SYNC_KEY -> FieldError.TOO_LONG
        else -> null
    }
}

private val lenientJson = Json { ignoreUnknownKeys = true }

/** QR-Inhalt `{ "url": …, "key": … }` → [Pairing]; alles andere → `null`. */
fun parsePairingQr(raw: String?): Pairing? {
    if (raw.isNullOrBlank() || raw.length > 4096) return null
    val obj = runCatching { lenientJson.parseToJsonElement(raw.trim()) }.getOrNull() as? JsonObject ?: return null
    val url = (obj["url"] as? JsonPrimitive)?.takeIf { it.isString }?.content?.trim() ?: return null
    val key = (obj["key"] as? JsonPrimitive)?.takeIf { it.isString }?.content?.trim() ?: return null
    if (validateServerUrl(url) != null || validateSyncKey(key) != null) return null
    return Pairing(url, key)
}

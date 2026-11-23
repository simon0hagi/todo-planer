package de.todoplaner.app.notify

import android.content.Context
import android.content.SharedPreferences
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json
import java.time.Instant

/**
 * Was die Benachrichtigungen dieses Geräts sich merken (nicht synchronisiert, DATENMODELL:
 * Benachrichtigungs-Zustand ist pro Gerät): gesetzte Alarme (um nicht mehr gültige abzubrechen),
 * „Später“-Einträge (überleben einen Neustart) und ob schon einmal nach der Erlaubnis gefragt wurde.
 */
interface NotifyStore {
    fun scheduledIds(): Set<String>
    fun setScheduledIds(ids: Set<String>)
    fun snoozes(): List<Snooze>
    fun setSnoozes(snoozes: List<Snooze>)
    fun permissionAsked(): Boolean
    fun setPermissionAsked()
}

/** Ablage in eigenen SharedPreferences. Schreibt mit `commit`, weil Empfänger danach enden können. */
class SharedPrefsNotifyStore(context: Context) : NotifyStore {
    private val prefs: SharedPreferences =
        context.applicationContext.getSharedPreferences(FILE, Context.MODE_PRIVATE)

    override fun scheduledIds(): Set<String> = prefs.getStringSet(KEY_SCHEDULED, null)?.toSet() ?: emptySet()

    override fun setScheduledIds(ids: Set<String>) {
        prefs.edit().putStringSet(KEY_SCHEDULED, HashSet(ids)).commit()
    }

    override fun snoozes(): List<Snooze> {
        val raw = prefs.getString(KEY_SNOOZES, null) ?: return emptyList()
        return decodeSnoozes(raw)
    }

    override fun setSnoozes(snoozes: List<Snooze>) {
        prefs.edit().putString(KEY_SNOOZES, encodeSnoozes(snoozes)).commit()
    }

    override fun permissionAsked(): Boolean = prefs.getBoolean(KEY_ASKED, false)

    override fun setPermissionAsked() {
        prefs.edit().putBoolean(KEY_ASKED, true).commit()
    }

    companion object {
        private const val FILE = "notify_state"
        private const val KEY_SCHEDULED = "scheduled_alarm_ids"
        private const val KEY_SNOOZES = "snoozes"
        private const val KEY_ASKED = "post_permission_asked"
    }
}

@Serializable
private data class SnoozeJson(val key: String, val taskId: String, val fireAt: Long, val createdAt: Long)

private val json = Json { ignoreUnknownKeys = true }

/** Längen-Grenzen beim Einlesen: Schlüssel sind zwei ids mit `:`; alles andere ist kaputt. */
private const val MAX_ID_LENGTH = 300

internal fun encodeSnoozes(snoozes: List<Snooze>): String =
    json.encodeToString(
        ListSerializer(SnoozeJson.serializer()),
        snoozes.map { SnoozeJson(it.key, it.taskId, it.fireAt.toEpochMilli(), it.createdAt.toEpochMilli()) },
    )

/** Unlesbarer Inhalt → leere Liste (ein verlorenes „Später“ ist harmlos). */
internal fun decodeSnoozes(raw: String): List<Snooze> = try {
    json.decodeFromString(ListSerializer(SnoozeJson.serializer()), raw)
        .filter { it.key.isNotEmpty() && it.key.length <= MAX_ID_LENGTH && it.taskId.isNotEmpty() && it.taskId.length <= MAX_ID_LENGTH }
        .map { Snooze(it.key, it.taskId, Instant.ofEpochMilli(it.fireAt), Instant.ofEpochMilli(it.createdAt)) }
} catch (e: Exception) {
    emptyList()
}

/** Merkt „Später“ für [key] vor; ein älteres „Später“ desselben Schlüssels wird ersetzt. */
fun withSnooze(snoozes: List<Snooze>, key: String, taskId: String, now: Instant): List<Snooze> =
    snoozes.filter { it.key != key } + Snooze(key, taskId, now.plus(PlanLimits.SNOOZE), now)

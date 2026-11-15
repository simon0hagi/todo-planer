package de.todoplaner.core.sync

import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/*
 * Anwenden einer Server-Antwort auf den lokalen Stand: Schritte 3 bis 6 aus docs/SYNC.md,
 * „Verhalten der Apps“. Reine Funktion ohne Datenbank, Uhr und Netz; Testfälle:
 * spec/vectors/sync-client.json. Gegenstück in TypeScript: web/src/sync (AP3).
 *
 * Gearbeitet wird auf den Rohfassungen (JSON), nicht auf den Typen aus model/Records.kt: Auch
 * ungültige Datensätze und unbekannte Arten werden gespeichert und weitergereicht.
 */

/** Lokale Fassung eines Datensatzes: vollständige Rohfassung und die Markierung „dirty“. */
data class LocalRecord(val record: JsonObject, val dirty: Boolean)

/** Lokaler Stand, soweit ihn der Abgleich braucht. [epoch] ist `null` vor der ersten Antwort. */
data class SyncState(val cursor: Long, val epoch: String?, val records: List<LocalRecord>)

/** Ein hochgeladener Datensatz: `id` und `updatedAt` zum Sendezeitpunkt (Schritt 1). */
data class SentRecord(val id: String, val updatedAt: String)

/** Erfolgreiche Antwort auf `sync` (`ok: true`), bereits geprüft (siehe [parseSyncReply]). */
data class SyncResponse(
    val epoch: String,
    val cursor: Long,
    val more: Boolean,
    val changes: List<JsonObject>,
)

/**
 * Ergebnis von [applySyncResponse]. [state] enthält die Datensätze nach `id` sortiert.
 * [restart] = neue `epoch`: Antwort wurde verworfen, der Abgleich muss sofort neu starten.
 */
data class SyncApplyResult(val state: SyncState, val restart: Boolean)

/** `id` der Rohfassung, wenn sie ein nicht leerer Text ist. */
fun recordId(raw: JsonObject): String? = stringField(raw, "id")?.takeIf { it.isNotEmpty() }

/** `updatedAt` der Rohfassung, wenn es Text ist. */
fun recordUpdatedAt(raw: JsonObject): String? = stringField(raw, "updatedAt")

private fun stringField(raw: JsonObject, name: String): String? =
    (raw[name] as? JsonPrimitive)?.takeIf { it !is JsonNull && it.isString }?.content

/**
 * Wendet [response] auf [state] an.
 *
 * [state] muss mindestens die lokalen Fassungen aller Datensätze aus [sent] und aus
 * `response.changes` enthalten (weitere stören nicht und kommen unverändert zurück). Bei einer
 * neuen `epoch` werden **alle** übergebenen Datensätze dirty; die Datenhaltung muss das dann für
 * ihren ganzen Bestand tun.
 *
 * `updatedAt` wird als Text verglichen: Im festen Format `JJJJ-MM-TTThh:mm:ss.sssZ`, das der
 * Server erzwingt, ist das gleichbedeutend mit dem zeitlichen Vergleich. Einträge in `changes`
 * ohne brauchbare `id`/`updatedAt` werden übergangen (der Server liefert solche nicht).
 */
fun applySyncResponse(state: SyncState, sent: List<SentRecord>, response: SyncResponse): SyncApplyResult {
    // Schritt 3: neue epoch (und schon eine gemerkt) → alles dirty, cursor 0, Antwort verwerfen.
    if (state.epoch != null && state.epoch != response.epoch) {
        val records = state.records.map { it.copy(dirty = true) }.sortedById()
        return SyncApplyResult(SyncState(cursor = 0, epoch = response.epoch, records = records), restart = true)
    }

    val byId = LinkedHashMap<String, LocalRecord>()
    val withoutId = ArrayList<LocalRecord>()
    for (local in state.records) {
        val id = recordId(local.record)
        if (id == null) withoutId += local else byId[id] = local
    }

    // Schritt 4: gesendete Datensätze bestätigen, wenn sie seither nicht erneut geändert wurden.
    for (s in sent) {
        val local = byId[s.id] ?: continue
        if (local.dirty && recordUpdatedAt(local.record) == s.updatedAt) byId[s.id] = local.copy(dirty = false)
    }

    // Schritt 5: Fassungen vom Server übernehmen, außer die lokale ist dirty und nicht älter.
    for (remote in response.changes) {
        val id = recordId(remote) ?: continue
        val remoteUpdatedAt = recordUpdatedAt(remote) ?: continue
        val local = byId[id]
        val takeRemote = when {
            local == null -> true
            !local.dirty -> true
            else -> {
                val localUpdatedAt = recordUpdatedAt(local.record)
                localUpdatedAt == null || remoteUpdatedAt > localUpdatedAt
            }
        }
        if (takeRemote) byId[id] = LocalRecord(remote, dirty = false)
    }

    // Schritt 6: cursor merken (epoch beim ersten Mal ebenfalls).
    val records = (byId.values + withoutId).sortedById()
    return SyncApplyResult(SyncState(cursor = response.cursor, epoch = response.epoch, records = records), restart = false)
}

/** Nach `id` wie `<` in JavaScript (UTF-16-Codeeinheiten); Datensätze ohne `id` zuerst. */
private fun List<LocalRecord>.sortedById(): List<LocalRecord> = sortedBy { recordId(it.record) ?: "" }

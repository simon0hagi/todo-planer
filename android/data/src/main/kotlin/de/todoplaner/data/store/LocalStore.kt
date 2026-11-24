package de.todoplaner.data.store

import androidx.room.withTransaction
import de.todoplaner.core.logic.ParseResult
import de.todoplaner.core.logic.formatInstant
import de.todoplaner.core.logic.mergeRecord
import de.todoplaner.core.logic.parseRecord
import de.todoplaner.core.logic.tombstoneOf
import de.todoplaner.core.model.RecordRef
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
import de.todoplaner.core.repo.SyncErrorCode
import de.todoplaner.core.logic.strictInstantOrNull
import de.todoplaner.core.sync.LocalRecord
import de.todoplaner.core.sync.SentRecord
import de.todoplaner.core.sync.SyncLimits
import de.todoplaner.core.sync.SyncPurge
import de.todoplaner.core.sync.SyncResponse
import de.todoplaner.core.sync.SyncState
import de.todoplaner.core.sync.applyPurgeResponse
import de.todoplaner.core.sync.applySyncResponse
import de.todoplaner.core.sync.isStorableRecord
import de.todoplaner.core.sync.utf8Length
import de.todoplaner.data.db.AppDatabase
import de.todoplaner.data.db.MetaEntity
import de.todoplaner.data.db.RecordDao
import de.todoplaner.data.db.RecordEntity
import de.todoplaner.data.sync.SyncStatusTracker
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.jsonPrimitive
import java.time.Instant
import java.time.format.DateTimeParseException
import java.time.temporal.ChronoUnit
import java.util.UUID

/** Gemerkte Werte des Abgleichs (docs/SYNC.md, „Verhalten der Apps“). */
internal data class SyncMeta(
    val cursor: Long = 0,
    val epoch: String? = null,
    val deviceId: String = "",
    val lastSyncAt: Instant? = null,
    val lastError: SyncErrorCode? = null,
    /** Schon angewendeter Aufräumstand des Servers (AP21), wie gesendet; `null` = keiner. */
    val purgedBefore: String? = null,
)

/** Ergebnis von [LocalStore.applySync]. */
internal data class ApplyOutcome(val restart: Boolean, val pendingCount: Int)

/**
 * Einzige Stelle, die die Datenbank ändert. Hält daneben die gültigen Datensätze im
 * Arbeitsspeicher und veröffentlicht sie als [snapshot]. Jede Änderung läuft unter [mutex]:
 * Datenbank-Transaktion und Stand im Arbeitsspeicher bleiben so in derselben Reihenfolge.
 */
internal class LocalStore(
    private val db: AppDatabase,
    private val tracker: SyncStatusTracker,
) {
    private val mutex = Mutex()
    private var loaded = false

    /** Gültige Datensätze bekannter Arten nach `id`. Alles andere liegt nur in der Datenbank. */
    private val valid = HashMap<String, Record>()
    private var meta = SyncMeta()

    private val mutableSnapshot = MutableStateFlow(DataSnapshot())
    val snapshot: StateFlow<DataSnapshot> = mutableSnapshot.asStateFlow()

    /** Liest den Bestand einmal ein; weitere Aufrufe tun nichts. */
    suspend fun load() = mutex.withLock { loadLocked() }

    private suspend fun loadLocked() {
        if (loaded) return
        var rows: List<RecordEntity> = emptyList()
        var values: Map<String, String> = emptyMap()
        var pending = 0
        db.withTransaction {
            rows = db.records().all()
            values = db.meta().all().associate { it.name to it.value }
            if (values[META_DEVICE_ID].isNullOrEmpty()) {
                val deviceId = UUID.randomUUID().toString()
                db.meta().put(listOf(MetaEntity(META_DEVICE_ID, deviceId)))
                values = values + (META_DEVICE_ID to deviceId)
            }
            pending = db.records().dirtyCount()
        }
        valid.clear()
        for (row in rows) parseValid(row.json)?.let { valid[row.id] = it }
        meta = SyncMeta(
            cursor = values[META_CURSOR]?.toLongOrNull()?.takeIf { it >= 0 } ?: 0,
            epoch = values[META_EPOCH]?.takeIf { it.isNotEmpty() },
            deviceId = values.getValue(META_DEVICE_ID),
            lastSyncAt = values[META_LAST_SYNC_AT]?.let(::parseInstantOrNull),
            lastError = values[META_LAST_ERROR]?.let { name -> SyncErrorCode.entries.firstOrNull { it.name == name } },
            purgedBefore = values[META_PURGED_BEFORE]?.takeIf { strictInstantOrNull(it) != null },
        )
        loaded = true
        publish()
        tracker.setPending(pending)
        tracker.setResult(meta.lastSyncAt, meta.lastError)
        tracker.setPurgedBefore(strictInstantOrNull(meta.purgedBefore))
    }

    suspend fun meta(): SyncMeta = mutex.withLock {
        loadLocked()
        meta
    }

    /**
     * Speichert lokale Änderungen (Vertrag: `Repository.write`). Alle oder keiner; bei einem
     * Datensatz, den der Server nie annähme oder der das Schema verletzt, wird nichts gespeichert
     * und [IllegalArgumentException] geworfen.
     */
    suspend fun write(records: List<Record>, now: Instant) {
        if (records.isEmpty()) return
        mutex.withLock {
            loadLocked()
            val nowMs = now.truncatedTo(ChronoUnit.MILLIS)
            val written = LinkedHashMap<String, Pair<RecordEntity, Record>>()
            var pending = 0
            db.withTransaction {
                written.clear()
                val stored = loadByIds(db.records(), records.map { it.id }.distinct())
                for (record in records) {
                    val previous = written[record.id]?.first ?: stored[record.id]
                    val previousAt = previous?.updatedAt?.let(::parseInstantOrNull)
                    val updatedAt =
                        if (previousAt != null && !nowMs.isAfter(previousAt)) previousAt.plusMillis(1) else nowMs
                    val merged = mergeRecord(previous?.let { parseObjectOrNull(it.json) }, record)
                    val raw = JsonObject(merged + ("updatedAt" to JsonPrimitive(formatInstant(updatedAt))))
                    val json = raw.toString()
                    require(record.id.length in 1..SyncLimits.MAX_ID_LENGTH) { "record id must have 1 to 64 characters" }
                    require(utf8Length(json) <= SyncLimits.MAX_RECORD_BYTES) { "record is larger than 32 KiB" }
                    val parsed = (parseRecord(raw) as? ParseResult.Valid)?.record
                    require(parsed != null) { "record of type ${record.type} violates the schema" }
                    written[record.id] = toEntity(raw, json, dirty = true) to parsed
                }
                db.records().upsert(written.values.map { it.first })
                pending = db.records().dirtyCount()
            }
            for ((id, pair) in written) valid[id] = pair.second
            publish()
            tracker.setPending(pending)
        }
    }

    /**
     * „Endgültig löschen“ (Vertrag: `Repository.writeTombstones`): ersetzt die Rohfassung jedes
     * genannten, gelöschten Datensatzes durch den Grabstein, ohne [mergeRecord]. Alle oder keiner;
     * unbekannte ids werden übergangen, ein nicht gelöschter Datensatz → [IllegalArgumentException].
     */
    suspend fun writeTombstones(refs: List<RecordRef>, now: Instant) {
        if (refs.isEmpty()) return
        mutex.withLock {
            loadLocked()
            val nowMs = now.truncatedTo(ChronoUnit.MILLIS)
            // Schlüssel ist allein die id (SYNC.md); doppelte Angaben zählen einmal.
            val unique = refs.associateBy { it.id }.values.toList()
            val written = ArrayList<RecordEntity>()
            var pending = 0
            db.withTransaction {
                written.clear()
                val stored = loadByIds(db.records(), unique.map { it.id })
                for (ref in unique) {
                    val previous = stored[ref.id] ?: continue
                    val previousAt = parseInstantOrNull(previous.updatedAt)
                    val updatedAt =
                        if (previousAt != null && !nowMs.isAfter(previousAt)) previousAt.plusMillis(1) else nowMs
                    // Ersetzen, nicht zusammenführen: ohne Inhalt und ohne unbekannte Felder.
                    val tombstone = tombstoneOf(parseObjectOrNull(previous.json), ref.type, ref.id, updatedAt)
                    require(tombstone != null) { "only deleted records can become tombstones" }
                    written += toEntity(tombstone, tombstone.toString(), dirty = true)
                }
                if (written.isNotEmpty()) db.records().upsert(written)
                pending = db.records().dirtyCount()
            }
            if (written.isEmpty()) return@withLock
            for (entity in written) valid.remove(entity.id)
            publish()
            tracker.setPending(pending)
        }
    }

    /** Schritt 1: die nächsten noch nicht hochgeladenen Datensätze, älteste Änderung zuerst. */
    suspend fun dirtyBatch(limit: Int): List<RecordEntity> = mutex.withLock {
        loadLocked()
        db.records().dirty(limit)
    }

    /**
     * Schritte 3–6 in einer Transaktion: Antwort über [applySyncResponse] auf die betroffenen
     * Datensätze anwenden und `cursor`/`epoch` merken. Bei Erfolg (kein Neustart) wird auch
     * [syncedAt] als letzter erfolgreicher Abgleich gemerkt und der letzte Fehler gelöscht.
     *
     * [sentCursor]/[sentEpoch]/[sentPurgedBefore] sind die Werte, mit denen die Anfrage gebaut
     * wurde. Stimmen sie nicht mehr mit dem gemerkten Stand überein (neu gekoppelt, zurückgesetzt),
     * passt die Antwort nicht mehr dazu: Sie wird verworfen und `null` geliefert.
     */
    suspend fun applySync(
        sent: List<SentRecord>,
        response: SyncResponse,
        syncedAt: Instant,
        sentCursor: Long,
        sentEpoch: String?,
        sentPurgedBefore: String? = meta.purgedBefore,
    ): ApplyOutcome? =
        mutex.withLock {
            loadLocked()
            if (meta.cursor != sentCursor || meta.epoch != sentEpoch || meta.purgedBefore != sentPurgedBefore) {
                return@withLock null
            }
            val changed = ArrayList<RecordEntity>()
            var newMeta = meta
            var restart = false
            var pending = 0
            db.withTransaction {
                changed.clear()
                val ids = (sent.map { it.id } + response.changes.mapNotNull { (it["id"] as? JsonPrimitive)?.content }).distinct()
                val before = loadByIds(db.records(), ids)
                val locals = before.values.mapNotNull { row ->
                    // Eine nicht lesbare Rohfassung kann nicht entstehen (wir schreiben sie selbst);
                    // falls doch, gilt der Datensatz als nicht vorhanden und die Serverfassung gewinnt.
                    parseObjectOrNull(row.json)?.let { LocalRecord(it, row.dirty) }
                }
                val result = applySyncResponse(SyncState(meta.cursor, meta.epoch, locals, meta.purgedBefore), sent, response)
                restart = result.restart
                if (restart) {
                    // Neue epoch: alles erneut hochladen, der Aufräumstand gilt nicht mehr.
                    db.records().markAllDirty()
                    newMeta = meta.copy(cursor = 0, epoch = result.state.epoch, purgedBefore = null)
                } else {
                    for (local in result.state.records) {
                        if (!isStorableRecord(local.record)) continue
                        val entity = toEntity(local.record, local.record.toString(), local.dirty)
                        if (entity != before[entity.id]) changed += entity
                    }
                    db.records().upsert(changed)
                    newMeta = meta.copy(
                        cursor = result.state.cursor,
                        epoch = result.state.epoch,
                        lastSyncAt = syncedAt.truncatedTo(ChronoUnit.MILLIS),
                        lastError = null,
                    )
                }
                writeMeta(newMeta)
                pending = db.records().dirtyCount()
            }
            meta = newMeta
            if (changed.isNotEmpty()) {
                for (entity in changed) {
                    val record = parseValid(entity.json)
                    if (record != null) valid[entity.id] = record else valid.remove(entity.id)
                }
                publish()
            }
            tracker.setPending(pending)
            tracker.setResult(meta.lastSyncAt, meta.lastError)
            tracker.setPurgedBefore(strictInstantOrNull(meta.purgedBefore))
            ApplyOutcome(restart, pending)
        }

    /**
     * Reaktion auf `purge` (SYNC.md „Aufräumen“), alles in **einer** Transaktion: über
     * [applyPurgeResponse] auf den Rohfassungen aller lokalen Datensätze die betroffenen
     * entfernen (bei kleinerem `cursor` alles nicht dirty) und `cursor`, `epoch`, `purgedBefore`
     * merken. Danach muss der Abgleich sofort neu starten ([ApplyOutcome.restart] ist immer wahr).
     * Kein Fehler: `lastError` und `lastSyncAt` bleiben. `null` wie bei [applySync].
     */
    suspend fun applyPurge(
        purge: SyncPurge,
        sentCursor: Long,
        sentEpoch: String?,
        sentPurgedBefore: String?,
    ): ApplyOutcome? =
        mutex.withLock {
            loadLocked()
            if (meta.cursor != sentCursor || meta.epoch != sentEpoch || meta.purgedBefore != sentPurgedBefore) {
                return@withLock null
            }
            var newMeta = meta
            var removed: List<String> = emptyList()
            var pending = 0
            db.withTransaction {
                val rows = db.records().all()
                val locals = rows.map { row ->
                    // Unlesbares wird zum bloßen Stempel: purgeSet entfernt es nie.
                    val raw = parseObjectOrNull(row.json)
                        ?: JsonObject(mapOf("id" to JsonPrimitive(row.id), "updatedAt" to JsonPrimitive(row.updatedAt)))
                    LocalRecord(raw, row.dirty)
                }
                val result = applyPurgeResponse(SyncState(meta.cursor, meta.epoch, locals, meta.purgedBefore), purge)
                if (result.newEpoch) {
                    db.records().markAllDirty()
                    newMeta = meta.copy(cursor = 0, epoch = result.state.epoch, purgedBefore = null)
                    removed = emptyList()
                } else {
                    removed = result.removed
                    removed.chunked(RecordDao.MAX_IDS_PER_QUERY).forEach { db.records().deleteByIds(it) }
                    newMeta = meta.copy(
                        cursor = result.state.cursor,
                        epoch = result.state.epoch,
                        purgedBefore = result.state.purgedBefore,
                    )
                }
                writeMeta(newMeta)
                pending = db.records().dirtyCount()
            }
            meta = newMeta
            if (removed.isNotEmpty()) {
                removed.forEach { valid.remove(it) }
                publish()
            }
            tracker.setPending(pending)
            tracker.setPurgedBefore(strictInstantOrNull(meta.purgedBefore))
            ApplyOutcome(restart = true, pendingCount = pending)
        }

    /** Merkt den letzten Fehler (`null` löscht ihn). */
    suspend fun setLastError(error: SyncErrorCode?) = mutex.withLock {
        loadLocked()
        if (meta.lastError == error) return@withLock
        val newMeta = meta.copy(lastError = error)
        db.withTransaction { writeMeta(newMeta) }
        meta = newMeta
        tracker.setResult(meta.lastSyncAt, meta.lastError)
    }

    /**
     * Nach erfolgreicher Kopplung: Gehört [epoch] zu einem anderen Datenbestand als dem zuletzt
     * abgeglichenen, beginnt der Abgleich von vorn (`cursor = 0`, alles hochladen). Der letzte
     * Fehler ist damit erledigt.
     */
    suspend fun onPaired(epoch: String) = mutex.withLock {
        loadLocked()
        val reset = meta.epoch != null && meta.epoch != epoch
        val newMeta = meta.copy(
            epoch = epoch,
            cursor = if (reset) 0 else meta.cursor,
            lastError = null,
            // Anderer Datenbestand: dessen Aufräumstand ist unbekannt.
            purgedBefore = if (reset) null else meta.purgedBefore,
        )
        var pending = 0
        db.withTransaction {
            if (reset) db.records().markAllDirty()
            writeMeta(newMeta)
            pending = db.records().dirtyCount()
        }
        meta = newMeta
        tracker.setPending(pending)
        tracker.setResult(meta.lastSyncAt, meta.lastError)
        tracker.setPurgedBefore(strictInstantOrNull(meta.purgedBefore))
    }

    private suspend fun writeMeta(m: SyncMeta) {
        val dao = db.meta()
        dao.put(
            listOfNotNull(
                MetaEntity(META_CURSOR, m.cursor.toString()),
                MetaEntity(META_DEVICE_ID, m.deviceId),
                m.epoch?.let { MetaEntity(META_EPOCH, it) },
                m.lastSyncAt?.let { MetaEntity(META_LAST_SYNC_AT, formatInstant(it)) },
                m.lastError?.let { MetaEntity(META_LAST_ERROR, it.name) },
                m.purgedBefore?.let { MetaEntity(META_PURGED_BEFORE, it) },
            ),
        )
        if (m.purgedBefore == null) dao.delete(META_PURGED_BEFORE)
        if (m.epoch == null) dao.delete(META_EPOCH)
        if (m.lastSyncAt == null) dao.delete(META_LAST_SYNC_AT)
        if (m.lastError == null) dao.delete(META_LAST_ERROR)
    }

    private fun publish() {
        val all = valid.values.sortedBy { it.id }
        mutableSnapshot.value = DataSnapshot(
            projects = all.filterIsInstance<Project>(),
            sections = all.filterIsInstance<Section>(),
            tasks = all.filterIsInstance<Task>(),
            labels = all.filterIsInstance<Label>(),
            reminders = all.filterIsInstance<Reminder>(),
            timeBlocks = all.filterIsInstance<TimeBlock>(),
            completions = all.filterIsInstance<Completion>(),
            filters = all.filterIsInstance<Filter>(),
            templates = all.filterIsInstance<Template>(),
            settings = all.filterIsInstance<Settings>().firstOrNull(),
        )
    }

    private companion object {
        const val META_CURSOR = "cursor"
        const val META_EPOCH = "epoch"
        const val META_DEVICE_ID = "deviceId"
        const val META_LAST_SYNC_AT = "lastSyncAt"
        const val META_LAST_ERROR = "lastError"
        const val META_PURGED_BEFORE = "purgedBefore"

        suspend fun loadByIds(dao: RecordDao, ids: List<String>): Map<String, RecordEntity> =
            ids.chunked(RecordDao.MAX_IDS_PER_QUERY).flatMap { dao.byIds(it) }.associateBy { it.id }

        /** Spalten aus der Rohfassung; [raw] muss [isStorableRecord] erfüllen. */
        fun toEntity(raw: JsonObject, json: String, dirty: Boolean) = RecordEntity(
            id = raw.getValue("id").jsonPrimitive.content,
            type = raw.getValue("type").jsonPrimitive.content,
            updatedAt = raw.getValue("updatedAt").jsonPrimitive.content,
            deleted = raw.getValue("deleted").jsonPrimitive.boolean,
            dirty = dirty,
            json = json,
        )

        fun parseObjectOrNull(json: String): JsonObject? = try {
            Json.parseToJsonElement(json) as? JsonObject
        } catch (e: SerializationException) {
            null
        }

        fun parseValid(json: String): Record? =
            parseObjectOrNull(json)?.let { (parseRecord(it) as? ParseResult.Valid)?.record }

        fun parseInstantOrNull(text: String): Instant? = try {
            Instant.parse(text)
        } catch (e: DateTimeParseException) {
            null
        }
    }
}

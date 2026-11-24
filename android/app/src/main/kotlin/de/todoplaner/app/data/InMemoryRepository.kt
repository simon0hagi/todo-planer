package de.todoplaner.app.data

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
import de.todoplaner.core.logic.ParseResult
import de.todoplaner.core.logic.encodeRecord
import de.todoplaner.core.logic.parseRecord
import de.todoplaner.core.logic.tombstoneOf
import de.todoplaner.core.model.RecordRef
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonPrimitive
import de.todoplaner.core.repo.Repository
import de.todoplaner.core.sync.SyncLimits
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.time.Instant
import java.time.temporal.ChronoUnit

/**
 * [Repository] im Arbeitsspeicher für Tests und Vorschau. Die App selbst nutzt Room + Abgleich
 * aus `:data` (siehe `DataAppContainer`).
 *
 * - `updatedAt` = jetzt, mindestens 1 ms nach der gespeicherten Fassung.
 * - Ein [write] wird ganz oder gar nicht übernommen und erscheint in [snapshot] als ein Schritt.
 * - Ungültige (`parseRecord`) oder als JSON über 32 KiB große Datensätze: nichts wird
 *   geschrieben, [IllegalArgumentException].
 * - Unbekannte Felder gibt es hier nicht (es wird nichts aus JSON gelesen).
 * - Geschriebene Datensätze gelten als „noch nicht hochgeladen“ ([pendingCount]).
 */
class InMemoryRepository(
    private val clock: () -> Instant = Instant::now,
    private val onWritten: () -> Unit = {},
) : Repository {

    private val mutex = Mutex()
    private val state = MutableStateFlow(DataSnapshot())
    override val snapshot: StateFlow<DataSnapshot> = state.asStateFlow()

    private val pending = MutableStateFlow<Set<RecordKey>>(emptySet())
    private val pendingCountFlow = MutableStateFlow(0)

    /** Anzahl Datensätze, die seit dem Start geschrieben und (mangels Abgleich) nie hochgeladen wurden. */
    val pendingCount: StateFlow<Int> = pendingCountFlow.asStateFlow()

    override suspend fun write(records: List<Record>) {
        if (records.isEmpty()) return
        mutex.withLock {
            val keys = records.map { RecordKey(it.type, it.id) }
            require(keys.toSet().size == keys.size) { "A record appears more than once in one write" }

            val current = state.value
            val now = clock().truncatedTo(ChronoUnit.MILLIS)
            val stamped = records.map { record ->
                val previous = findStored(current, record)?.updatedAt
                withUpdatedAt(record, nextUpdatedAt(previous, now)).also(::requireStorable)
            }
            // Erst vollständig berechnen, dann in einem Schritt veröffentlichen (atomar).
            val next = stamped.fold(current, ::upsert)
            state.value = next
            pending.value = pending.value + keys
            pendingCountFlow.value = pending.value.size
        }
        onWritten()
    }

    private val tombstoneMap = MutableStateFlow<Map<String, JsonObject>>(emptyMap())

    /** Geschriebene Grabsteine nach id (nur für Tests; sie fehlen in [snapshot]). */
    val tombstones: StateFlow<Map<String, JsonObject>> = tombstoneMap.asStateFlow()

    override suspend fun writeTombstones(refs: List<RecordRef>) {
        if (refs.isEmpty()) return
        mutex.withLock {
            val current = state.value
            val now = clock().truncatedTo(ChronoUnit.MILLIS)
            val stones = LinkedHashMap<String, JsonObject>()
            var next = current
            for (ref in refs.associateBy { it.id }.values) {
                val stored = findById(current, ref.id)
                val oldStone = tombstoneMap.value[ref.id]
                val raw = stored?.let(::encodeRecord) ?: oldStone ?: continue
                val previous = stored?.updatedAt
                    ?: oldStone?.get("updatedAt")?.jsonPrimitive?.content?.let(Instant::parse)
                val stone = tombstoneOf(raw, ref.type, ref.id, nextUpdatedAt(previous, now))
                require(stone != null) { "only deleted records can become tombstones" }
                stones[ref.id] = stone
                if (stored != null) next = remove(next, stored)
            }
            if (stones.isEmpty()) return@withLock
            state.value = next
            tombstoneMap.value = tombstoneMap.value + stones
            pending.value = pending.value + refs.filter { it.id in stones }.map { RecordKey(it.type, it.id) }
            pendingCountFlow.value = pending.value.size
        }
        onWritten()
    }

    private data class RecordKey(val type: String, val id: String)

    companion object {
        /** Gleiche Regeln wie die Datenhaltung in `:data`: id 1–64 Zeichen, Schema erfüllt, höchstens 32 KiB. */
        internal fun requireStorable(record: Record) {
            require(record.id.length in 1..SyncLimits.MAX_ID_LENGTH) { "record id must have 1 to 64 characters" }
            require(recordJsonBytes(record) <= SyncLimits.MAX_RECORD_BYTES) { "record is larger than 32 KiB" }
            require(parseRecord(encodeRecord(record)) is ParseResult.Valid) { "record of type ${record.type} violates the schema" }
        }

        /** Größe des Datensatzes als JSON in UTF-8-Bytes (maßgeblich für die 32-KiB-Grenze). */
        fun recordJsonBytes(record: Record): Int = encodeRecord(record).toString().toByteArray(Charsets.UTF_8).size

        /** Jetzt, mindestens aber 1 ms nach [previous]. */
        fun nextUpdatedAt(previous: Instant?, now: Instant): Instant {
            if (previous == null) return now
            val minimum = previous.plusMillis(1)
            return if (now.isBefore(minimum)) minimum else now
        }

        internal fun findStored(data: DataSnapshot, record: Record): Record? = when (record) {
            is Project -> data.projects.firstOrNull { it.id == record.id }
            is Section -> data.sections.firstOrNull { it.id == record.id }
            is Task -> data.tasks.firstOrNull { it.id == record.id }
            is Label -> data.labels.firstOrNull { it.id == record.id }
            is Reminder -> data.reminders.firstOrNull { it.id == record.id }
            is TimeBlock -> data.timeBlocks.firstOrNull { it.id == record.id }
            is Completion -> data.completions.firstOrNull { it.id == record.id }
            is Filter -> data.filters.firstOrNull { it.id == record.id }
            is Template -> data.templates.firstOrNull { it.id == record.id }
            is Settings -> data.settings
        }

        internal fun withUpdatedAt(record: Record, updatedAt: Instant): Record = when (record) {
            is Project -> record.copy(updatedAt = updatedAt)
            is Section -> record.copy(updatedAt = updatedAt)
            is Task -> record.copy(updatedAt = updatedAt)
            is Label -> record.copy(updatedAt = updatedAt)
            is Reminder -> record.copy(updatedAt = updatedAt)
            is TimeBlock -> record.copy(updatedAt = updatedAt)
            is Completion -> record.copy(updatedAt = updatedAt)
            is Filter -> record.copy(updatedAt = updatedAt)
            is Template -> record.copy(updatedAt = updatedAt)
            is Settings -> record.copy(updatedAt = updatedAt)
        }

        private fun <T : Record> List<T>.replaceOrAdd(record: T): List<T> {
            val index = indexOfFirst { it.id == record.id }
            return if (index < 0) this + record else toMutableList().also { it[index] = record }
        }

        /** Erste Fundstelle der id in irgendeiner Art (Schlüssel ist allein die id). */
        internal fun findById(data: DataSnapshot, id: String): Record? =
            (data.projects + data.sections + data.tasks + data.labels + data.reminders + data.timeBlocks +
                data.completions + data.filters + data.templates + listOfNotNull(data.settings))
                .firstOrNull { it.id == id }

        internal fun remove(data: DataSnapshot, record: Record): DataSnapshot = when (record) {
            is Project -> data.copy(projects = data.projects.filterNot { it.id == record.id })
            is Section -> data.copy(sections = data.sections.filterNot { it.id == record.id })
            is Task -> data.copy(tasks = data.tasks.filterNot { it.id == record.id })
            is Label -> data.copy(labels = data.labels.filterNot { it.id == record.id })
            is Reminder -> data.copy(reminders = data.reminders.filterNot { it.id == record.id })
            is TimeBlock -> data.copy(timeBlocks = data.timeBlocks.filterNot { it.id == record.id })
            is Completion -> data.copy(completions = data.completions.filterNot { it.id == record.id })
            is Filter -> data.copy(filters = data.filters.filterNot { it.id == record.id })
            is Template -> data.copy(templates = data.templates.filterNot { it.id == record.id })
            is Settings -> data.copy(settings = null)
        }

        internal fun upsert(data: DataSnapshot, record: Record): DataSnapshot = when (record) {
            is Project -> data.copy(projects = data.projects.replaceOrAdd(record))
            is Section -> data.copy(sections = data.sections.replaceOrAdd(record))
            is Task -> data.copy(tasks = data.tasks.replaceOrAdd(record))
            is Label -> data.copy(labels = data.labels.replaceOrAdd(record))
            is Reminder -> data.copy(reminders = data.reminders.replaceOrAdd(record))
            is TimeBlock -> data.copy(timeBlocks = data.timeBlocks.replaceOrAdd(record))
            is Completion -> data.copy(completions = data.completions.replaceOrAdd(record))
            is Filter -> data.copy(filters = data.filters.replaceOrAdd(record))
            is Template -> data.copy(templates = data.templates.replaceOrAdd(record))
            is Settings -> data.copy(settings = record)
        }
    }
}

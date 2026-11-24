package de.todoplaner.data

import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.model.Record
import de.todoplaner.core.model.RecordRef
import de.todoplaner.core.repo.Repository
import de.todoplaner.core.repo.SyncControl
import de.todoplaner.data.db.AppDatabase
import de.todoplaner.data.secret.PairingStore
import de.todoplaner.data.store.LocalStore
import de.todoplaner.data.sync.SyncControlImpl
import de.todoplaner.data.sync.SyncEngine
import de.todoplaner.data.sync.SyncOutcome
import de.todoplaner.data.sync.SyncScheduler
import de.todoplaner.data.sync.SyncStatusTracker
import de.todoplaner.data.sync.SyncTiming
import de.todoplaner.data.sync.SyncTransport
import de.todoplaner.data.sync.UploadLimits
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.StateFlow
import java.time.Instant

/** [Repository] über [LocalStore]: schreibt lokal und stößt danach den Abgleich an. */
internal class RoomRepository(
    private val store: LocalStore,
    private val scheduler: SyncScheduler,
    private val clock: () -> Instant,
) : Repository {
    override val snapshot: StateFlow<DataSnapshot> = store.snapshot

    override suspend fun write(records: List<Record>) {
        if (records.isEmpty()) return
        store.write(records, clock())
        scheduler.onLocalChange()
    }

    override suspend fun writeTombstones(refs: List<RecordRef>) {
        if (refs.isEmpty()) return
        store.writeTombstones(refs, clock())
        scheduler.onLocalChange()
    }
}

/**
 * Verdrahtung von Datenhaltung und Abgleich ohne Android-Dienste (Lebenszyklus, Netzstatus,
 * WorkManager); die hängt [DataModule] an. Tests bauen hiermit ein „Gerät“ aus einer Datenbank,
 * einer Schlüsselablage und einem Transport.
 */
internal class DataGraph(
    db: AppDatabase,
    pairingStore: PairingStore,
    transport: SyncTransport,
    scope: CoroutineScope,
    clock: () -> Instant = Instant::now,
    timing: SyncTiming = SyncTiming(),
    limits: UploadLimits = UploadLimits(),
) {
    private val tracker = SyncStatusTracker()
    val store = LocalStore(db, tracker)
    val engine = SyncEngine(store, pairingStore, transport, tracker, clock, limits)
    val scheduler = SyncScheduler(scope, timing) { engine.sync() }
    private val control = SyncControlImpl(store, pairingStore, engine, scheduler, tracker)

    val repository: Repository = RoomRepository(store, scheduler, clock)
    val syncControl: SyncControl = control

    /** Bestand und Kopplungszustand einlesen. Vorher ist [Repository.snapshot] leer. */
    suspend fun load() {
        store.load()
        control.restore()
    }

    /** Ein Abgleich außerhalb des Planers (Hintergrund-Arbeit, Tests). */
    suspend fun syncNow(): SyncOutcome = engine.sync()
}

package de.todoplaner.data.sync

import de.todoplaner.core.repo.SyncErrorCode
import de.todoplaner.core.sync.PingReply
import de.todoplaner.core.sync.SentRecord
import de.todoplaner.core.sync.SyncLimits
import de.todoplaner.core.sync.SyncReply
import de.todoplaner.core.sync.buildPingRequest
import de.todoplaner.core.sync.buildSyncRequest
import de.todoplaner.core.sync.parsePingReply
import de.todoplaner.core.sync.parseSyncReply
import de.todoplaner.core.sync.uploadBatchSize
import de.todoplaner.data.secret.PairingStore
import de.todoplaner.data.store.LocalStore
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.time.Instant

/** Ergebnis eines Abgleichs. */
sealed interface SyncOutcome {
    /** Alles hochgeladen und abgeholt. */
    data object Success : SyncOutcome

    /** Nicht gekoppelt: nichts getan. */
    data object Unpaired : SyncOutcome

    /** Der Server hat den Schlüssel abgelehnt; bis zur neuen Kopplung wird nicht mehr gesendet. */
    data object Halted : SyncOutcome

    data class Failed(val error: SyncErrorCode) : SyncOutcome
}

/** Grenzen für eine Anfrage; in Tests verkleinerbar. */
data class UploadLimits(
    val maxChanges: Int = SyncLimits.MAX_CHANGES,
    val maxBodyBytes: Int = SyncLimits.MAX_BODY_BYTES,
)

/**
 * Der Abgleich nach docs/SYNC.md, „Verhalten der Apps“. Wann abgeglichen wird, entscheidet
 * [SyncScheduler]; hier steht nur, was ein Abgleich tut. [mutex] sorgt dafür, dass nie zwei
 * Abgleiche gleichzeitig laufen, egal wer sie anstößt (Planer, Hintergrund-Arbeit).
 */
internal class SyncEngine(
    private val store: LocalStore,
    private val pairingStore: PairingStore,
    private val transport: SyncTransport,
    private val tracker: SyncStatusTracker,
    private val clock: () -> Instant,
    private val limits: UploadLimits = UploadLimits(),
) {
    private val mutex = Mutex()

    /** Gleicht ab, bis nichts mehr hochzuladen und abzuholen ist, oder bis zum ersten Fehler. */
    suspend fun sync(): SyncOutcome = mutex.withLock {
        val pairing = pairingStore.load() ?: return@withLock SyncOutcome.Unpaired
        if (store.meta().lastError == SyncErrorCode.AUTH) return@withLock SyncOutcome.Halted
        tracker.setSyncing(true)
        try {
            runRounds(pairing.url, pairing.key)
        } finally {
            tracker.setSyncing(false)
        }
    }

    private suspend fun runRounds(url: String, key: String): SyncOutcome {
        repeat(MAX_ROUNDS) {
            val meta = store.meta()
            // Schritt 1: auswählen und merken, was gesendet wird.
            val candidates = store.dirtyBatch(limits.maxChanges)
            val count = uploadBatchSize(
                candidates.map { it.json }, key, meta.deviceId, meta.cursor, limits.maxChanges, limits.maxBodyBytes,
                meta.purgedBefore,
            )
            val batch = candidates.take(count)
            val sent = batch.map { SentRecord(it.id, it.updatedAt) }

            // Schritt 2: Aufruf. Bei Fehlern bleibt der lokale Stand unverändert.
            val text = try {
                transport.post(url, buildSyncRequest(key, meta.deviceId, meta.cursor, batch.map { it.json }, meta.purgedBefore))
            } catch (e: SyncTransportException) {
                return fail(e.code)
            }
            val response = when (val reply = parseSyncReply(text)) {
                is SyncReply.Ok -> reply.response
                is SyncReply.Purge -> {
                    // Aufräumstand nachholen (eine Transaktion) und sofort erneut abgleichen, ohne
                    // Wartezeit und ohne Zählung als Fehler (SYNC.md „Aufräumen“).
                    store.applyPurge(reply.purge, meta.cursor, meta.epoch, meta.purgedBefore)
                    return@repeat
                }
                is SyncReply.Failed -> return fail(reply.error)
                // Kein JSON (Fehler- oder Anmeldeseite, falsche Adresse) zählt wie „nicht erreichbar“.
                SyncReply.NotJson -> return fail(SyncErrorCode.NETWORK)
                SyncReply.Malformed -> return fail(SyncErrorCode.SERVER)
            }

            // Schritte 3–6 in einer Transaktion; Schritt 7: weiter, solange etwas offen ist.
            // Hat sich der Stand seit dem Senden geändert, wird die Antwort verworfen (null).
            val outcome = store.applySync(sent, response, clock(), meta.cursor, meta.epoch, meta.purgedBefore) ?: return@repeat
            if (!outcome.restart && !response.more && outcome.pendingCount == 0) return SyncOutcome.Success
        }
        // Sollte nie erreicht werden; schützt vor einer Endlosschleife bei einem fehlerhaften Server.
        return fail(SyncErrorCode.SERVER)
    }

    private suspend fun fail(error: SyncErrorCode): SyncOutcome {
        store.setLastError(error)
        return SyncOutcome.Failed(error)
    }

    /** Prüft Adresse und Schlüssel per `ping`; bei Erfolg die `epoch` des Servers. */
    suspend fun ping(url: String, key: String): PingReply {
        val text = try {
            transport.post(url, buildPingRequest(key, store.meta().deviceId))
        } catch (e: SyncTransportException) {
            return PingReply.Failed(e.code)
        }
        return parsePingReply(text)
    }

    /** Führt [block] aus, während kein Abgleich läuft (Kopplung ändern). */
    suspend fun <T> exclusive(block: suspend () -> T): T = mutex.withLock { block() }

    private companion object {
        /** Obergrenze für Runden eines Abgleichs (1000 Runden = 200 000 Uploads bzw. 500 000 Abrufe). */
        const val MAX_ROUNDS = 1000
    }
}

package de.todoplaner.data.sync

import de.todoplaner.core.repo.SyncErrorCode
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** Wartezeiten aus docs/SYNC.md („Auslöser“), in Millisekunden. */
data class SyncTiming(
    /** So lange nach der ersten lokalen Änderung wird gesammelt. */
    val changeDelayMs: Long = 2_000,
    /** Abstand der Abgleiche, solange die App im Vordergrund ist. */
    val foregroundPeriodMs: Long = 30_000,
    /** Wartezeit nach dem 1., 2., 3. … Fehler in Folge; der letzte Wert gilt für alle weiteren. */
    val backoffMs: List<Long> = listOf(5_000, 15_000, 60_000, 300_000),
)

/**
 * Entscheidet, **wann** abgeglichen wird. Der Abgleich selbst ist [runSync].
 *
 * - [requestNow] (Aufruf der Oberfläche, neue Kopplung) und [onForeground]: sofort.
 * - [onLocalChange]: [SyncTiming.changeDelayMs] nach der ersten Änderung, weitere Änderungen in
 *   dieser Zeit werden mitgenommen.
 * - im Vordergrund alle [SyncTiming.foregroundPeriodMs]; [onNetworkAvailable]: sofort.
 * - Nach einem vorübergehenden Fehler (`NETWORK`, `BUSY`, `SERVER`) wird nach wachsender Wartezeit
 *   erneut versucht. Solange gewartet wird, lösen lokale Änderungen und der 30-s-Takt nichts aus
 *   (sonst wäre die Wartezeit wirkungslos); „sofort“-Auslöser gehen vor.
 * - Nach einem Fehler, den Wiederholen nicht behebt (`AUTH`, `VERSION`, `BAD_REQUEST`), ruht alles
 *   Selbsttätige. Erst [requestNow], [onForeground] oder eine neue lokale Änderung versuchen es
 *   wieder; bei `AUTH` sendet der Abgleich auch dann nichts, bis neu gekoppelt ist.
 *
 * Es läuft nie mehr als ein [runSync] gleichzeitig; ein Auslöser während eines laufenden
 * Abgleichs führt zu genau einem weiteren direkt danach.
 */
internal class SyncScheduler(
    private val scope: CoroutineScope,
    private val timing: SyncTiming = SyncTiming(),
    private val runSync: suspend () -> SyncOutcome,
) {
    private val lock = Any()
    private var running = false
    private var rerun = false
    private var failures = 0
    private var stalled = false
    private var retryJob: Job? = null
    private var changeJob: Job? = null
    private var tickerJob: Job? = null

    /** Abgleich jetzt (kehrt sofort zurück). */
    fun requestNow() = start()

    fun onLocalChange() {
        synchronized(lock) {
            if (retryJob != null || changeJob != null) return
            changeJob = scope.launch {
                delay(timing.changeDelayMs)
                synchronized(lock) { changeJob = null }
                start()
            }
        }
    }

    fun onForeground() {
        synchronized(lock) {
            // Schon im Vordergrund: doppelte Meldung, nichts zu tun.
            if (tickerJob != null) return
            tickerJob = scope.launch {
                while (true) {
                    delay(timing.foregroundPeriodMs)
                    if (synchronized(lock) { !stalled && retryJob == null }) start()
                }
            }
        }
        start()
    }

    fun onBackground() {
        synchronized(lock) {
            tickerJob?.cancel()
            tickerJob = null
        }
    }

    fun onNetworkAvailable() {
        if (synchronized(lock) { stalled }) return
        start()
    }

    private fun start() {
        synchronized(lock) {
            if (running) {
                rerun = true
                return
            }
            running = true
            rerun = false
            retryJob?.cancel()
            retryJob = null
            changeJob?.cancel()
            changeJob = null
        }
        scope.launch { runLoop() }
    }

    private suspend fun runLoop() {
        while (true) {
            val outcome = try {
                runSync()
            } catch (e: CancellationException) {
                synchronized(lock) { running = false }
                throw e
            } catch (e: Exception) {
                // Unerwarteter Fehler (z. B. Datenbank): wie ein vorübergehender Fehler behandeln.
                SyncOutcome.Failed(SyncErrorCode.SERVER)
            }
            val again = synchronized(lock) {
                when (outcome) {
                    SyncOutcome.Success, SyncOutcome.Unpaired -> {
                        failures = 0
                        stalled = false
                    }
                    SyncOutcome.Halted -> {
                        failures = 0
                        stalled = true
                    }
                    is SyncOutcome.Failed -> if (isTransient(outcome.error)) {
                        stalled = false
                        failures++
                        val wait = timing.backoffMs[minOf(failures, timing.backoffMs.size) - 1]
                        retryJob = scope.launch {
                            delay(wait)
                            synchronized(lock) { retryJob = null }
                            start()
                        }
                    } else {
                        failures = 0
                        stalled = true
                    }
                }
                val repeat = rerun && outcome == SyncOutcome.Success
                rerun = false
                if (!repeat) running = false
                repeat
            }
            if (!again) return
        }
    }

    private fun isTransient(error: SyncErrorCode) =
        error == SyncErrorCode.NETWORK || error == SyncErrorCode.BUSY || error == SyncErrorCode.SERVER
}

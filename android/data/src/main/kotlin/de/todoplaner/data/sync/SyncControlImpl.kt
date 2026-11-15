package de.todoplaner.data.sync

import de.todoplaner.core.repo.PairResult
import de.todoplaner.core.repo.Pairing
import de.todoplaner.core.repo.SyncControl
import de.todoplaner.core.repo.SyncErrorCode
import de.todoplaner.core.repo.SyncStatus
import de.todoplaner.core.sync.PingReply
import de.todoplaner.core.sync.SyncLimits
import de.todoplaner.data.secret.PairingStorageException
import de.todoplaner.data.secret.PairingStore
import de.todoplaner.data.store.LocalStore
import kotlinx.coroutines.flow.StateFlow
import java.net.URI
import java.net.URISyntaxException

/**
 * Umsetzung von [SyncControl].
 *
 * Ergebnisse von [pair], die nicht vom Server stammen:
 * - Adresse unbrauchbar (kein `https://rechner/…`, mit Zugangsdaten oder `#…`; `http:` nur für
 *   `localhost`, `127.0.0.1` und `10.0.2.2`, also den lokalen Testserver) → `NETWORK`
 * - Schlüssel leer oder länger als 512 Zeichen → `AUTH` (so antwortet auch der Server)
 * - Antwort ist kein JSON (falsche Adresse, Fehlerseite) → `NETWORK`; JSON mit unbrauchbarem
 *   Aufbau → `SERVER`
 * - Ablage im Keystore gescheitert → `SERVER` (die Schnittstelle kennt keinen eigenen Wert dafür)
 */
internal class SyncControlImpl(
    private val store: LocalStore,
    private val pairingStore: PairingStore,
    private val engine: SyncEngine,
    private val scheduler: SyncScheduler,
    private val tracker: SyncStatusTracker,
) : SyncControl {
    override val status: StateFlow<SyncStatus> = tracker.status

    /** Beim Start: Zustand „gekoppelt“ aus der Ablage übernehmen. */
    suspend fun restore() {
        tracker.setPaired(pairingStore.load() != null)
    }

    override suspend fun pair(url: String, key: String): PairResult {
        val cleanUrl = normalizeUrl(url) ?: return PairResult.Failed(SyncErrorCode.NETWORK)
        val cleanKey = key.trim()
        if (cleanKey.isEmpty() || cleanKey.length > SyncLimits.MAX_KEY_LENGTH) return PairResult.Failed(SyncErrorCode.AUTH)

        val epoch = when (val reply = engine.ping(cleanUrl, cleanKey)) {
            is PingReply.Ok -> reply.epoch
            is PingReply.Failed -> return PairResult.Failed(reply.error)
            PingReply.NotJson -> return PairResult.Failed(SyncErrorCode.NETWORK)
            PingReply.Malformed -> return PairResult.Failed(SyncErrorCode.SERVER)
        }
        val stored = engine.exclusive {
            try {
                pairingStore.save(Pairing(cleanUrl, cleanKey))
            } catch (e: PairingStorageException) {
                return@exclusive false
            }
            store.onPaired(epoch)
            tracker.setPaired(true)
            true
        }
        if (!stored) return PairResult.Failed(SyncErrorCode.SERVER)
        scheduler.requestNow()
        return PairResult.Ok
    }

    override suspend fun unpair() {
        engine.exclusive {
            pairingStore.clear()
            store.setLastError(null)
            tracker.setPaired(false)
        }
    }

    override suspend fun pairing(): Pairing? = pairingStore.load()

    override fun requestSync() = scheduler.requestNow()

    private companion object {
        /** Nur hier ist unverschlüsseltes HTTP zulässig (lokaler Testserver, auch vom Emulator aus). */
        val LOCAL_HOSTS = setOf("localhost", "127.0.0.1", "10.0.2.2")
    }

    private fun normalizeUrl(url: String): String? {
        val text = url.trim()
        val uri = try {
            URI(text)
        } catch (e: URISyntaxException) {
            return null
        }
        val scheme = uri.scheme?.lowercase()
        val host = uri.host?.lowercase()
        val schemeOk = scheme == "https" || (scheme == "http" && host in LOCAL_HOSTS)
        val ok = schemeOk && !host.isNullOrEmpty() && uri.rawUserInfo == null && uri.rawFragment == null
        return if (ok) text else null
    }
}

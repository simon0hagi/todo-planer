package de.todoplaner.data

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.os.Handler
import android.os.Looper
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.ProcessLifecycleOwner
import de.todoplaner.core.repo.Repository
import de.todoplaner.core.repo.SyncControl
import de.todoplaner.data.db.AppDatabase
import de.todoplaner.data.secret.AesGcmCipher
import de.todoplaner.data.secret.AndroidKeystoreKey
import de.todoplaner.data.secret.EncryptedPairingStore
import de.todoplaner.data.sync.BackgroundSync
import de.todoplaner.data.sync.HttpSyncTransport
import de.todoplaner.data.sync.SyncOutcome
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import java.io.File

/**
 * Einstieg für die App: liefert [repository] und [syncControl] und hängt den Abgleich an die
 * Android-Dienste (Vordergrund/Hintergrund, Netzstatus, Hintergrund-Arbeit).
 *
 * ```
 * val data = DataModule.get(context)     // einmal je Prozess, z. B. in Application.onCreate
 * data.repository.snapshot               // StateFlow<DataSnapshot>, anfangs leer
 * data.awaitLoaded()                     // bis der Bestand aus der Datenbank gelesen ist
 * data.syncControl.pair(url, key)
 * ```
 *
 * Es gibt genau ein Exemplar je Prozess: Auch die Hintergrund-Arbeit holt es sich hier, und zwei
 * Exemplare würden gleichzeitig abgleichen.
 */
class DataModule private constructor(
    private val graph: DataGraph,
    private val loaded: Deferred<Unit>,
) {
    val repository: Repository get() = graph.repository
    val syncControl: SyncControl get() = graph.syncControl

    /** Kehrt zurück, sobald Bestand und Kopplungszustand eingelesen sind. */
    suspend fun awaitLoaded() = loaded.await()

    /** Ein Abgleich für die Hintergrund-Arbeit ([de.todoplaner.data.sync.SyncWorker]). */
    internal suspend fun backgroundSync(): SyncOutcome {
        loaded.await()
        return graph.syncNow()
    }

    companion object {
        private const val PAIRING_FILE = "pairing.bin"

        @Volatile
        private var instance: DataModule? = null

        /** Das Exemplar dieses Prozesses; beim ersten Aufruf wird es angelegt. Von jedem Thread aus. */
        fun get(context: Context): DataModule =
            instance ?: synchronized(this) {
                instance ?: build(context.applicationContext).also { instance = it }
            }

        /** Gleichbedeutend mit [get]. */
        fun create(context: Context): DataModule = get(context)

        private fun build(app: Context): DataModule {
            val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
            val graph = DataGraph(
                db = AppDatabase.open(app),
                // noBackupFilesDir: Der Keystore-Schlüssel wandert nicht in Sicherungen, also darf es
                // das damit verschlüsselte Chiffrat auch nicht.
                pairingStore = EncryptedPairingStore(
                    file = File(app.noBackupFilesDir, PAIRING_FILE),
                    cipher = AesGcmCipher(AndroidKeystoreKey.provider()),
                    io = Dispatchers.IO,
                ),
                transport = HttpSyncTransport(Dispatchers.IO),
                scope = scope,
            )
            val loaded = scope.async { graph.load() }
            observeForeground(graph)
            observeNetwork(app, graph)
            BackgroundSync.schedule(app)
            return DataModule(graph, loaded)
        }

        /** App kommt in den Vordergrund → sofort und dann alle 30 s; im Hintergrund nicht. */
        private fun observeForeground(graph: DataGraph) {
            val register = Runnable {
                ProcessLifecycleOwner.get().lifecycle.addObserver(
                    object : DefaultLifecycleObserver {
                        override fun onStart(owner: LifecycleOwner) = graph.scheduler.onForeground()
                        override fun onStop(owner: LifecycleOwner) = graph.scheduler.onBackground()
                    },
                )
            }
            // Beobachter dürfen nur auf dem Haupt-Thread angemeldet werden.
            if (Looper.myLooper() == Looper.getMainLooper()) register.run() else Handler(Looper.getMainLooper()).post(register)
        }

        /** Netz wieder da → sofort abgleichen. */
        private fun observeNetwork(app: Context, graph: DataGraph) {
            val manager = app.getSystemService(ConnectivityManager::class.java) ?: return
            try {
                manager.registerDefaultNetworkCallback(
                    object : ConnectivityManager.NetworkCallback() {
                        override fun onAvailable(network: Network) = graph.scheduler.onNetworkAvailable()
                    },
                )
            } catch (e: RuntimeException) {
                // Ohne Netzbeobachtung bleiben die übrigen Auslöser (Vordergrund, Takt, Wartezeit).
            }
        }
    }
}

package de.todoplaner.app

import android.content.Context
import de.todoplaner.app.data.AppClock
import de.todoplaner.app.data.DemoData
import de.todoplaner.app.data.DevicePrefs
import de.todoplaner.app.data.InMemoryRepository
import de.todoplaner.app.data.InMemorySyncControl
import de.todoplaner.app.data.SharedPrefsDevicePrefs
import de.todoplaner.app.data.SystemAppClock
import de.todoplaner.app.domain.CatalogActions
import de.todoplaner.app.domain.TaskActions
import de.todoplaner.app.domain.UndoController
import de.todoplaner.core.repo.Repository
import de.todoplaner.core.repo.SyncControl
import de.todoplaner.data.DataModule
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import java.util.UUID

/** Ob der Datenbestand schon aus der lokalen Datenbank gelesen ist. */
enum class LoadState { LOADING, READY, FAILED }

/**
 * Manuelle Abhängigkeitsverdrahtung. Die Oberfläche kennt nur diese Schnittstelle. In der App
 * liefert [DataAppContainer] Room + Abgleich aus `:data`; Tests und Vorschau nutzen
 * [InMemoryAppContainer].
 */
interface AppContainer {
    /** Solange [LoadState.LOADING], zeigt die Oberfläche einen ruhigen Ladezustand statt leerer Listen. */
    val loadState: StateFlow<LoadState>

    val repository: Repository
    val syncControl: SyncControl
    val clock: AppClock
    val devicePrefs: DevicePrefs
    val undo: UndoController
    val taskActions: TaskActions
    val catalogActions: CatalogActions

    /**
     * Projektwahl der Erledigt-Ansicht (AP19): `null` = alle, `inbox` = Eingang, sonst Projekt-id.
     * Gilt nur, solange der Prozess läuft; wird weder gespeichert noch abgeglichen.
     */
    val completedProjectFilter: MutableStateFlow<String?>

    /** Bereich für Arbeiten, die einen Bildschirmwechsel überdauern sollen (z. B. Rückgängig). */
    val appScope: CoroutineScope

    /** `false` beim Platzhalter-Abgleich im Arbeitsspeicher; die Oberfläche zeigt dann einen Hinweis. */
    val syncAvailable: Boolean

    /** `false`, wenn die Daten dauerhaft gespeichert werden (dann keine Beispieldaten beim Start). */
    val dataIsVolatile: Boolean

    fun newId(): String = UUID.randomUUID().toString()
}

/** Gemeinsamer Teil: Aktionen und Rückgängig hängen nur an [repository] und [clock]. */
abstract class BaseAppContainer : AppContainer {
    override val loadState: StateFlow<LoadState> = MutableStateFlow(LoadState.READY)
    override val undo: UndoController by lazy { UndoController(repository) }
    override val taskActions: TaskActions by lazy { TaskActions(repository, undo, clock, ::newId) }
    override val catalogActions: CatalogActions by lazy { CatalogActions(repository, undo, clock, ::newId) }
    override val completedProjectFilter: MutableStateFlow<String?> = MutableStateFlow(null)
}

/**
 * Die App: lokale Datenbank und Abgleich aus `:data`. [DataModule.get] muss in
 * `Application.onCreate` laufen, sonst fehlen Vordergrund- und Netz-Auslöser (SYNC.md).
 */
class DataAppContainer(context: Context) : BaseAppContainer() {
    override val appScope: CoroutineScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    override val clock: AppClock = SystemAppClock(appScope)
    override val devicePrefs: DevicePrefs = SharedPrefsDevicePrefs(context.applicationContext)

    private val data = DataModule.get(context)
    override val repository: Repository get() = data.repository
    override val syncControl: SyncControl get() = data.syncControl
    override val syncAvailable: Boolean = true
    override val dataIsVolatile: Boolean = false

    private val loadFlow = MutableStateFlow(LoadState.LOADING)
    override val loadState: StateFlow<LoadState> = loadFlow.asStateFlow()

    init {
        appScope.launch {
            loadFlow.value = try {
                data.awaitLoaded()
                LoadState.READY
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                // Bewusst ohne Protokoll: Die Meldung könnte Inhalte der Datenbank nennen.
                LoadState.FAILED
            }
        }
    }
}

/** Tests und Vorschau: alles im Arbeitsspeicher, Abgleich als Platzhalter. */
class InMemoryAppContainer(context: Context) : BaseAppContainer() {
    override val appScope: CoroutineScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    override val clock: AppClock = SystemAppClock(appScope)
    override val devicePrefs: DevicePrefs = SharedPrefsDevicePrefs(context.applicationContext)

    private val memoryRepository = InMemoryRepository(clock = clock::now, onWritten = { syncControl.requestSync() })
    override val repository: Repository get() = memoryRepository
    override val syncControl: SyncControl by lazy { InMemorySyncControl(memoryRepository.pendingCount, appScope) }
    override val syncAvailable: Boolean = false
    override val dataIsVolatile: Boolean = true

    init {
        if (devicePrefs.demoOnStart.value) {
            appScope.launch { DemoData.insert(repository, clock, ::newId) }
        }
    }
}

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
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import java.util.UUID

/**
 * Manuelle Abhängigkeitsverdrahtung. Die Oberfläche kennt nur diese Schnittstelle; AP6 ersetzt
 * in [TodoApp.createContainer] nur [repository] und [syncControl] durch Room + Abgleich.
 */
interface AppContainer {
    val repository: Repository
    val syncControl: SyncControl
    val clock: AppClock
    val devicePrefs: DevicePrefs
    val undo: UndoController
    val taskActions: TaskActions
    val catalogActions: CatalogActions

    /** Bereich für Arbeiten, die einen Bildschirmwechsel überdauern sollen (z. B. Rückgängig). */
    val appScope: CoroutineScope

    /** `false`, solange es nur den Platzhalter-Abgleich gibt; die Oberfläche zeigt dann einen Hinweis. */
    val syncAvailable: Boolean

    /** `false`, wenn die Daten dauerhaft gespeichert werden (dann keine Beispieldaten beim Start). */
    val dataIsVolatile: Boolean

    fun newId(): String = UUID.randomUUID().toString()
}

/** Gemeinsamer Teil: Aktionen und Rückgängig hängen nur an [repository] und [clock]. */
abstract class BaseAppContainer : AppContainer {
    override val undo: UndoController by lazy { UndoController(repository) }
    override val taskActions: TaskActions by lazy { TaskActions(repository, undo, clock, ::newId) }
    override val catalogActions: CatalogActions by lazy { CatalogActions(repository, undo, clock, ::newId) }
}

/** AP7: alles im Arbeitsspeicher, Abgleich als Platzhalter. */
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

package de.todoplaner.app

import de.todoplaner.app.data.AppClock
import de.todoplaner.app.data.DevicePrefs
import de.todoplaner.app.data.InMemoryRepository
import de.todoplaner.app.data.InMemorySyncControl
import de.todoplaner.app.data.ThemeMode
import de.todoplaner.app.domain.planner.TraySort
import de.todoplaner.core.model.Label
import de.todoplaner.core.model.Project
import de.todoplaner.core.model.Section
import de.todoplaner.core.model.Task
import de.todoplaner.core.repo.SyncControl
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.test.TestDispatcher
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import org.junit.rules.TestWatcher
import org.junit.runner.Description
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

val BERLIN: ZoneId = ZoneId.of("Europe/Berlin")

/** Stellbare Uhr; „heute“ folgt [instant] in [zoneId]. */
class FakeClock(start: Instant, private val zoneId: ZoneId = BERLIN) : AppClock {
    var instant: Instant = start
        set(value) {
            field = value
            refresh()
        }
    private val todayFlow = MutableStateFlow(LocalDate.ofInstant(start, zoneId))
    override val today: StateFlow<LocalDate> = todayFlow
    override fun now(): Instant = instant
    override fun zone(): ZoneId = zoneId
    override fun refresh() {
        todayFlow.value = LocalDate.ofInstant(instant, zoneId)
    }

    fun advanceMillis(ms: Long) {
        instant = instant.plusMillis(ms)
    }
}

class FakeDevicePrefs : DevicePrefs {
    override val themeMode = MutableStateFlow(ThemeMode.SYSTEM)
    override fun setThemeMode(mode: ThemeMode) { themeMode.value = mode }
    override val demoOnStart = MutableStateFlow(false)
    override fun setDemoOnStart(enabled: Boolean) { demoOnStart.value = enabled }
    override val traySort = MutableStateFlow(TraySort.DEADLINE)
    override fun setTraySort(sort: TraySort) { traySort.value = sort }
    override val trayCollapsed = MutableStateFlow<Set<String>>(emptySet())
    override fun setTrayCollapsed(keys: Set<String>) { trayCollapsed.value = keys }
    override val boardViewModePhone = MutableStateFlow<Set<String>>(emptySet())
    override fun setBoardViewModePhone(entries: Set<String>) { boardViewModePhone.value = entries }
    override val language = MutableStateFlow(de.todoplaner.app.i18n.LanguageChoice.SYSTEM)
    override fun setLanguage(choice: de.todoplaner.app.i18n.LanguageChoice) { language.value = choice }
}

/** Container für Tests: alles im Arbeitsspeicher, ids `id-1`, `id-2`, … */
class TestContainer(
    override val clock: FakeClock = FakeClock(Instant.parse("2026-11-15T09:00:00Z")),
    sync: SyncControl? = null,
) : BaseAppContainer() {
    val memory = InMemoryRepository(clock = clock::now)
    override val repository get() = memory
    override val appScope: CoroutineScope = CoroutineScope(Dispatchers.Main)
    override val syncControl: SyncControl = sync ?: InMemorySyncControl(memory.pendingCount, appScope)
    override val devicePrefs = FakeDevicePrefs()
    override val syncAvailable = false
    override val dataIsVolatile = true
    private var counter = 0
    override fun newId(): String = "id-${++counter}"
}

/** Setzt Dispatchers.Main auf einen sofort ausführenden Test-Dispatcher. */
@OptIn(ExperimentalCoroutinesApi::class)
class MainDispatcherRule(val dispatcher: TestDispatcher = UnconfinedTestDispatcher()) : TestWatcher() {
    override fun starting(description: Description) = Dispatchers.setMain(dispatcher)
    override fun finished(description: Description) = Dispatchers.resetMain()
}

val T0: Instant = Instant.parse("2026-01-01T00:00:00Z")

fun task(
    id: String,
    title: String = id,
    projectId: String? = null,
    sectionId: String? = null,
    parentId: String? = null,
    deadline: LocalDate? = null,
    priority: Int = 4,
    sortOrder: Double = 0.0,
    labelIds: List<String> = emptyList(),
    completedAt: Instant? = null,
    description: String = "",
) = Task(
    id = id, createdAt = T0, updatedAt = T0, title = title, description = description, priority = priority,
    projectId = projectId, sectionId = sectionId, parentId = parentId, labelIds = labelIds,
    deadlineDate = deadline, sortOrder = sortOrder, completedAt = completedAt,
)

fun project(id: String, name: String = id, sortOrder: Double = 1024.0, archived: Boolean = false) =
    Project(id = id, createdAt = T0, updatedAt = T0, name = name, color = "teal", sortOrder = sortOrder, archived = archived)

fun section(id: String, projectId: String, sortOrder: Double = 1024.0) =
    Section(id = id, createdAt = T0, updatedAt = T0, projectId = projectId, name = id, sortOrder = sortOrder)

fun label(id: String) = Label(id = id, createdAt = T0, updatedAt = T0, name = id, color = "blue")

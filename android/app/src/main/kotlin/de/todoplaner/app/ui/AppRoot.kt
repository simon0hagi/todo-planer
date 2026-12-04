package de.todoplaner.app.ui

import android.content.res.Resources
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContentTransitionScope
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.Folder
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.Today
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.Cloud
import androidx.compose.material.icons.outlined.CloudDone
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.CloudSync
import androidx.compose.material.icons.outlined.Folder
import androidx.compose.material.icons.outlined.Menu
import androidx.compose.material.icons.outlined.Today
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationRail
import androidx.compose.material3.NavigationRailItem
import androidx.compose.material3.PlainTooltip
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarResult
import androidx.compose.material3.Text
import androidx.compose.material3.TooltipAnchorPosition
import androidx.compose.material3.TooltipBox
import androidx.compose.material3.TooltipDefaults
import androidx.compose.material3.VerticalDivider
import androidx.compose.material3.rememberTooltipState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavBackStackEntry
import androidx.navigation.NavDestination
import androidx.navigation.NavDestination.Companion.hasRoute
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.toRoute
import de.todoplaner.app.AppContainer
import de.todoplaner.app.R
import de.todoplaner.app.domain.UndoKind
import de.todoplaner.app.ui.common.EditorOpener
import de.todoplaner.app.ui.common.LocalAppContainer
import de.todoplaner.app.ui.common.LocalEditorOpener
import de.todoplaner.app.ui.editor.EditorScreen
import de.todoplaner.app.ui.list.ListSpec
import de.todoplaner.app.ui.list.TaskListScreen
import de.todoplaner.app.ui.completed.CompletedScreen
import de.todoplaner.app.ui.trash.TrashScreen
import de.todoplaner.app.ui.manage.FiltersScreen
import de.todoplaner.app.ui.manage.LabelsScreen
import de.todoplaner.app.ui.manage.ProjectsScreen
import de.todoplaner.app.ui.more.FoldersScreen
import de.todoplaner.app.ui.more.MoreScreen
import de.todoplaner.app.ui.nav.CompletedRoute
import de.todoplaner.app.ui.nav.TrashRoute
import de.todoplaner.app.ui.nav.EditorRoute
import de.todoplaner.app.ui.nav.FilterRoute
import de.todoplaner.app.ui.nav.FiltersRoute
import de.todoplaner.app.ui.nav.FoldersRoute
import de.todoplaner.app.ui.nav.InboxRoute
import de.todoplaner.app.ui.nav.LabelRoute
import de.todoplaner.app.ui.nav.LabelsRoute
import de.todoplaner.app.ui.nav.MoreRoute
import de.todoplaner.app.ui.nav.PlannerRoute
import de.todoplaner.app.ui.nav.ProjectRoute
import de.todoplaner.app.ui.nav.ProjectsRoute
import de.todoplaner.app.ui.nav.SearchRoute
import de.todoplaner.app.ui.nav.SettingsRoute
import de.todoplaner.app.ui.nav.TodayRoute
import de.todoplaner.app.ui.nav.UpcomingRoute
import de.todoplaner.app.ui.planner.PlannerScreen
import de.todoplaner.app.ui.common.appViewModel
import de.todoplaner.app.ui.quickadd.LocalQuickAdd
import de.todoplaner.app.ui.quickadd.QuickAddHost
import de.todoplaner.app.ui.quickadd.QuickAddViewModel
import de.todoplaner.app.ui.quickadd.rememberQuickAddLauncher
import de.todoplaner.app.ui.sidebar.AppSidebar
import de.todoplaner.app.ui.sidebar.SidebarTarget
import de.todoplaner.app.ui.theme.AppTheme
import de.todoplaner.core.repo.SyncControl
import de.todoplaner.core.repo.SyncErrorCode
import de.todoplaner.core.repo.SyncState
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import java.time.ZoneId
import kotlin.reflect.KClass

/** Eine gemeinsame Leiste für „… · Rückgängig“; jede Seite zeigt sie in ihrem eigenen Scaffold. */
val LocalSnackbarHost = staticCompositionLocalOf { SnackbarHostState() }

/** Zeitzone des Geräts für die Anzeige. */
val LocalAppZone = staticCompositionLocalOf<ZoneId> { ZoneId.systemDefault() }

private data class TopLevel(val tab: MainTab, val route: Any, val routeClass: KClass<*>, val label: Int, val icon: ImageVector, val selectedIcon: ImageVector)

/** Untere Leiste bzw. Rail (AP27, W7): Heute · Projekte · Planer · Mehr. */
private val TOP_LEVEL = listOf(
    TopLevel(MainTab.TODAY, TodayRoute, TodayRoute::class, R.string.nav_today, Icons.Outlined.Today, Icons.Filled.Today),
    TopLevel(MainTab.PROJECTS, FoldersRoute, FoldersRoute::class, R.string.projects_title, Icons.Outlined.Folder, Icons.Filled.Folder),
    TopLevel(MainTab.PLANNER, PlannerRoute, PlannerRoute::class, R.string.nav_planner, Icons.Outlined.CalendarMonth, Icons.Filled.CalendarMonth),
    TopLevel(MainTab.MORE, MoreRoute, MoreRoute::class, R.string.nav_more, Icons.Outlined.Menu, Icons.Filled.Menu),
)

/** Art der Seite [d] für die Markierung in der unteren Leiste. */
private fun pageKindOf(d: NavDestination): PageKind = when {
    d.hasRoute(TodayRoute::class) -> PageKind.TODAY
    d.hasRoute(FoldersRoute::class) -> PageKind.FOLDERS
    d.hasRoute(InboxRoute::class) -> PageKind.INBOX
    d.hasRoute(ProjectRoute::class) -> PageKind.PROJECT
    d.hasRoute(ProjectsRoute::class) -> PageKind.PROJECTS_MANAGE
    d.hasRoute(PlannerRoute::class) -> PageKind.PLANNER
    d.hasRoute(MoreRoute::class) -> PageKind.MORE
    else -> PageKind.OTHER
}

/** Sichert eine [EditorRoute] als Text (Drehen, Prozess-Neustart). */
internal val editorRouteSaver = Saver<EditorRoute?, String>(
    save = { it?.encode() ?: "" },
    restore = { if (it.isEmpty()) null else EditorRoute.decode(it) },
)

/** [openTaskRequest]: Aufgabe aus einer Benachrichtigung, die im Editor geöffnet werden soll. */
@Composable
fun AppRoot(container: AppContainer, openTaskRequest: MutableStateFlow<String?> = remember { MutableStateFlow(null) }) {
    val navController = rememberNavController()
    val snackbar = remember { SnackbarHostState() }
    val widthDp = LocalConfiguration.current.screenWidthDp
    val layout = navLayoutFor(widthDp)
    val twoPane = layout.editorInPane
    var paneEditor by rememberSaveable(stateSaver = editorRouteSaver) { mutableStateOf<EditorRoute?>(null) }
    val zone = remember(container.clock.today.collectAsStateWithLifecycle().value) { container.clock.zone() }

    val opener = remember(twoPane) {
        EditorOpener { route ->
            if (twoPane) paneEditor = route else navController.navigate(route)
        }
    }

    UndoSnackbarEffect(container, snackbar)

    CompositionLocalProvider(LocalAppContainer provides container) {
        val quickAddVm = appViewModel { QuickAddViewModel(it) }
        val quickAdd = rememberQuickAddLauncher(quickAddVm)
    CompositionLocalProvider(
        LocalSnackbarHost provides snackbar,
        LocalEditorOpener provides opener,
        LocalAppZone provides zone,
        LocalNavLayout provides layout,
        LocalQuickAdd provides quickAdd,
    ) {
        val backStack by navController.currentBackStackEntryAsState()
        // Im Editor bleibt der Bereich markiert, aus dem er geöffnet wurde.
        val currentEntry = backStack?.let { entry ->
            if (entry.destination.hasRoute(EditorRoute::class)) navController.previousBackStackEntry else entry
        }
        val destination = currentEntry?.destination
        fun isSelected(item: TopLevel): Boolean {
            val d = destination ?: return false
            // Eingang und Projekte unter „Projekte“, alle übrigen Unterseiten unter „Mehr“ (AP27, W7)
            return tabFor(pageKindOf(d)) == item.tab
        }
        val navigateTop: (TopLevel) -> Unit = { item ->
            navController.navigate(item.route) {
                popUpTo(navController.graph.findStartDestination().id) { saveState = true }
                launchSingleTop = true
                restoreState = true
            }
        }
        // Seitenleiste: jedes Ziel wie ein Tab (ohne Übergang, Stapel ab „Heute“).
        val navigateSidebar: (SidebarTarget) -> Unit = { target ->
            navController.navigate(target.route()) {
                popUpTo(navController.graph.findStartDestination().id) { saveState = true }
                launchSingleTop = target.keepsState
                restoreState = target.keepsState
            }
        }
        val quickAddHost = @Composable { modifier: Modifier ->
            QuickAddHost(vm = quickAddVm, launcher = quickAdd, onOpenEditor = { opener.open(it) }, modifier = modifier)
        }

        when (layout) {
            NavLayout.SIDEBAR -> Row(Modifier.fillMaxSize()) {
                AppSidebar(
                    selected = sidebarTargetOf(currentEntry),
                    onNavigate = navigateSidebar,
                    modifier = Modifier.width(SIDEBAR_WIDTH_DP.dp),
                )
                VerticalDivider(color = AppTheme.colors.divider)
                // Inhaltsbereich: Liste und Editor; die Schnelleingabe liegt nur hierüber.
                Box(Modifier.weight(1f).fillMaxHeight()) {
                    Row(Modifier.fillMaxSize()) {
                        Box(Modifier.weight(1f).fillMaxHeight()) {
                            AppNavHost(navController, layout, Modifier.fillMaxSize())
                        }
                        val editor = paneEditor
                        if (editor != null) {
                            BackHandler { paneEditor = null }
                            VerticalDivider(color = AppTheme.colors.divider)
                            Box(Modifier.width(editorPaneWidthDp(widthDp).dp).fillMaxHeight()) {
                                EditorScreen(route = editor, onClose = { paneEditor = null })
                            }
                        }
                    }
                    quickAddHost(Modifier.fillMaxSize())
                }
            }
            NavLayout.RAIL -> Box(Modifier.fillMaxSize()) {
                Row(Modifier.fillMaxSize()) {
                    NavigationRail {
                        TOP_LEVEL.forEach { item ->
                            val selected = isSelected(item)
                            NavigationRailItem(
                                selected = selected,
                                onClick = { navigateTop(item) },
                                icon = { Icon(if (selected) item.selectedIcon else item.icon, contentDescription = null) },
                                label = { Text(stringResource(item.label)) },
                            )
                        }
                    }
                    Box(Modifier.weight(1f).fillMaxHeight()) {
                        AppNavHost(navController, layout, Modifier.fillMaxSize())
                    }
                }
                quickAddHost(Modifier.fillMaxSize())
            }
            NavLayout.BOTTOM_BAR -> Box(Modifier.fillMaxSize()) {
                Scaffold(
                    contentWindowInsets = WindowInsets(0),
                    bottomBar = {
                        NavigationBar {
                            TOP_LEVEL.forEach { item ->
                                val selected = isSelected(item)
                                NavigationBarItem(
                                    selected = selected,
                                    onClick = { navigateTop(item) },
                                    icon = { Icon(if (selected) item.selectedIcon else item.icon, contentDescription = null) },
                                    label = { Text(stringResource(item.label)) },
                                )
                            }
                        }
                    },
                ) { padding ->
                    AppNavHost(navController, layout, Modifier.padding(padding).consumeWindowInsets(padding))
                }
                quickAddHost(Modifier.fillMaxSize())
            }
        }
        // „Mehr“ und die Ordnerliste gibt es mit Seitenleiste nicht (z. B. nach dem Drehen): dann „Heute“.
        val onMore = destination?.hasRoute(MoreRoute::class) == true || destination?.hasRoute(FoldersRoute::class) == true
        LaunchedEffect(layout, onMore) {
            if (!layout.hasMoreTab && onMore) navigateSidebar(SidebarTarget.TODAY)
        }
        // Aus einer Benachrichtigung: Aufgabe öffnen, sofern es sie (noch) gibt.
        val openTask by openTaskRequest.collectAsStateWithLifecycle()
        LaunchedEffect(openTask, opener) {
            val id = openTask ?: return@LaunchedEffect
            openTaskRequest.value = null
            if (container.repository.snapshot.value.tasks.any { it.id == id && !it.deleted }) {
                opener.open(EditorRoute(taskId = id, nonce = System.nanoTime()))
            }
        }
        // Wechsel vom Tablet- ins Handy-Format mit offenem Editor: als eigene Seite weiterzeigen.
        LaunchedEffect(twoPane) {
            val editor = paneEditor
            if (!twoPane && editor != null) {
                paneEditor = null
                navController.navigate(editor)
            }
        }
    }
    }
}

/** Ziel der Seitenleiste zur Seite [entry] (`null`: keines, z. B. „Mehr“ oder der Editor). */
private fun sidebarTargetOf(entry: NavBackStackEntry?): SidebarTarget? {
    val d = entry?.destination ?: return null
    fun simple(kind: SidebarTarget.Kind) = SidebarTarget(kind)
    return when {
        d.hasRoute(InboxRoute::class) -> SidebarTarget.INBOX
        d.hasRoute(TodayRoute::class) -> SidebarTarget.TODAY
        d.hasRoute(UpcomingRoute::class) -> SidebarTarget.UPCOMING
        d.hasRoute(PlannerRoute::class) -> SidebarTarget.PLANNER
        d.hasRoute(SearchRoute::class) -> SidebarTarget.SEARCH
        // AP27 (W8): Erledigt und Papierkorb stehen in den Einstellungen.
        d.hasRoute(CompletedRoute::class) -> SidebarTarget.SETTINGS
        d.hasRoute(TrashRoute::class) -> SidebarTarget.SETTINGS
        d.hasRoute(SettingsRoute::class) -> SidebarTarget.SETTINGS
        d.hasRoute(FiltersRoute::class) -> simple(SidebarTarget.Kind.FILTERS)
        d.hasRoute(ProjectsRoute::class) -> simple(SidebarTarget.Kind.PROJECTS)
        d.hasRoute(LabelsRoute::class) -> simple(SidebarTarget.Kind.LABELS)
        d.hasRoute(FilterRoute::class) -> SidebarTarget(SidebarTarget.Kind.FILTER, entry.toRoute<FilterRoute>().id)
        d.hasRoute(ProjectRoute::class) -> SidebarTarget(SidebarTarget.Kind.PROJECT, entry.toRoute<ProjectRoute>().id)
        d.hasRoute(LabelRoute::class) -> SidebarTarget(SidebarTarget.Kind.LABEL, entry.toRoute<LabelRoute>().id)
        else -> null
    }
}

/** Längste erlaubte Überblendung zwischen Seiten (UI-LEITFADEN, Vorgaben für AP24). */
internal const val NAV_FADE_MS = 150

/** Übergang zwischen zwei Seiten im [NavHost]. */
internal enum class NavTransition {
    NONE,
    FADE;

    fun enter(): EnterTransition = if (this == NONE) EnterTransition.None else fadeIn(tween(NAV_FADE_MS))
    fun exit(): ExitTransition = if (this == NONE) ExitTransition.None else fadeOut(tween(NAV_FADE_MS))
}

/**
 * [targetIsTab]: Ziel ist einer der Hauptbereiche (Heute, Projekte, Planer, Mehr).
 * [fromPredecessor]: das Ziel liegt im Stapel direkt über der bisherigen Seite (gewöhnliches
 * Öffnen einer Unterseite) bzw. beim Zurück direkt darunter.
 *
 * Ein Tab-Wechsel führt immer auf einen Hauptbereich oder stellt dessen zuletzt offene Unterseite
 * wieder her (dann liegt das Ziel nicht direkt über der bisherigen Seite): kein Übergang. Alles
 * andere – in Unterseiten und zurück – blendet kurz über.
 */
internal fun navTransition(targetIsTab: Boolean, fromPredecessor: Boolean): NavTransition =
    if (targetIsTab || !fromPredecessor) NavTransition.NONE else NavTransition.FADE

private fun NavBackStackEntry.isTopLevel(): Boolean = TOP_LEVEL.any { destination.hasRoute(it.routeClass) }

@Composable
private fun AppNavHost(navController: NavHostController, layout: NavLayout, modifier: Modifier) {
    val back: () -> Unit = { navController.popBackStack() }
    val toSettings: () -> Unit = { navController.navigate(SettingsRoute) { launchSingleTop = true } }
    // AP24 (W2): Wechsel der unteren Tabs ohne Übergang, sonst kurze Überblendung. Die
    // Systemeinstellung „Animationen entfernen“ wirkt auf die Überblendung wie auf jede Animation.
    // AP26: Mit Seitenleiste gilt jedes ihrer Ziele als Tab.
    fun isTab(entry: NavBackStackEntry): Boolean =
        targetIsTab(layout, isBottomTab = entry.isTopLevel(), isSidebarTarget = sidebarTargetOf(entry) != null)
    fun forward(scope: AnimatedContentTransitionScope<NavBackStackEntry>): NavTransition = navTransition(
        targetIsTab = isTab(scope.targetState),
        fromPredecessor = navController.previousBackStackEntry?.id == scope.initialState.id,
    )
    fun backward(scope: AnimatedContentTransitionScope<NavBackStackEntry>): NavTransition =
        navTransition(targetIsTab = isTab(scope.targetState), fromPredecessor = true)
    NavHost(
        navController = navController,
        startDestination = TodayRoute,
        modifier = modifier,
        enterTransition = { forward(this).enter() },
        exitTransition = { forward(this).exit() },
        popEnterTransition = { backward(this).enter() },
        popExitTransition = { backward(this).exit() },
    ) {
        composable<TodayRoute> { TaskListScreen(ListSpec.Today, onBack = null, onOpenSettings = toSettings) }
        composable<InboxRoute> { TaskListScreen(ListSpec.Inbox, onBack = back, onOpenSettings = toSettings) }
        composable<PlannerRoute> { PlannerScreen() }
        composable<FoldersRoute> {
            FoldersScreen(
                onInbox = { navController.navigate(InboxRoute) { launchSingleTop = true } },
                onProject = { navController.navigate(ProjectRoute(it)) },
                onManageProjects = { navController.navigate(ProjectsRoute) },
                onOpenSettings = toSettings,
            )
        }
        composable<MoreRoute> {
            MoreScreen(
                onUpcoming = { navController.navigate(UpcomingRoute) },
                onSearch = { navController.navigate(SearchRoute) },
                onCompleted = { navController.navigate(CompletedRoute) },
                onTrash = { navController.navigate(TrashRoute) },
                onLabel = { navController.navigate(LabelRoute(it)) },
                onManageLabels = { navController.navigate(LabelsRoute) },
                onFilter = { navController.navigate(FilterRoute(it)) },
                onManageFilters = { navController.navigate(FiltersRoute) },
                onSettings = toSettings,
            )
        }
        composable<UpcomingRoute> { TaskListScreen(ListSpec.Upcoming(), onBack = back, onOpenSettings = toSettings) }
        composable<SearchRoute> { TaskListScreen(ListSpec.Search, onBack = back, onOpenSettings = toSettings) }
        composable<CompletedRoute> { CompletedScreen(onBack = back) }
        composable<TrashRoute> { TrashScreen(onBack = back) }
        composable<ProjectRoute> { entry ->
            TaskListScreen(ListSpec.Project(entry.toRoute<ProjectRoute>().id), onBack = back, onOpenSettings = toSettings)
        }
        composable<LabelRoute> { entry ->
            TaskListScreen(ListSpec.Label(entry.toRoute<LabelRoute>().id), onBack = back, onOpenSettings = toSettings)
        }
        composable<FilterRoute> { entry ->
            TaskListScreen(ListSpec.Filter(entry.toRoute<FilterRoute>().id), onBack = back, onOpenSettings = toSettings)
        }
        composable<FiltersRoute> { FiltersScreen(onBack = back, onOpenFilter = { navController.navigate(FilterRoute(it)) }) }
        composable<ProjectsRoute> { ProjectsScreen(onBack = back, onOpenProject = { navController.navigate(ProjectRoute(it)) }) }
        composable<LabelsRoute> { LabelsScreen(onBack = back, onOpenLabel = { navController.navigate(LabelRoute(it)) }) }
        composable<SettingsRoute> { de.todoplaner.app.ui.settings.SettingsScreen(
                onBack = back,
                onCompleted = { navController.navigate(CompletedRoute) { launchSingleTop = true } },
                onTrash = { navController.navigate(TrashRoute) { launchSingleTop = true } },
            )
        }
        composable<EditorRoute> { entry -> EditorScreen(route = entry.toRoute(), onClose = back) }
    }
}

/** Zeigt „Erledigt · Rückgängig“ usw. für 5 s; eine neue Aktion ersetzt die alte Leiste. */
@Composable
private fun UndoSnackbarEffect(container: AppContainer, snackbar: SnackbarHostState) {
    val messages = mapOf(
        UndoKind.COMPLETED to stringResource(R.string.undo_completed),
        UndoKind.REOPENED to stringResource(R.string.undo_reopened),
        UndoKind.TASK_DELETED to stringResource(R.string.undo_task_deleted),
        UndoKind.PROJECT_DELETED to stringResource(R.string.undo_project_deleted),
        UndoKind.SECTION_DELETED to stringResource(R.string.undo_section_deleted),
        UndoKind.LABEL_DELETED to stringResource(R.string.undo_label_deleted),
        UndoKind.BLOCK_SCHEDULED to stringResource(R.string.undo_block_scheduled),
        UndoKind.BLOCK_MOVED to stringResource(R.string.undo_block_moved),
        UndoKind.BLOCK_REMOVED to stringResource(R.string.undo_block_removed),
        UndoKind.TASK_MOVED to stringResource(R.string.undo_task_moved),
        UndoKind.FILTER_DELETED to stringResource(R.string.undo_filter_deleted),
        UndoKind.TEMPLATE_SAVED to stringResource(R.string.undo_template_saved),
        UndoKind.TEMPLATE_DELETED to stringResource(R.string.undo_template_deleted),
        UndoKind.PROJECT_FROM_TEMPLATE to stringResource(R.string.undo_project_from_template),
        UndoKind.RESTORED to stringResource(R.string.undo_restored),
        UndoKind.TASK_DUPLICATED to stringResource(R.string.undo_task_duplicated),
        UndoKind.BLOCK_SPLIT to stringResource(R.string.undo_block_split),
        UndoKind.TASK_INDENTED to stringResource(R.string.undo_task_indented),
        UndoKind.BLOCK_DONE to stringResource(R.string.undo_block_done),
        UndoKind.BLOCK_REOPENED to stringResource(R.string.undo_block_reopened),
    )
    val action = stringResource(R.string.action_undo)
    LaunchedEffect(container) {
        container.undo.events.collectLatest { event ->
            val result = withTimeoutOrNull(5_000) {
                snackbar.showSnackbar(
                    message = event.message ?: messages.getValue(event.kind),
                    actionLabel = action,
                    duration = androidx.compose.material3.SnackbarDuration.Indefinite,
                )
            }
            if (result == SnackbarResult.ActionPerformed) {
                container.appScope.launch { container.undo.undo(event) }
            }
        }
    }
}

/** Was ein Tippen auf das Sync-Symbol bewirkt (AP24, W1). */
internal enum class SyncIndicatorAction { OPEN_SETTINGS, SYNC, NOTHING }

/** Nicht gekoppelt: Einstellungen; läuft schon ein Abgleich: nichts; sonst sofort abgleichen. */
internal fun syncIndicatorAction(state: SyncState): SyncIndicatorAction = when (state) {
    SyncState.UNPAIRED -> SyncIndicatorAction.OPEN_SETTINGS
    SyncState.SYNCING -> SyncIndicatorAction.NOTHING
    SyncState.IDLE, SyncState.ERROR -> SyncIndicatorAction.SYNC
}

/**
 * Tippen auf das Sync-Symbol. Der Zustand wird erst beim Tippen gelesen (nicht aus der letzten
 * Komposition), damit ein Doppeltippen keinen zweiten Abgleich nachschiebt.
 */
internal fun onSyncIndicatorClick(sync: SyncControl, onOpenSettings: () -> Unit) {
    when (syncIndicatorAction(sync.status.value.state)) {
        SyncIndicatorAction.OPEN_SETTINGS -> onOpenSettings()
        SyncIndicatorAction.SYNC -> sync.requestSync()
        SyncIndicatorAction.NOTHING -> Unit
    }
}

/** Zugänglicher Name: „Jetzt abgleichen. Status: …“ bzw. „Nicht gekoppelt. Einstellungen öffnen“. */
internal fun syncIndicatorDescription(resources: Resources, state: SyncState): String = when (state) {
    SyncState.UNPAIRED -> resources.getString(R.string.sync_indicator_unpaired)
    SyncState.IDLE -> resources.getString(R.string.sync_indicator_sync, resources.getString(R.string.sync_state_idle))
    SyncState.SYNCING -> resources.getString(R.string.sync_indicator_sync, resources.getString(R.string.sync_state_syncing))
    SyncState.ERROR -> resources.getString(R.string.sync_indicator_sync, resources.getString(R.string.sync_state_error))
}

/**
 * Unauffälliges Sync-Symbol (AP24, W1): gekoppelt gleicht Tippen sofort ab, nicht gekoppelt führt
 * es in die Einstellungen. Langes Drücken zeigt gekoppelt den Hinweis „Jetzt abgleichen“.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SyncIndicator(onOpenSettings: () -> Unit) {
    val container = LocalAppContainer.current
    val sync = container.syncControl
    val status by sync.status.collectAsStateWithLifecycle()
    val icon = when (status.state) {
        SyncState.UNPAIRED -> Icons.Outlined.CloudOff
        SyncState.IDLE -> Icons.Outlined.CloudDone
        SyncState.SYNCING -> Icons.Outlined.CloudSync
        SyncState.ERROR -> Icons.Outlined.Cloud
    }
    val description = syncIndicatorDescription(LocalContext.current.resources, status.state)
    val button = @Composable {
        IconButton(onClick = { onSyncIndicatorClick(sync, onOpenSettings) }) {
            Icon(
                icon,
                contentDescription = description,
                tint = if (status.state == SyncState.ERROR) AppTheme.colors.overdue else AppTheme.colors.muted,
            )
        }
    }
    if (status.state == SyncState.UNPAIRED) {
        button()
    } else {
        TooltipBox(
            positionProvider = TooltipDefaults.rememberTooltipPositionProvider(TooltipAnchorPosition.Below),
            tooltip = { PlainTooltip { Text(stringResource(R.string.sync_now)) } },
            state = rememberTooltipState(),
        ) { button() }
    }
}

@Composable
fun syncErrorText(error: SyncErrorCode?): String = when (error) {
    SyncErrorCode.NETWORK -> stringResource(R.string.sync_error_network)
    SyncErrorCode.AUTH -> stringResource(R.string.sync_error_auth)
    SyncErrorCode.VERSION -> stringResource(R.string.sync_error_version)
    SyncErrorCode.BAD_REQUEST -> stringResource(R.string.sync_error_bad_request)
    SyncErrorCode.BUSY -> stringResource(R.string.sync_error_busy)
    SyncErrorCode.SERVER -> stringResource(R.string.sync_error_server)
    null -> stringResource(R.string.sync_state_error)
}

package de.todoplaner.app.ui.planner

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CalendarViewDay
import androidx.compose.material.icons.outlined.CalendarViewWeek
import androidx.compose.material.icons.outlined.ChevronLeft
import androidx.compose.material.icons.outlined.ChevronRight
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.VerticalDivider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.repeatOnLifecycle
import de.todoplaner.app.R
import de.todoplaner.app.domain.planner.PlannerMode
import de.todoplaner.app.ui.LocalSnackbarHost
import de.todoplaner.app.ui.common.LocalEditorOpener
import de.todoplaner.app.ui.common.appViewModel
import de.todoplaner.app.ui.nav.EditorRoute
import de.todoplaner.app.ui.theme.AppTheme
import kotlinx.coroutines.delay
import kotlin.math.roundToInt

/** Ab dieser Breite: Wochenansicht und Einplan-Liste an der Seite (wie die Zwei-Spalten-Grenze der App). */
private const val WEEK_MIN_WIDTH_DP = 840

/** Planer: Zeitraster mit Tag / 3 Tagen (schmal) bzw. Woche (breit) und der Einplan-Liste. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PlannerScreen() {
    val vm = appViewModel(key = "planner") { PlannerViewModel(it) }
    val state by vm.state.collectAsStateWithLifecycle()
    val editor = LocalEditorOpener.current
    val haptics = LocalHapticFeedback.current
    val snackbarHost = LocalSnackbarHost.current

    val wide = LocalConfiguration.current.screenWidthDp >= WEEK_MIN_WIDTH_DP
    LaunchedEffect(wide) { vm.setWide(wide) }

    // Jetzt-Linie nachführen, solange der Planer sichtbar ist.
    val lifecycleOwner = LocalLifecycleOwner.current
    LaunchedEffect(lifecycleOwner) {
        lifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED) {
            while (true) {
                vm.tick()
                delay(30_000)
            }
        }
    }

    var scheduleTaskId by rememberSaveable { mutableStateOf<String?>(null) }
    var moveBlockId by rememberSaveable { mutableStateOf<String?>(null) }
    var splitBlockId by rememberSaveable { mutableStateOf<String?>(null) }
    var trayExpanded by rememberSaveable { mutableStateOf(true) }
    var scrollToNow by rememberSaveable { mutableIntStateOf(0) }
    val scrollState = rememberScrollState()
    val drag = remember { PlannerDragState() }

    val callbacks = remember(vm, editor) {
        PlannerCallbacks(
            onOpenTask = { editor.open(EditorRoute(taskId = it)) },
            onToggleComplete = vm::toggleComplete,
            onMoveBlock = { moveBlockId = it },
            onRemoveBlock = vm::removeBlock,
            onSplitBlock = { splitBlockId = it },
            onToggleBlockDone = vm::toggleBlockDone,
        )
    }

    val currentState by rememberUpdatedState(state)
    val onDrop: (DragSource) -> Unit = { source ->
        val geometry = drag.geometry
        val days = currentState.days
        val action = geometry?.let { dropAction(source, drag.target(it, scrollState.value), days.size) }
        when (action) {
            is DropAction.Schedule -> vm.dropTask(action.taskId, days[action.dayIndex], action.startMin)
            is DropAction.MoveBy -> vm.moveBlockBy(action.blockId, action.dayDelta, action.minuteDelta)
            is DropAction.Resize -> vm.resizeBlock(action.blockId, days[action.dayIndex], action.endMin)
            null -> Unit
        }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Text(
                        formatDayRange(state.days.first(), state.days.last(), state.today, de.todoplaner.app.ui.common.appLocale()),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                },
                actions = {
                    IconButton(onClick = vm::previous) {
                        Icon(Icons.Outlined.ChevronLeft, contentDescription = stringResource(R.string.planner_previous))
                    }
                    IconButton(onClick = vm::next) {
                        Icon(Icons.Outlined.ChevronRight, contentDescription = stringResource(R.string.planner_next))
                    }
                    TextButton(onClick = { vm.goToToday(); scrollToNow++ }) { Text(stringResource(R.string.date_today)) }
                    if (!wide) {
                        val threeDays = state.mode == PlannerMode.THREE_DAYS
                        IconButton(onClick = { vm.setNarrowMode(if (threeDays) PlannerMode.DAY else PlannerMode.THREE_DAYS) }) {
                            Icon(
                                if (threeDays) Icons.Outlined.CalendarViewDay else Icons.Outlined.CalendarViewWeek,
                                contentDescription = stringResource(if (threeDays) R.string.planner_show_day else R.string.planner_show_three_days),
                            )
                        }
                    }
                },
            )
        },
        // Keine schwebende Rückgängig-Leiste: sie sitzt unten im Raster-Bereich über der
        // Einplan-Liste und nimmt dort Platz ein, statt Zeilen oder Schaltflächen zu verdecken
        // (UI-LEITFADEN, Vorgaben für AP22).
    ) { padding ->
        Box(
            Modifier
                .padding(padding)
                .fillMaxSize()
                .onGloballyPositioned { drag.origin = it.positionInRoot() }
                .plannerDragGestures(
                    drag = drag,
                    onLift = { haptics.performHapticFeedback(HapticFeedbackType.LongPress) },
                    onDrop = { source -> onDrop(source) },
                ),
        ) {
            val grid: @Composable (Modifier) -> Unit = { modifier ->
                Column(modifier) {
                    PlannerDayHeader(state, onOpenTask = callbacks.onOpenTask)
                    HorizontalDivider(color = AppTheme.colors.divider)
                    PlannerGrid(
                        state = state,
                        scrollState = scrollState,
                        drag = drag,
                        callbacks = callbacks,
                        scrollToNow = scrollToNow,
                        onPrevious = vm::previous,
                        onNext = vm::next,
                        modifier = Modifier.weight(1f).fillMaxWidth(),
                    )
                }
            }
            val tray: @Composable (Modifier) -> Unit = { modifier ->
                PlannerTray(
                    state = state,
                    drag = drag,
                    expanded = trayExpanded,
                    onToggleExpanded = { trayExpanded = !trayExpanded },
                    onQuery = vm::setQuery,
                    onSchedule = { scheduleTaskId = it },
                    onOpenTask = callbacks.onOpenTask,
                    modifier = modifier,
                    onSort = vm::setTraySort,
                    onToggleGroup = vm::toggleTrayGroup,
                    onComplete = vm::toggleComplete,
                )
            }

            val undoBar: @Composable () -> Unit = {
                SnackbarHost(snackbarHost, Modifier.fillMaxWidth())
            }

            if (wide) {
                Row(Modifier.fillMaxSize()) {
                    Column(Modifier.weight(1f).fillMaxHeight()) {
                        grid(Modifier.weight(1f).fillMaxWidth())
                        undoBar()
                    }
                    VerticalDivider(color = AppTheme.colors.divider)
                    if (trayExpanded) {
                        tray(Modifier.width(280.dp).fillMaxHeight())
                    } else {
                        PlannerTrayRail(onExpand = { trayExpanded = true }, modifier = Modifier.fillMaxHeight())
                    }
                }
            } else {
                Column(Modifier.fillMaxSize()) {
                    grid(Modifier.weight(1f).fillMaxWidth())
                    undoBar()
                    HorizontalDivider(color = AppTheme.colors.divider)
                    tray(if (trayExpanded) Modifier.fillMaxWidth().height(220.dp) else Modifier.fillMaxWidth())
                }
            }

            // Angehobene Aufgabe folgt dem Finger, solange sie noch nicht über dem Raster ist.
            val lifted = drag.source as? DragSource.NewTask
            if (lifted != null && !drag.gridBounds.contains(drag.pointer)) {
                Surface(
                    shape = MaterialTheme.shapes.small,
                    color = MaterialTheme.colorScheme.surfaceContainerHigh,
                    shadowElevation = 6.dp,
                    modifier = Modifier
                        .offset {
                            val local = drag.pointer - drag.origin
                            IntOffset((local.x - 24.dp.toPx()).roundToInt(), (local.y - 44.dp.toPx()).roundToInt())
                        }
                        .widthIn(max = 220.dp)
                        .clearAndSetSemantics { },
                ) {
                    Text(
                        lifted.candidate.title,
                        style = MaterialTheme.typography.bodyMedium,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                    )
                }
            }
        }
    }

    val taskId = scheduleTaskId
    val blockId = moveBlockId
    val splitId = splitBlockId
    if (taskId != null) {
        ScheduleBlockDialog(
            taskId = taskId,
            blockId = null,
            // Tagesansicht: der gezeigte Tag; sonst heute, wenn sichtbar, sonst der erste gezeigte Tag.
            defaultDate = if (state.today in state.days) state.today else state.days.first(),
            onDismiss = { scheduleTaskId = null },
        )
    } else if (blockId != null) {
        ScheduleBlockDialog(taskId = null, blockId = blockId, defaultDate = null, onDismiss = { moveBlockId = null })
    } else if (splitId != null) {
        SplitBlockDialog(
            blockId = splitId,
            onConfirm = { first -> splitBlockId = null; vm.splitBlock(splitId, first) },
            onDismiss = { splitBlockId = null },
        )
    }
}

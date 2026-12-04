package de.todoplaner.app.ui.planner

import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.scrollBy
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.outlined.Flag
import androidx.compose.material.icons.outlined.Inbox
import androidx.compose.material.icons.outlined.Warning
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import de.todoplaner.app.R
import de.todoplaner.app.domain.planner.GridRect
import de.todoplaner.app.domain.planner.GridTarget
import de.todoplaner.app.domain.planner.PlannerGeometry
import de.todoplaner.app.domain.planner.PlannerMode
import de.todoplaner.app.domain.planner.splitOptions
import de.todoplaner.app.domain.planner.BLOCK_BAR_DP
import de.todoplaner.app.domain.planner.BLOCK_CIRCLE_TARGET_DP
import de.todoplaner.app.domain.planner.blockLayout
import de.todoplaner.app.ui.common.ProjectFolderIcon
import de.todoplaner.core.logic.formatDuration
import de.todoplaner.app.ui.theme.AppTheme
import de.todoplaner.core.logic.DayLoad
import de.todoplaner.app.ui.format.formatLongDateNoYear
import java.time.LocalDate
import kotlin.math.roundToInt

internal val HourHeight = 64.dp
internal val GutterWidth = 48.dp
private val MinBlockHeight = 16.dp
private val HandleHeight = 14.dp
private val BlockGap = 2.dp
private val AutoScrollEdge = 56.dp
private val SwipeThreshold = 72.dp

/** Was ein Block und eine Deadline auslösen können. */
class PlannerCallbacks(
    val onOpenTask: (String) -> Unit,
    val onToggleComplete: (String) -> Unit,
    val onMoveBlock: (String) -> Unit,
    val onRemoveBlock: (String) -> Unit,
    /** „Aufteilen …“ (AP27, W10); `null` = Eintrag nicht zeigen. */
    val onSplitBlock: ((String) -> Unit)? = null,
    /** W25: check off / reopen a single block (block id); `null` = no circle and no menu entry. */
    val onToggleBlockDone: ((String) -> Unit)? = null,
)

/** Tagesköpfe: Wochentag, Tag (heute hervorgehoben) und Markierung für Deadlines ohne Uhrzeit. */
@Composable
fun PlannerDayHeader(state: PlannerUiState, onOpenTask: (String) -> Unit, modifier: Modifier = Modifier) {
    Row(modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surface)) {
        Spacer(Modifier.width(GutterWidth))
        state.days.forEachIndexed { index, day ->
            DayHeaderCell(
                day = day,
                isToday = day == state.today,
                deadlines = state.dayDeadlines[index],
                load = state.dayLoads[index],
                showTitle = state.mode != PlannerMode.WEEK,
                onOpenTask = onOpenTask,
                modifier = Modifier.weight(1f),
            )
        }
    }
}

@Composable
private fun DayHeaderCell(
    day: LocalDate,
    isToday: Boolean,
    deadlines: List<DeadlineUi>,
    load: DayLoad,
    showTitle: Boolean,
    onOpenTask: (String) -> Unit,
    modifier: Modifier,
) {
    val accent = MaterialTheme.colorScheme.primary
    val locale = de.todoplaner.app.ui.common.appLocale()
    val dayDescription = formatLongDateNoYear(day, locale) + if (isToday) ", " + stringResource(R.string.date_today) else ""
    Column(modifier.padding(vertical = 4.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Row(
            Modifier.semantics(mergeDescendants = true) {
                heading()
                contentDescription = dayDescription
            },
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                formatWeekdayShort(day, locale),
                style = MaterialTheme.typography.bodyMedium,
                color = if (isToday) accent else AppTheme.colors.muted,
                modifier = Modifier.clearAndSetSemantics { },
            )
            Spacer(Modifier.width(4.dp))
            Box(
                Modifier
                    .size(28.dp)
                    .background(if (isToday) accent else Color.Transparent, CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    day.dayOfMonth.toString(),
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.SemiBold,
                    color = if (isToday) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface,
                    modifier = Modifier.clearAndSetSemantics { },
                )
            }
        }
        DayLoadLine(load)
        if (deadlines.isNotEmpty()) {
            var open by remember { mutableStateOf(false) }
            val description = pluralStringResource(R.plurals.cd_planner_day_deadlines, deadlines.size, deadlines.size) +
                ": " + deadlines.joinToString(", ") { it.title }
            Box {
                Row(
                    Modifier
                        .clip(RoundedCornerShape(8.dp))
                        .clickable { if (deadlines.size == 1) onOpenTask(deadlines[0].taskId) else open = true }
                        .minimumInteractiveComponentSize()
                        .padding(horizontal = 4.dp)
                        .semantics(mergeDescendants = true) { contentDescription = description },
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(
                        Icons.Outlined.Flag,
                        contentDescription = null,
                        tint = AppTheme.colors.priority(deadlines.minOf { it.priority }),
                        modifier = Modifier.size(16.dp),
                    )
                    Spacer(Modifier.width(2.dp))
                    Text(
                        if (showTitle && deadlines.size == 1) deadlines[0].title else deadlines.size.toString(),
                        style = MaterialTheme.typography.bodyMedium,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.clearAndSetSemantics { },
                    )
                }
                DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
                    deadlines.forEach { deadline ->
                        DropdownMenuItem(
                            text = { Text(deadline.title, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                            leadingIcon = {
                                Icon(Icons.Outlined.Flag, contentDescription = null, tint = AppTheme.colors.priority(deadline.priority))
                            },
                            onClick = { open = false; onOpenTask(deadline.taskId) },
                        )
                    }
                }
            }
        }
    }
}

/** Summe/Kapazität des Tages; überbucht: Warnfarbe, Symbol und Text (nicht nur Farbe). */
@Composable
private fun DayLoadLine(load: DayLoad) {
    val planned = load.plannedMin
    val capacity = load.capacityMin
    val shown = if (capacity > 0) "${formatLoad(planned)} / ${formatLoad(capacity)}" else formatLoad(planned)
    val description = when {
        load.over -> stringResource(
            R.string.cd_planner_day_over, formatDuration(planned), formatDuration(capacity), formatDuration(planned - capacity),
        )
        capacity > 0 -> stringResource(R.string.cd_planner_day_load, formatDuration(planned), formatDuration(capacity))
        else -> stringResource(R.string.cd_planner_day_load_no_capacity, formatDuration(planned))
    }
    val color = if (load.over) MaterialTheme.colorScheme.error else AppTheme.colors.muted
    Row(
        Modifier.semantics(mergeDescendants = true) { contentDescription = description },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
    ) {
        if (load.over) {
            Icon(Icons.Outlined.Warning, contentDescription = null, tint = color, modifier = Modifier.size(14.dp))
            Spacer(Modifier.width(2.dp))
        }
        Text(
            if (load.over) "$shown +${formatLoad(planned - capacity)}" else shown,
            style = MaterialTheme.typography.labelSmall,
            fontWeight = if (load.over) FontWeight.SemiBold else FontWeight.Normal,
            color = color,
            textAlign = TextAlign.Center,
            modifier = Modifier.clearAndSetSemantics { },
        )
    }
}

/**
 * Das Zeitraster: Stundenlinien, Blöcke, Deadline-Linien, Jetzt-Linie und die Vorschau beim
 * Ziehen. Wischen nach links/rechts blättert. [scrollToNow] zählt hoch, wenn (erneut) zur
 * aktuellen Uhrzeit gescrollt werden soll.
 */
@Composable
fun PlannerGrid(
    state: PlannerUiState,
    scrollState: ScrollState,
    drag: PlannerDragState,
    callbacks: PlannerCallbacks,
    scrollToNow: Int,
    onPrevious: () -> Unit,
    onNext: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val density = LocalDensity.current
    val currentPrevious by rememberUpdatedState(onPrevious)
    val currentNext by rememberUpdatedState(onNext)

    BoxWithConstraints(
        modifier
            .onGloballyPositioned { drag.gridBounds = it.boundsInRoot() }
            .clipToBounds()
            .pointerInput(Unit) {
                var total = 0f
                detectHorizontalDragGestures(
                    onDragStart = { total = 0f },
                    onDragEnd = {
                        val threshold = SwipeThreshold.toPx()
                        if (total > threshold) currentPrevious() else if (total < -threshold) currentNext()
                    },
                    onHorizontalDrag = { _, amount -> total += amount },
                )
            },
    ) {
        val viewportHeight = constraints.maxHeight
        val geometry = remember(state.startHour, state.days.size, constraints.maxWidth, density) {
            with(density) {
                PlannerGeometry(
                    startHour = state.startHour,
                    hourHeight = HourHeight.toPx(),
                    gutter = GutterWidth.toPx(),
                    dayWidth = (constraints.maxWidth - GutterWidth.toPx()) / state.days.size,
                    dayCount = state.days.size,
                    minBlockHeight = MinBlockHeight.toPx(),
                    handleHeight = HandleHeight.toPx(),
                    gap = BlockGap.toPx(),
                )
            }
        }
        SideEffect {
            drag.geometry = geometry
            drag.blocks = state.blocks
            drag.scroll = { scrollState.value }
        }

        // Beim Öffnen (und bei „Heute“) zur aktuellen Uhrzeit scrollen: „jetzt“ im oberen Drittel.
        var scrolledFor by rememberSaveable { mutableStateOf(-1) }
        // Ändert sich die erste Rasterstunde (z. B. ein früher Block kommt dazu), bleibt dieselbe
        // Uhrzeit oben sichtbar, statt dass der Inhalt um Stunden springt.
        var shownStartHour by rememberSaveable { mutableStateOf(geometry.startHour) }
        LaunchedEffect(scrollToNow, geometry.startHour) {
            if (scrolledFor != scrollToNow) {
                scrolledFor = scrollToNow
                shownStartHour = geometry.startHour
                scrollState.scrollTo((geometry.minuteToY(state.nowMinute) - viewportHeight / 3f).roundToInt().coerceAtLeast(0))
            } else if (shownStartHour != geometry.startHour) {
                val shift = (shownStartHour - geometry.startHour) * geometry.hourHeight
                shownStartHour = geometry.startHour
                scrollState.scrollTo((scrollState.value + shift).roundToInt().coerceAtLeast(0))
            }
        }

        // Am oberen/unteren Rand scrollt das Raster beim Ziehen mit (Randzone höchstens 1/6 der Höhe,
        // damit im Querformat die Mitte frei bleibt).
        val dragging = drag.source != null
        LaunchedEffect(dragging) {
            if (!dragging) return@LaunchedEffect
            val edge = minOf(with(density) { AutoScrollEdge.toPx() }, viewportHeight / 6f)
            while (true) {
                withFrameNanos { }
                val bounds = drag.gridBounds
                val y = drag.pointer.y
                if (!drag.enteredGrid || y < bounds.top || y > bounds.bottom) continue
                val speed = when {
                    y < bounds.top + edge -> -(bounds.top + edge - y) / edge
                    y > bounds.bottom - edge -> (y - (bounds.bottom - edge)) / edge
                    else -> 0f
                }
                if (speed != 0f) scrollState.scrollBy(speed * edge * 0.25f)
            }
        }

        val lineColor = AppTheme.colors.divider
        val todayTint = MaterialTheme.colorScheme.primary.copy(alpha = 0.05f)
        val todayIndex = state.todayIndex
        Box(
            Modifier
                .verticalScroll(scrollState)
                .fillMaxWidth()
                .height(with(density) { geometry.contentHeight.toDp() })
                .drawBehind {
                    if (todayIndex != null) {
                        drawRect(todayTint, topLeft = Offset(geometry.dayLeft(todayIndex), 0f), size = androidx.compose.ui.geometry.Size(geometry.dayWidth, size.height))
                    }
                    for (hour in state.startHour..23) {
                        val y = geometry.minuteToY(hour * 60)
                        drawLine(lineColor, Offset(geometry.gutter, y), Offset(size.width, y), strokeWidth = 1.dp.toPx())
                        val half = geometry.minuteToY(hour * 60 + 30)
                        drawLine(lineColor.copy(alpha = 0.45f), Offset(geometry.gutter, half), Offset(size.width, half), strokeWidth = 1.dp.toPx())
                    }
                    for (index in 0..state.days.size) {
                        val x = geometry.dayLeft(index)
                        drawLine(lineColor, Offset(x, 0f), Offset(x, size.height), strokeWidth = 1.dp.toPx())
                    }
                },
        ) {
            for (hour in state.startHour..23) {
                Text(
                    formatMinute(hour * 60),
                    style = MaterialTheme.typography.labelSmall,
                    color = AppTheme.colors.muted,
                    textAlign = TextAlign.End,
                    modifier = Modifier
                        .offset { IntOffset(0, geometry.minuteToY(hour * 60).roundToInt()) }
                        .width(GutterWidth)
                        .padding(top = 2.dp, end = 6.dp)
                        .clearAndSetSemantics { },
                )
            }

            val draggedId = (drag.source as? DragSource.Move)?.block?.blockId ?: (drag.source as? DragSource.Resize)?.block?.blockId
            state.blocks.forEach { block ->
                key(block.key) {
                    PlannerBlock(
                        block = block,
                        rect = geometry.rect(block.segment),
                        dimmed = block.blockId == draggedId,
                        callbacks = callbacks,
                        drag = drag,
                    )
                }
            }

            state.timedDeadlines.forEach { deadline ->
                key("d-" + deadline.taskId) {
                    DeadlineLine(deadline, geometry, callbacks.onOpenTask)
                }
            }

            if (todayIndex != null && state.nowMinute >= state.startHour * 60) {
                NowLine(geometry.rect(todayIndex, state.nowMinute, state.nowMinute))
            }

            val target = if (dragging) drag.target(geometry, scrollState.value) else null
            if (target != null && target.dayIndex in state.days.indices) {
                DragGhost(target, geometry)
            }
        }
    }
}

@Composable
private fun Modifier.at(rect: GridRect): Modifier {
    val density = LocalDensity.current
    return this
        .offset { IntOffset(rect.left.roundToInt(), rect.top.roundToInt()) }
        .size(with(density) { rect.width.coerceAtLeast(0f).toDp() }, with(density) { rect.height.coerceAtLeast(0f).toDp() })
}

/**
 * W27: screen-reader suffix for the origin of a block („, in Arbeit · Planung“ / „, im Eingang“);
 * W25: then „, abgehakt“ for a checked-off block. Appended to the time, so the order is title,
 * time, origin, checked off.
 */
@Composable
private fun blockOriginAndDone(block: BlockUi): String {
    val label = block.origin.label
    val origin = if (label == null) stringResource(R.string.cd_planner_origin_inbox) else stringResource(R.string.cd_planner_origin, label)
    return origin + if (block.done) stringResource(R.string.cd_planner_block_done) else ""
}

@Composable
private fun PlannerBlock(block: BlockUi, rect: GridRect, dimmed: Boolean, callbacks: PlannerCallbacks, drag: PlannerDragState) {
    var menuOpen by remember { mutableStateOf(false) }
    val density = LocalDensity.current
    val height: Dp = with(density) { rect.height.toDp() }
    val width: Dp = with(density) { rect.width.toDp() }
    val priorityColor = AppTheme.colors.priority(block.priority)
    val container = lerp(MaterialTheme.colorScheme.surface, priorityColor, BLOCK_TINT)
    val segment = block.segment
    val toggleDone = callbacks.onToggleBlockDone?.takeIf { !block.completed }
    val layout = blockLayout(height.value, width.value, block.completed).let { if (toggleDone == null) it.copy(showCircle = false) else it }
    // W25: a checked-off block looks like a block of a completed task (faded, struck through).
    val faded = block.completed || block.done

    val actionOpen = stringResource(R.string.planner_open_task)
    val actionComplete = stringResource(if (block.completed) R.string.action_reopen else R.string.action_complete)
    val actionMove = stringResource(R.string.planner_move)
    val actionRemove = stringResource(R.string.planner_remove_block)
    val actionSplit = stringResource(R.string.planner_split)
    val actionDone = stringResource(if (block.done) R.string.planner_block_reopen else R.string.planner_block_check)
    val split = callbacks.onSplitBlock?.takeIf { splitOptions(block.blockDurationMin).isNotEmpty() }
    val description = listOfNotNull(
        block.title,
        stringResource(R.string.cd_priority, block.priority),
        stringResource(R.string.cd_planner_block_time, formatMinute(segment.startMin), formatMinute(segment.endMin)) + blockOriginAndDone(block),
        if (block.completed) stringResource(R.string.cd_completed) else null,
    ).joinToString(". ")

    if (layout.showCircle) {
        DisposableEffect(block.key) { onDispose { drag.circleBounds.remove(block.key) } }
    } else {
        SideEffect { drag.circleBounds.remove(block.key) }
    }

    Box(
        Modifier
            .at(rect)
            .alpha(if (dimmed) 0.35f else if (faded) 0.5f else 1f)
            .clip(RoundedCornerShape(6.dp))
            .background(container)
            .clickable(onClickLabel = stringResource(R.string.cd_more_actions)) { menuOpen = true }
            .semantics(mergeDescendants = true) {
                contentDescription = description
                customActions = listOfNotNull(
                    toggleDone?.let { CustomAccessibilityAction(actionDone) { it(block.blockId); true } },
                    CustomAccessibilityAction(actionOpen) { callbacks.onOpenTask(block.taskId); true },
                    CustomAccessibilityAction(actionComplete) { callbacks.onToggleComplete(block.taskId); true },
                    CustomAccessibilityAction(actionMove) { callbacks.onMoveBlock(block.blockId); true },
                    split?.let { CustomAccessibilityAction(actionSplit) { it(block.blockId); true } },
                    CustomAccessibilityAction(actionRemove) { callbacks.onRemoveBlock(block.blockId); true },
                )
            },
    ) {
        Row(Modifier.fillMaxSize()) {
            Box(Modifier.width(BLOCK_BAR_DP.dp).fillMaxHeight().background(priorityColor))
            Column(
                Modifier
                    .padding(start = if (layout.showCircle) BlockCircleTextInset else 4.dp, end = 2.dp, top = if (height >= 24.dp) 2.dp else 0.dp)
                    .clearAndSetSemantics { },
            ) {
                Text(
                    block.title,
                    style = MaterialTheme.typography.labelMedium,
                    lineHeight = 15.sp,
                    color = MaterialTheme.colorScheme.onSurface,
                    textDecoration = if (faded) TextDecoration.LineThrough else null,
                    maxLines = layout.titleLines,
                    overflow = TextOverflow.Ellipsis,
                )
                if (layout.showTime) {
                    val narrow = width < 100.dp
                    Text(
                        if (narrow) formatMinute(segment.startMin) else formatMinuteRange(segment.startMin, segment.endMin),
                        style = MaterialTheme.typography.labelSmall,
                        // Gedämpft wäre auf der getönten Fläche unter 4,5:1 (P2 dunkel 4,3:1, AP22).
                        color = MaterialTheme.colorScheme.onSurface,
                        maxLines = 1,
                        overflow = TextOverflow.Clip,
                    )
                }
                if (layout.showOrigin) BlockOriginLine(block.origin)
            }
        }
        if (layout.showCircle && toggleDone != null) {
            BlockCircle(
                block = block,
                onToggle = { toggleDone(block.blockId) },
                modifier = Modifier
                    .padding(start = BLOCK_BAR_DP.dp)
                    .onGloballyPositioned { drag.circleBounds[block.key] = it.boundsInRoot() },
            )
        }
        if (segment.endsHere && height >= 28.dp) {
            // Griff: Ziehen am unteren Rand ändert die Dauer.
            Box(
                Modifier
                    .align(Alignment.BottomCenter)
                    .padding(bottom = 3.dp)
                    .size(width = 20.dp, height = 3.dp)
                    .background(priorityColor.copy(alpha = 0.7f), CircleShape),
            )
        }
        DropdownMenu(expanded = menuOpen, onDismissRequest = { menuOpen = false }) {
            if (toggleDone != null) {
                DropdownMenuItem(text = { Text(actionDone) }, onClick = { menuOpen = false; toggleDone(block.blockId) })
            }
            DropdownMenuItem(text = { Text(actionOpen) }, onClick = { menuOpen = false; callbacks.onOpenTask(block.taskId) })
            DropdownMenuItem(text = { Text(actionComplete) }, onClick = { menuOpen = false; callbacks.onToggleComplete(block.taskId) })
            DropdownMenuItem(text = { Text(actionMove) }, onClick = { menuOpen = false; callbacks.onMoveBlock(block.blockId) })
            if (split != null) {
                DropdownMenuItem(text = { Text(actionSplit) }, onClick = { menuOpen = false; split(block.blockId) })
            }
            DropdownMenuItem(text = { Text(actionRemove) }, onClick = { menuOpen = false; callbacks.onRemoveBlock(block.blockId) })
        }
    }
}

/** Start of the block text when the circle is shown: circle (2 + 16 dp) plus a gap, after the bar. */
private val BlockCircleTextInset = 22.dp

/** Share of the block tint in its background (also used by the contrast test). */
internal const val BLOCK_TINT = 0.18f

/**
 * W27: “muted” text on a tinted block. Plain `muted` would fall below 4.5:1 on some tints
 * (AP22), so it is mixed with the text color; ThemeColorsTest checks the contrast.
 */
internal fun blockMutedColor(onSurface: Color, muted: Color): Color = lerp(muted, onSurface, 0.45f)

/**
 * W25: circle to check off a single block, like the tray ring (border in the priority color, fill
 * 15 %), filled with a checkmark when checked off. A switch „Block abhaken“ for screen readers.
 * The touch target is [BLOCK_CIRCLE_TARGET_DP] square; the circle sits in its top left corner.
 */
@Composable
private fun BlockCircle(block: BlockUi, onToggle: () -> Unit, modifier: Modifier) {
    val color = AppTheme.colors.priority(block.priority)
    val label = stringResource(R.string.planner_block_check)
    Box(
        modifier
            .size(BLOCK_CIRCLE_TARGET_DP.dp)
            .toggleable(value = block.done, role = Role.Switch, onValueChange = { onToggle() })
            .semantics { contentDescription = label },
        contentAlignment = Alignment.TopStart,
    ) {
        Box(
            Modifier
                .padding(start = 2.dp, top = 2.dp)
                .size(16.dp)
                .clip(CircleShape)
                .background(if (block.done) color else color.copy(alpha = 0.15f))
                .border(1.5.dp, color, CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            if (block.done) {
                Icon(Icons.Filled.Check, contentDescription = null, tint = MaterialTheme.colorScheme.surface, modifier = Modifier.size(12.dp))
            }
        }
    }
}

/** W27: origin line: folder icon in the project color (Inbox icon) and „Projekt · Abschnitt“, one line, cut with „…“. */
@Composable
private fun BlockOriginLine(origin: BlockOrigin) {
    val color = blockMutedColor(MaterialTheme.colorScheme.onSurface, AppTheme.colors.muted)
    Row(verticalAlignment = Alignment.CenterVertically) {
        if (origin.inbox) {
            Icon(Icons.Outlined.Inbox, contentDescription = null, tint = color, modifier = Modifier.size(14.dp))
        } else {
            ProjectFolderIcon(origin.color, size = 14.dp)
        }
        Spacer(Modifier.width(2.dp))
        Text(
            origin.label ?: stringResource(R.string.nav_inbox),
            style = MaterialTheme.typography.labelSmall,
            color = color,
            maxLines = 1,
            softWrap = false,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

/** Deadline mit Uhrzeit: Linie über die Tagesspalte, rechts ein Fähnchen mit Titel (öffnet die Aufgabe). */
@Composable
private fun DeadlineLine(deadline: DeadlineUi, geometry: PlannerGeometry, onOpenTask: (String) -> Unit) {
    val minute = deadline.minute ?: return
    val color = AppTheme.colors.priority(deadline.priority)
    val density = LocalDensity.current
    val y = geometry.minuteToY(minute)
    val left = geometry.dayLeft(deadline.dayIndex)
    val description = stringResource(R.string.cd_planner_deadline_timed, formatMinute(minute), deadline.title)
    Box(
        Modifier
            .offset { IntOffset(left.roundToInt(), (y - 1.dp.toPx()).roundToInt()) }
            .size(with(density) { geometry.dayWidth.toDp() }, 2.dp)
            .background(color),
    )
    Box(
        Modifier
            .offset { IntOffset(left.roundToInt(), y.roundToInt()) }
            .width(with(density) { geometry.dayWidth.toDp() }),
        contentAlignment = Alignment.TopEnd,
    ) {
        Row(
            Modifier
                .clip(RoundedCornerShape(bottomStart = 6.dp, bottomEnd = 6.dp))
                .background(MaterialTheme.colorScheme.surface.copy(alpha = 0.92f))
                .clickable { onOpenTask(deadline.taskId) }
                .padding(horizontal = 4.dp, vertical = 1.dp)
                .semantics(mergeDescendants = true) { contentDescription = description },
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(Icons.Outlined.Flag, contentDescription = null, tint = color, modifier = Modifier.size(12.dp))
            Spacer(Modifier.width(2.dp))
            Text(
                deadline.title,
                style = MaterialTheme.typography.labelSmall,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.clearAndSetSemantics { },
            )
        }
    }
}

@Composable
private fun NowLine(rect: GridRect) {
    val color = MaterialTheme.colorScheme.primary
    val density = LocalDensity.current
    Box(
        Modifier
            .offset { IntOffset(rect.left.roundToInt(), (rect.top - 1.dp.toPx()).roundToInt()) }
            .size(with(density) { rect.width.toDp() }, 2.dp)
            .background(color),
    )
    Box(
        Modifier
            .offset { IntOffset((rect.left - 4.dp.toPx()).roundToInt(), (rect.top - 4.dp.toPx()).roundToInt()) }
            .size(8.dp)
            .background(color, CircleShape),
    )
}

/** Vorschau beim Ziehen: wohin der Block fällt, mit Uhrzeit. */
@Composable
private fun DragGhost(target: GridTarget, geometry: PlannerGeometry) {
    val color = MaterialTheme.colorScheme.primary
    Box(
        Modifier
            .at(geometry.rect(target.dayIndex, target.startMin, target.endMin))
            .clip(RoundedCornerShape(6.dp))
            .background(color.copy(alpha = 0.22f))
            .border(1.5.dp, color, RoundedCornerShape(6.dp))
            .clearAndSetSemantics { },
    ) {
        Text(
            formatMinuteRange(target.startMin, target.endMin),
            style = MaterialTheme.typography.labelSmall,
            fontWeight = FontWeight.SemiBold,
            color = MaterialTheme.colorScheme.onSurface,
            maxLines = 1,
            overflow = TextOverflow.Clip,
            modifier = Modifier.padding(horizontal = 6.dp),
        )
    }
}

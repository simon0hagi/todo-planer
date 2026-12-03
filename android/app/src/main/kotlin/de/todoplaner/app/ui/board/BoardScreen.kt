package de.todoplaner.app.ui.board

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.scrollBy
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Label
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.outlined.Checklist
import androidx.compose.material.icons.outlined.Event
import androidx.compose.material.icons.outlined.EventBusy
import androidx.compose.material.icons.outlined.ExpandLess
import androidx.compose.material.icons.outlined.Flag
import androidx.compose.material.icons.outlined.MoreVert
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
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
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.isTraversalGroup
import androidx.compose.ui.semantics.traversalIndex
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.toSize
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import de.todoplaner.app.R
import de.todoplaner.app.ui.common.LocalEditorOpener
import de.todoplaner.app.ui.common.appViewModel
import de.todoplaner.app.ui.common.dateWords
import de.todoplaner.app.ui.format.formatDeadline
import de.todoplaner.app.ui.format.formatLongDate
import de.todoplaner.app.ui.format.formatRelativeDate
import de.todoplaner.app.ui.list.CompleteCircle
import de.todoplaner.app.ui.list.ExcerptText
import de.todoplaner.app.ui.nav.EditorRoute
import de.todoplaner.app.ui.theme.AppTheme
import java.time.LocalDate
import kotlin.math.roundToInt

/** Rand des Boards und Abstand zwischen den Kacheln (W23). */
private val BoardPadding = 12.dp
private val TileGap = TILE_GAP_DP.dp
private val EdgeZone = 48.dp

/** Platz der Kachel in der Abschnittsreihenfolge für TalkBack, auch wenn die Kacheln versetzt stehen (W23). */
private fun Modifier.tileOrder(index: Int): Modifier = semantics {
    isTraversalGroup = true
    traversalIndex = index.toFloat()
}

/**
 * Kacheln wie Google Keep (W23): [columns] gleich breite Spalten, jede Kachel in Abschnittsreihenfolge
 * in die gerade kürzeste Spalte ([TileArranger], während des Ziehens fest). Die Kinder bleiben in
 * Abschnittsreihenfolge (Fokus und TalkBack), nur ihre Lage folgt der Verteilung.
 */
@Composable
private fun TileGrid(keys: List<String>, columns: Int, dragging: Boolean, arranger: TileArranger, content: @Composable () -> Unit) {
    Layout(content = content, modifier = Modifier.fillMaxWidth().semantics { isTraversalGroup = true }) { measurables, constraints ->
        val gap = TileGap.roundToPx()
        val n = columns.coerceAtLeast(1)
        val width = constraints.maxWidth
        val tileWidth = ((width - gap * (n - 1)) / n).coerceAtLeast(0)
        val placeables = measurables.map { it.measure(Constraints(minWidth = tileWidth, maxWidth = tileWidth)) }
        val tileKeys = if (keys.size == placeables.size) keys else placeables.indices.map { "#$it" }
        val result = arranger.arrange(tileKeys, placeables.map { it.height.toFloat() }, n, gap.toFloat(), dragging)
        layout(width, result.height.roundToInt()) {
            placeables.forEachIndexed { i, p ->
                val place = result.placements[i]
                p.place(place.column * (tileWidth + gap), place.top.roundToInt())
            }
        }
    }
}

/** Was die Projektansicht für Abschnitte beisteuert (Logik der Listenansicht). */
class BoardSectionCallbacks(
    val onAddSection: () -> Unit,
    val onRename: (sectionId: String, name: String) -> Unit,
    val onMove: (sectionId: String, delta: Int) -> Unit,
    val onDelete: (sectionId: String) -> Unit,
)

/**
 * Board eines Projekts (O5, AP14): Spalten = „Ohne Abschnitt“ + Abschnitte, Karten = offene
 * Aufgaben ohne Elternaufgabe. Langes Drücken hebt eine Karte an; Loslassen in einer Spalte
 * ändert Abschnitt und Reihenfolge (mit Rückgängig, die Leiste wird von TalkBack angesagt).
 * Ohne Ziehen: Kartenmenü bzw. TalkBack-Aktionen „Nach oben/unten“ und „Verschieben nach …“.
 * Archivierte Projekte: nur lesend (Antippen öffnet den Editor).
 */
@Composable
fun ProjectBoard(projectId: String, readOnly: Boolean, sections: BoardSectionCallbacks, modifier: Modifier = Modifier) {
    val vm = appViewModel(key = "board-$projectId") { BoardViewModel(projectId, it) }
    val state by vm.state.collectAsStateWithLifecycle()
    val editor = LocalEditorOpener.current
    val quickAdd = de.todoplaner.app.ui.quickadd.LocalQuickAdd.current
    val haptics = LocalHapticFeedback.current
    val density = LocalDensity.current
    val drag = remember { BoardDragState() }
    val vScroll = rememberScrollState()
    // W23: Spaltenzuordnung der Kacheln, während des Ziehens fest.
    val arranger = remember { TileArranger() }
    var moveDialogFor by rememberSaveable { mutableStateOf<String?>(null) }
    // Aufgeklappte Karten (W11): bleiben offen, bis man sie zuklappt oder die Seite verlässt.
    var expandedCards by remember { mutableStateOf(emptySet<String>()) }

    val unsectionedName = stringResource(R.string.board_unsectioned)
    val movedSame = stringResource(R.string.board_moved_same)
    val movedTo = stringResource(R.string.board_moved_to)
    val message: (MovePlace, String?) -> String = { place, name ->
        if (place.sameColumn) movedSame.format(place.position, place.count)
        else movedTo.format(name ?: unsectionedName, place.position, place.count)
    }
    val currentMessage by rememberUpdatedState(message)

    val dragging = drag.draggingId != null
    val shown = state.columns.filter { it.sectionId != null || state.showUnsectioned || dragging }

    BoxWithConstraints(
        modifier
            .fillMaxSize()
            .onGloballyPositioned { drag.bounds = Rect(it.positionInRoot(), it.size.toSize()) }
            .boardDragGestures(
                drag,
                enabled = !readOnly,
                onLift = { haptics.performHapticFeedback(HapticFeedbackType.LongPress) },
                onDrop = { id, target -> vm.move(id, target, currentMessage) },
            ),
    ) {
        // W23: breit (Fenster ab 600 dp) mehrere Spalten zu mindestens 300 dp, am Handy eine Spalte.
        val wide = LocalConfiguration.current.screenWidthDp >= BOARD_WIDE_MIN_DP
        val columns = if (wide) tileColumnCount((maxWidth - BoardPadding * 2).value) else 1

        // Beim Ziehen am oberen und unteren Rand senkrecht mitscrollen (W23).
        LaunchedEffect(dragging) {
            if (!dragging) return@LaunchedEffect
            val edge = with(density) { EdgeZone.toPx() }
            val maxStep = with(density) { 16.dp.toPx() }
            while (true) {
                withFrameNanos { }
                val p = drag.pointer
                val b = drag.bounds
                val dy = when {
                    p.y < b.top + edge -> -(b.top + edge - p.y) / edge
                    p.y > b.bottom - edge -> (p.y - (b.bottom - edge)) / edge
                    else -> 0f
                }
                if (dy != 0f) vScroll.scrollBy(dy.coerceIn(-1f, 1f) * maxStep)
                drag.updateTarget()
            }
        }

        Column(
            Modifier
                .fillMaxSize()
                .verticalScroll(vScroll)
                .padding(horizontal = BoardPadding, vertical = 8.dp),
        ) {
            TileGrid(
                keys = boardTileKeys(shown.map { it.sectionId }, readOnly),
                columns = columns,
                dragging = dragging,
                arranger = arranger,
            ) {
                shown.forEachIndexed { tileIndex, column ->
                    BoardColumnView(
                        column = column,
                        unsectionedName = unsectionedName,
                        today = state.today,
                        readOnly = readOnly,
                        drag = drag,
                        modifier = Modifier.tileOrder(tileIndex),
                        onAddTask = {
                            // AP26: Schnelleingabe mit diesem Abschnitt; ohne das schwebende „+“ blendet sie nur ein.
                            val route = EditorRoute(projectId = projectId, sectionId = column.sectionId)
                            if (quickAdd != null) quickAdd.open(route, origin = null)
                            else editor.open(route.copy(nonce = System.nanoTime()))
                        },
                        onOpen = { editor.open(EditorRoute(taskId = it)) },
                        onToggleComplete = vm::toggleComplete,
                        onStep = { id, delta -> vm.step(id, delta, currentMessage) },
                        onMoveTo = { moveDialogFor = it },
                        onDelete = vm::delete,
                        sections = sections,
                        cardExtras = CardExtras(
                            expanded = expandedCards,
                            onToggleExpanded = { id -> expandedCards = if (id in expandedCards) expandedCards - id else expandedCards + id },
                            onDuplicate = { id ->
                                vm.duplicate(id) { copy -> editor.open(EditorRoute(taskId = copy, selectTitle = true, nonce = System.nanoTime())) }
                            },
                        ),
                    )
                }
                // „Abschnitt hinzufügen“ ist die letzte Kachel.
                if (!readOnly) {
                    TextButton(
                        onClick = sections.onAddSection,
                        modifier = Modifier.tileOrder(shown.size).fillMaxWidth().heightIn(min = 48.dp),
                    ) {
                        Icon(Icons.Filled.Add, contentDescription = null)
                        Spacer(Modifier.width(8.dp))
                        Text(stringResource(R.string.section_new), modifier = Modifier.weight(1f))
                    }
                }
            }
            // Platz für die schwebende „+“-Schaltfläche.
            Spacer(Modifier.height(72.dp))
        }

        // Angehobene Karte folgt dem Finger.
        val draggedId = drag.draggingId
        val dragged = draggedId?.let { id -> state.columns.firstNotNullOfOrNull { c -> c.cards.firstOrNull { it.id == id } } }
        if (dragged != null) {
            val origin = drag.bounds.topLeft
            Surface(
                shape = RoundedCornerShape(8.dp),
                shadowElevation = 8.dp,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary),
                modifier = Modifier
                    .offset { IntOffset((drag.pointer.x - drag.grab.x - origin.x).roundToInt(), (drag.pointer.y - drag.grab.y - origin.y).roundToInt()) }
                    .width(with(density) { drag.cardWidth.toDp() })
                    .graphicsLayer { rotationZ = 2f }
                    .clearAndSetSemantics { },
            ) {
                Text(
                    dragged.title,
                    style = MaterialTheme.typography.bodyLarge,
                    maxLines = 3,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 14.dp),
                )
            }
        }
    }

    moveDialogFor?.let { taskId ->
        val card = state.columns.firstNotNullOfOrNull { c -> c.cards.firstOrNull { it.id == taskId } }
        if (card == null) {
            LaunchedEffect(Unit) { moveDialogFor = null }
        } else {
            MoveToDialog(
                card = card,
                columns = state.columns,
                unsectionedName = unsectionedName,
                onMove = { sectionId -> moveDialogFor = null; vm.move(taskId, CardTarget(sectionId, null), currentMessage) },
                onDismiss = { moveDialogFor = null },
            )
        }
    }
}

@Composable
private fun BoardColumnView(
    column: BoardColumnUi,
    unsectionedName: String,
    today: LocalDate,
    readOnly: Boolean,
    drag: BoardDragState,
    modifier: Modifier,
    onAddTask: () -> Unit,
    onOpen: (String) -> Unit,
    onToggleComplete: (String) -> Unit,
    onStep: (String, Int) -> Unit,
    onMoveTo: (String) -> Unit,
    onDelete: (String) -> Unit,
    sections: BoardSectionCallbacks,
    cardExtras: CardExtras,
) {
    val name = column.name ?: unsectionedName
    val key = column.sectionId
    DisposableEffect(key) {
        onDispose { drag.columnBounds.remove(key) }
    }
    val target = drag.target?.takeIf { drag.draggingId != null && it.sectionId == column.sectionId }
    val shape = RoundedCornerShape(8.dp)
    // W23: Kachel in voller Höhe, ohne inneres Scrollen; das Board scrollt als Ganzes.
    Column(
        modifier
            .fillMaxWidth()
            .clip(shape)
            .background(MaterialTheme.colorScheme.surface)
            .border(if (target != null) 2.dp else 1.dp, if (target != null) MaterialTheme.colorScheme.primary else AppTheme.colors.divider, shape)
            .onGloballyPositioned { drag.columnBounds[key] = it.boundsInRoot() },
    ) {
        ColumnHeader(column, name, readOnly, onAddTask, sections)
        Column(
            Modifier
                .fillMaxWidth()
                .padding(horizontal = 8.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            var shownIndex = 0
            column.cards.forEachIndexed { i, card ->
                val isDragged = card.id == drag.draggingId
                if (!isDragged && target?.index == shownIndex) DropMarker()
                BoardCard(
                    card = card,
                    position = i,
                    count = column.cards.size,
                    columnName = name,
                    sectionId = column.sectionId,
                    today = today,
                    readOnly = readOnly,
                    dragged = isDragged,
                    drag = drag,
                    onOpen = onOpen,
                    onToggleComplete = onToggleComplete,
                    onStep = onStep,
                    onMoveTo = onMoveTo,
                    onDelete = onDelete,
                    extras = cardExtras,
                )
                if (!isDragged) shownIndex++
            }
            val index = target?.index
            if (index != null && index >= shownIndex) DropMarker()
            if (column.cards.isEmpty() && target == null) {
                Text(
                    stringResource(R.string.board_empty_column),
                    style = MaterialTheme.typography.bodyMedium,
                    color = AppTheme.colors.muted,
                    modifier = Modifier.fillMaxWidth().padding(vertical = 16.dp),
                    textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                )
            }
            if (!readOnly) {
                val addDescription = stringResource(R.string.cd_board_add_task, name)
                TextButton(
                    onClick = onAddTask,
                    modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp).semantics { contentDescription = addDescription },
                ) {
                    Icon(Icons.Filled.Add, contentDescription = null)
                    Spacer(Modifier.width(8.dp))
                    Text(stringResource(R.string.board_add_task), modifier = Modifier.weight(1f))
                }
            }
        }
    }
}

@Composable
private fun DropMarker() {
    Box(
        Modifier
            .fillMaxWidth()
            .height(4.dp)
            .clip(RoundedCornerShape(2.dp))
            .background(MaterialTheme.colorScheme.primary)
            .clearAndSetSemantics { },
    )
}

@Composable
private fun ColumnHeader(column: BoardColumnUi, name: String, readOnly: Boolean, onAddTask: () -> Unit, sections: BoardSectionCallbacks) {
    val description = pluralStringResource(R.plurals.cd_board_column, column.cards.size, name, column.cards.size)
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .padding(start = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Row(
            Modifier.weight(1f).semantics(mergeDescendants = true) {
                heading()
                contentDescription = description
            },
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                name,
                style = MaterialTheme.typography.titleMedium,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f, fill = false),
            )
            Spacer(Modifier.width(8.dp))
            Text(column.cards.size.toString(), style = MaterialTheme.typography.bodyMedium, color = AppTheme.colors.muted)
        }
        val sectionId = column.sectionId
        if (sectionId != null && !readOnly) {
            var open by remember { mutableStateOf(false) }
            Box {
                IconButton(onClick = { open = true }) {
                    Icon(Icons.Outlined.MoreVert, contentDescription = stringResource(R.string.cd_section_menu, name))
                }
                DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
                    DropdownMenuItem(text = { Text(stringResource(R.string.action_new_task)) }, onClick = { open = false; onAddTask() })
                    DropdownMenuItem(text = { Text(stringResource(R.string.section_rename)) }, onClick = { open = false; sections.onRename(sectionId, name) })
                    if (column.canMoveLeft) {
                        DropdownMenuItem(text = { Text(stringResource(R.string.board_move_forward)) }, onClick = { open = false; sections.onMove(sectionId, -1) })
                    }
                    if (column.canMoveRight) {
                        DropdownMenuItem(text = { Text(stringResource(R.string.board_move_back)) }, onClick = { open = false; sections.onMove(sectionId, 1) })
                    }
                    DropdownMenuItem(
                        text = { Text(stringResource(R.string.action_delete), color = MaterialTheme.colorScheme.error) },
                        onClick = { open = false; sections.onDelete(sectionId) },
                    )
                }
            }
        } else {
            Spacer(Modifier.size(48.dp))
        }
    }
}

@Composable
private fun BoardCard(
    card: BoardCardUi,
    position: Int,
    count: Int,
    columnName: String,
    sectionId: String?,
    today: LocalDate,
    readOnly: Boolean,
    dragged: Boolean,
    drag: BoardDragState,
    onOpen: (String) -> Unit,
    onToggleComplete: (String) -> Unit,
    onStep: (String, Int) -> Unit,
    onMoveTo: (String) -> Unit,
    onDelete: (String) -> Unit,
    extras: CardExtras,
) {
    var menuOpen by remember { mutableStateOf(false) }
    val expanded = card.id in extras.expanded && card.subtasks.isNotEmpty()
    val words = dateWords()
    val muted = AppTheme.colors.muted
    val prioColor = AppTheme.colors.priority(card.priority)

    val actionComplete = stringResource(R.string.action_complete)
    val actionUp = stringResource(R.string.action_move_up)
    val actionDown = stringResource(R.string.action_move_down)
    val actionMoveTo = stringResource(R.string.board_move_to)
    val actionEdit = stringResource(R.string.action_edit)
    val actionDelete = stringResource(R.string.action_delete)
    val actionDuplicate = stringResource(R.string.action_duplicate)
    val subtasksLabel = stringResource(
        if (expanded) R.string.cd_board_subtasks_hide else R.string.cd_board_subtasks_show,
        card.subtasksDone,
        card.subtasksTotal,
    )
    val description = buildList {
        add(card.title)
        card.excerpt?.let { add(it.lines.joinToString(" ")) }
        add(stringResource(R.string.cd_priority, card.priority))
        card.startsOn?.let { add(stringResource(R.string.cd_visible_from, formatLongDate(it, today, words.locale))) }
        card.deadlineDate?.let { date ->
            add(stringResource(R.string.cd_deadline, formatDeadline(date, card.deadlineTime, today, words)))
            if (card.overdue) add(stringResource(R.string.cd_overdue))
        }
        if (card.subtasksTotal > 0) add(pluralStringResource(R.plurals.cd_subtasks, card.subtasksTotal, card.subtasksDone, card.subtasksTotal))
        if (card.labels.isNotEmpty()) add(stringResource(R.string.cd_labels, card.labels.joinToString(", ") { it.name }))
        add(stringResource(R.string.cd_board_place, position + 1, count, columnName))
    }.joinToString(". ")

    DisposableEffect(card.id) {
        onDispose { drag.cardBounds.remove(card.id) }
    }
    Column(
        Modifier
            .fillMaxWidth()
            .onGloballyPositioned {
                drag.cardBounds[card.id] = CardBounds(sectionId, Rect(it.positionInRoot(), it.size.toSize()), it.boundsInRoot())
            }
            .alpha(if (dragged) 0.4f else 1f)
            .clip(RoundedCornerShape(8.dp))
            .background(MaterialTheme.colorScheme.background)
            .border(1.dp, AppTheme.colors.divider, RoundedCornerShape(8.dp)),
    ) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 56.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.width(4.dp).height(56.dp).background(prioColor))
        if (!readOnly) {
            CompleteCircle(card.priority, completed = false, title = card.title, onClick = { onToggleComplete(card.id) })
        } else {
            Spacer(Modifier.width(12.dp))
        }
        Column(
            Modifier
                .weight(1f)
                .clickable(onClickLabel = actionEdit) { onOpen(card.id) }
                .padding(vertical = 10.dp)
                .semantics(mergeDescendants = true) {
                    contentDescription = description
                    if (!readOnly) {
                        customActions = buildList {
                            add(CustomAccessibilityAction(actionComplete) { onToggleComplete(card.id); true })
                            if (position > 0) add(CustomAccessibilityAction(actionUp) { onStep(card.id, -1); true })
                            if (position < count - 1) add(CustomAccessibilityAction(actionDown) { onStep(card.id, 1); true })
                            add(CustomAccessibilityAction(actionMoveTo) { onMoveTo(card.id); true })
                            add(CustomAccessibilityAction(actionDuplicate) { extras.onDuplicate(card.id); true })
                        }
                    }
                },
        ) {
            Text(
                card.title,
                style = MaterialTheme.typography.bodyLarge,
                // Vor dem Start („Sichtbar ab“) blass wie Erledigtes, ohne Durchstreichen (AP25).
                color = if (card.startsOn != null) muted else MaterialTheme.colorScheme.onBackground,
                maxLines = 4,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.clearAndSetSemantics { },
            )
            card.excerpt?.let { ExcerptText(it, Modifier.clearAndSetSemantics { }, plainMaxLines = 2) }
            val hasMeta = card.priority < 4 || card.deadlineDate != null || card.subtasksTotal > 0 || card.labels.isNotEmpty() ||
                card.startsOn != null
            if (hasMeta) {
                // Ohne eigene Semantik bis auf den Zähler der Unteraufgaben (W11: Schaltfläche zum Aufklappen).
                val hidden = Modifier.clearAndSetSemantics { }
                FlowRow(
                    Modifier.padding(top = 2.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    card.startsOn?.let { start ->
                        Text(
                            stringResource(R.string.visible_from_row, formatRelativeDate(start, today, words)),
                            style = MaterialTheme.typography.bodyMedium,
                            color = muted,
                            maxLines = 1,
                            modifier = hidden,
                        )
                    }
                    if (card.priority < 4) MetaItem(Icons.Outlined.Flag, "P${card.priority}", muted, iconTint = prioColor, modifier = hidden)
                    card.deadlineDate?.let { date ->
                        val color = when {
                            card.overdue -> AppTheme.colors.overdue
                            date == today -> MaterialTheme.colorScheme.primary
                            else -> muted
                        }
                        MetaItem(
                            if (card.overdue) Icons.Outlined.EventBusy else Icons.Outlined.Event,
                            formatDeadline(date, card.deadlineTime, today, words),
                            color,
                            modifier = hidden,
                        )
                    }
                    if (card.subtasksTotal > 0) {
                        MetaItem(
                            if (expanded) Icons.Outlined.ExpandLess else Icons.Outlined.Checklist,
                            "${card.subtasksDone}/${card.subtasksTotal}",
                            if (expanded) MaterialTheme.colorScheme.primary else muted,
                            modifier = Modifier
                                .clip(RoundedCornerShape(4.dp))
                                .clickable(role = Role.Button) { extras.onToggleExpanded(card.id) }
                                .heightIn(min = 32.dp)
                                .padding(horizontal = 4.dp)
                                .clearAndSetSemantics {
                                    contentDescription = subtasksLabel
                                    role = Role.Button
                                    onClick(subtasksLabel) { extras.onToggleExpanded(card.id); true }
                                },
                        )
                    }
                    card.labels.forEach { MetaItem(Icons.AutoMirrored.Outlined.Label, it.name, muted, iconTint = AppTheme.colors.key(it.color), modifier = hidden) }
                }
            }
        }
        Box {
            IconButton(onClick = { menuOpen = true }) {
                Icon(Icons.Outlined.MoreVert, contentDescription = stringResource(R.string.cd_task_menu, card.title))
            }
            DropdownMenu(expanded = menuOpen, onDismissRequest = { menuOpen = false }) {
                DropdownMenuItem(text = { Text(actionEdit) }, onClick = { menuOpen = false; onOpen(card.id) })
                if (!readOnly) {
                    if (position > 0) DropdownMenuItem(text = { Text(actionUp) }, onClick = { menuOpen = false; onStep(card.id, -1) })
                    if (position < count - 1) DropdownMenuItem(text = { Text(actionDown) }, onClick = { menuOpen = false; onStep(card.id, 1) })
                    DropdownMenuItem(text = { Text(actionMoveTo) }, onClick = { menuOpen = false; onMoveTo(card.id) })
                    DropdownMenuItem(text = { Text(actionDuplicate) }, onClick = { menuOpen = false; extras.onDuplicate(card.id) })
                    DropdownMenuItem(
                        text = { Text(actionDelete, color = MaterialTheme.colorScheme.error) },
                        onClick = { menuOpen = false; onDelete(card.id) },
                    )
                }
            }
        }
    }
    if (expanded) {
        card.subtasks.forEach { sub ->
            BoardSubtaskRow(sub, readOnly, onOpen = { onOpen(sub.id) }, onToggleComplete = { onToggleComplete(sub.id) })
        }
    }
    }
}

/** Aufgeklappte Unteraufgabe (W11): eingerückt, Erledigt-Kreis wie in der Liste, Titel öffnet den Editor. */
@Composable
private fun BoardSubtaskRow(sub: BoardSubtaskUi, readOnly: Boolean, onOpen: () -> Unit, onToggleComplete: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().padding(start = 20.dp).heightIn(min = 48.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        CompleteCircle(sub.priority, completed = sub.completed, title = sub.title, onClick = onToggleComplete, readOnly = readOnly)
        Text(
            sub.title,
            style = MaterialTheme.typography.bodyMedium,
            color = if (sub.completed) AppTheme.colors.muted else MaterialTheme.colorScheme.onBackground,
            textDecoration = if (sub.completed) TextDecoration.LineThrough else null,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier
                .weight(1f)
                .clickable(onClickLabel = stringResource(R.string.action_edit), onClick = onOpen)
                .padding(vertical = 12.dp, horizontal = 4.dp),
        )
    }
}

/** Aufklappen der Unteraufgaben (W11) und „Duplizieren“ (W9) für die Karten. */
internal class CardExtras(
    val expanded: Set<String>,
    val onToggleExpanded: (String) -> Unit,
    val onDuplicate: (String) -> Unit,
)

/** Prioritäts- und Labelfarben nur am Symbol, nie als Schriftfarbe (AP22b). */
@Composable
private fun MetaItem(icon: ImageVector, text: String, color: Color, iconTint: Color = color, modifier: Modifier = Modifier) {
    Row(modifier, verticalAlignment = Alignment.CenterVertically) {
        Icon(icon, contentDescription = null, tint = iconTint, modifier = Modifier.size(14.dp))
        Spacer(Modifier.width(4.dp))
        Text(text, style = MaterialTheme.typography.bodyMedium, color = color, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
private fun MoveToDialog(
    card: BoardCardUi,
    columns: List<BoardColumnUi>,
    unsectionedName: String,
    onMove: (String?) -> Unit,
    onDismiss: () -> Unit,
) {
    val current = columns.firstOrNull { c -> c.cards.any { it.id == card.id } }?.sectionId
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.board_move_to)) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState())) {
                Text(
                    stringResource(R.string.board_move_to_hint, card.title),
                    style = MaterialTheme.typography.bodyMedium,
                    color = AppTheme.colors.muted,
                    modifier = Modifier.padding(bottom = 8.dp),
                )
                columns.forEach { column ->
                    val isCurrent = column.sectionId == current
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .heightIn(min = 48.dp)
                            .clip(RoundedCornerShape(8.dp))
                            .clickable(enabled = !isCurrent) { onMove(column.sectionId) }
                            .padding(horizontal = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            column.name ?: unsectionedName,
                            style = MaterialTheme.typography.bodyLarge,
                            color = if (isCurrent) AppTheme.colors.muted else MaterialTheme.colorScheme.onSurface,
                            modifier = Modifier.weight(1f),
                        )
                        Text(
                            if (isCurrent) stringResource(R.string.board_current) else column.cards.size.toString(),
                            style = MaterialTheme.typography.bodyMedium,
                            color = AppTheme.colors.muted,
                        )
                    }
                }
            }
        },
        confirmButton = {},
        dismissButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.action_cancel)) } },
    )
}

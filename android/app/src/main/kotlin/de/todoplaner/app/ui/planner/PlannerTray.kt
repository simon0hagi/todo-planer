package de.todoplaner.app.ui.planner

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ChevronRight
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.DragIndicator
import androidx.compose.material.icons.outlined.ExpandLess
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.Inbox
import androidx.compose.material.icons.outlined.MoreVert
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.automirrored.outlined.Sort
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TextField
import androidx.compose.material3.TextFieldDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import de.todoplaner.app.R
import de.todoplaner.app.domain.planner.TrayGroup
import de.todoplaner.app.domain.planner.TrayGroupKind
import de.todoplaner.app.domain.planner.TraySort
import de.todoplaner.app.ui.common.ColorMarker
import de.todoplaner.app.ui.common.ColorMarkerIcon
import de.todoplaner.app.ui.common.ProjectFolderIcon
import de.todoplaner.app.ui.list.CompleteCircle
import de.todoplaner.app.ui.common.dateWords
import de.todoplaner.app.ui.common.rememberTextInput
import de.todoplaner.app.ui.format.formatDeadline
import de.todoplaner.core.logic.formatDuration
import de.todoplaner.app.ui.theme.AppTheme
import java.time.LocalDate

/** W24: visible hint and screen-reader text of a missed task, `null` if it is not missed. */
@Composable
private fun missedHint(candidate: CandidateUi, today: LocalDate): Pair<String, String>? {
    val date = candidate.missedDate ?: return null
    val time = candidate.missedTime ?: return null
    val words = dateWords()
    return formatMissed(date, time, today, words, stringResource(R.string.planner_missed)) to
        formatMissedSpoken(date, time, today, words.locale, stringResource(R.string.cd_planner_missed))
}

/** Deckkraft des Zieh-Griffs in der Ablage (W21). */
private const val TRAY_GRIP_ALPHA = 0.6f

/** Füllung des Prioritätsrings in der Ablage (W21). */
private const val TRAY_RING_FILL = 0.15f

/** Symbol vor einer Gruppe der Ablage (W21): Projekt ein Ordner, Eingang `null` (eigenes Symbol), Abschnitte keines. */
fun trayGroupMarker(kind: TrayGroupKind): ColorMarker? = when (kind) {
    TrayGroupKind.PROJECT -> ColorMarker.FOLDER
    TrayGroupKind.INBOX, TrayGroupKind.SECTION -> null
}

/**
 * Einplan-Liste: Aufgaben zum Hineinziehen (langes Drücken) oder zum Einplanen über das Menü.
 * [expanded] `false` zeigt nur die Kopfzeile. Sortierung „Deadline“ oder „Priorität“ (AP27, W7).
 */
@Composable
fun PlannerTray(
    state: PlannerUiState,
    drag: PlannerDragState,
    expanded: Boolean,
    onToggleExpanded: () -> Unit,
    onQuery: (String) -> Unit,
    onSchedule: (String) -> Unit,
    onOpenTask: (String) -> Unit,
    modifier: Modifier = Modifier,
    onSort: (TraySort) -> Unit = {},
    onToggleGroup: (String) -> Unit = {},
    /** Ring der Zeile (W21): Aufgabe erledigen wie in den Listen. */
    onComplete: (String) -> Unit = {},
) {
    var searching by rememberSaveable { mutableStateOf(false) }
    SideEffect { drag.candidates = state.candidates }

    Column(modifier.background(MaterialTheme.colorScheme.surface)) {
        Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).padding(start = 16.dp), verticalAlignment = Alignment.CenterVertically) {
            if (searching && expanded) {
                val focus = remember { FocusRequester() }
                LaunchedEffect(Unit) { focus.requestFocus() }
                val input = rememberTextInput(state.query)
                TextField(
                    value = input.text,
                    onValueChange = { onQuery(input.input(it)) },
                    placeholder = { Text(stringResource(R.string.search_hint)) },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                    colors = TextFieldDefaults.colors(
                        focusedContainerColor = Color.Transparent,
                        unfocusedContainerColor = Color.Transparent,
                        unfocusedIndicatorColor = MaterialTheme.colorScheme.outline,
                    ),
                    modifier = Modifier.weight(1f).focusRequester(focus),
                )
                IconButton(onClick = { searching = false; onQuery("") }) {
                    Icon(Icons.Outlined.Close, contentDescription = stringResource(R.string.action_clear_search))
                }
            } else {
                Text(
                    stringResource(R.string.planner_tray_title, state.candidates.size),
                    style = MaterialTheme.typography.titleSmall,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                if (expanded) {
                    SortChoice(state.traySort, onSort)
                    IconButton(onClick = { searching = true }) {
                        Icon(Icons.Outlined.Search, contentDescription = stringResource(R.string.search_hint))
                    }
                }
            }
            IconButton(onClick = onToggleExpanded) {
                Icon(
                    if (expanded) Icons.Outlined.ExpandMore else Icons.Outlined.ExpandLess,
                    contentDescription = stringResource(if (expanded) R.string.planner_tray_collapse else R.string.planner_tray_expand),
                )
            }
        }
        if (expanded) {
            Box(Modifier.fillMaxSize().onGloballyPositioned { drag.trayBounds = it.boundsInRoot() }) {
                if (state.candidates.isEmpty()) {
                    Text(
                        stringResource(if (state.query.isBlank()) R.string.planner_tray_empty else R.string.empty_search),
                        style = MaterialTheme.typography.bodyMedium,
                        color = AppTheme.colors.muted,
                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp),
                    )
                } else {
                    val draggedId = (drag.source as? DragSource.NewTask)?.candidate?.taskId
                    LazyColumn(Modifier.fillMaxSize()) {
                        item(key = "hint") {
                            Text(
                                stringResource(R.string.planner_tray_hint),
                                style = MaterialTheme.typography.labelMedium,
                                color = AppTheme.colors.muted,
                                modifier = Modifier.padding(horizontal = 16.dp, vertical = 2.dp),
                            )
                        }
                        val groups = state.trayGroups
                        if (groups == null) {
                            // Suche: flach, die Zeile zeigt ihren Ordner.
                            items(state.candidates, key = { it.taskId }) { candidate ->
                                CandidateRow(candidate, state.today, candidate.taskId == draggedId, drag, onSchedule, onOpenTask, onComplete, depth = 0, showFolder = true)
                            }
                        } else {
                            // AP28: Gruppen nach Ordner und Abschnitt; ein zugeklappter Ordner verbirgt auch seine Abschnitte.
                            for (group in groups) {
                                val open = group.key !in state.trayCollapsed
                                item(key = "group:${group.key}") { GroupHeader(group, open) { onToggleGroup(group.key) } }
                                if (!open) continue
                                items(group.items, key = { it.taskId }) { candidate ->
                                    CandidateRow(candidate, state.today, candidate.taskId == draggedId, drag, onSchedule, onOpenTask, onComplete, depth = 0, showFolder = false)
                                }
                                for (section in group.sections) {
                                    val sectionOpen = section.key !in state.trayCollapsed
                                    item(key = "group:${section.key}") { GroupHeader(section, sectionOpen) { onToggleGroup(section.key) } }
                                    if (!sectionOpen) continue
                                    items(section.items, key = { it.taskId }) { candidate ->
                                        CandidateRow(candidate, state.today, candidate.taskId == draggedId, drag, onSchedule, onOpenTask, onComplete, depth = 1, showFolder = false)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        } else {
            SideEffect { drag.trayBounds = androidx.compose.ui.geometry.Rect.Zero }
        }
    }
}

/** Kleines Auswahlfeld für die Sortierung im Kopf der Ablage. */
@Composable
private fun SortChoice(sort: TraySort, onSort: (TraySort) -> Unit) {
    var open by remember { mutableStateOf(false) }
    val label = sortLabel(sort)
    val description = stringResource(R.string.cd_planner_tray_sort, label)
    Box {
        TextButton(onClick = { open = true }, modifier = Modifier.semantics { contentDescription = description }) {
            Icon(Icons.AutoMirrored.Outlined.Sort, contentDescription = null, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(4.dp))
            Text(label, style = MaterialTheme.typography.labelLarge)
        }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            TraySort.entries.forEach { option ->
                DropdownMenuItem(
                    text = { Text(sortLabel(option)) },
                    onClick = { open = false; onSort(option) },
                    trailingIcon = if (option == sort) ({ Text("✓") }) else null,
                )
            }
        }
    }
}

@Composable
private fun sortLabel(sort: TraySort): String =
    stringResource(if (sort == TraySort.PRIORITY) R.string.planner_sort_priority else R.string.planner_sort_deadline)

/**
 * Kopfzeile einer Gruppe (AP28): Pfeil, Farbpunkt bzw. Eingangssymbol beim Ordner, Name, Anzahl.
 * Tippen auf die ganze Zeile klappt; TalkBack liest „Arbeit, 12 Aufgaben, ausgeklappt“.
 */
@Composable
private fun GroupHeader(group: TrayGroup<CandidateUi>, open: Boolean, onToggle: () -> Unit) {
    val section = group.kind == TrayGroupKind.SECTION
    val name = if (group.kind == TrayGroupKind.INBOX) stringResource(R.string.nav_inbox) else group.name
    val state = stringResource(if (open) R.string.cd_planner_group_expanded else R.string.cd_planner_group_collapsed)
    val description = pluralStringResource(R.plurals.cd_planner_tray_group, group.count, name, group.count, state)
    val action = stringResource(if (open) R.string.cd_planner_group_toggle_collapse else R.string.cd_planner_group_toggle_expand)
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .clickable(onClickLabel = action, role = Role.Button, onClick = onToggle)
            .padding(start = if (section) 28.dp else 12.dp, end = 16.dp)
            .semantics(mergeDescendants = true) { contentDescription = description },
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Row(Modifier.weight(1f).clearAndSetSemantics { }, verticalAlignment = Alignment.CenterVertically) {
            Icon(
                if (open) Icons.Outlined.ExpandMore else Icons.Outlined.ChevronRight,
                contentDescription = null,
                tint = AppTheme.colors.muted,
                modifier = Modifier.size(20.dp),
            )
            Spacer(Modifier.width(6.dp))
            // Symbol und Farbpunkt gleich breit, damit die Namen untereinander stehen.
            if (!section) {
                Box(Modifier.size(18.dp), contentAlignment = Alignment.Center) {
                    val marker = trayGroupMarker(group.kind)
                    if (marker == null) {
                        Icon(Icons.Outlined.Inbox, contentDescription = null, tint = AppTheme.colors.muted, modifier = Modifier.size(18.dp))
                    } else {
                        ColorMarkerIcon(marker, group.color)
                    }
                }
            }
            if (!section) Spacer(Modifier.width(8.dp))
            // W21: Ordner titleSmall halbfett, Abschnitte ebenso, aber gedämpft.
            Text(
                name,
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.SemiBold,
                color = if (section) AppTheme.colors.muted else MaterialTheme.colorScheme.onSurface,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            Text(group.count.toString(), style = MaterialTheme.typography.labelMedium, color = AppTheme.colors.muted)
        }
    }
}

@Composable
private fun CandidateRow(
    candidate: CandidateUi,
    today: LocalDate,
    lifted: Boolean,
    drag: PlannerDragState,
    onSchedule: (String) -> Unit,
    onOpenTask: (String) -> Unit,
    onComplete: (String) -> Unit,
    /** 0 = Ordner bzw. flache Liste, 1 = Abschnitt (AP28). */
    depth: Int = 0,
    /** Ordner in der Zeile: nur in der flachen Suche, in Gruppen zeigt ihn die Gruppe (AP28). */
    showFolder: Boolean = true,
) {
    var menuOpen by remember { mutableStateOf(false) }
    val words = dateWords()
    val actionSchedule = stringResource(R.string.planner_schedule)
    val actionOpen = stringResource(R.string.planner_open_task)
    val deadline = candidate.deadlineDate?.let { formatDeadline(it, candidate.deadlineTime, today, words) }
    val folder = candidate.folderName ?: stringResource(R.string.nav_inbox)
    // W10: bei Aufgaben mit Dauer die Restzeit statt der Blocklänge.
    // W24: a missed task with remaining time 0 shows no „noch …“.
    val length = when (val rest = candidate.remainingMin) {
        null -> formatDuration(candidate.blockMin)
        0 -> if (candidate.missed) null else stringResource(R.string.planner_remaining, formatDuration(0))
        else -> stringResource(R.string.planner_remaining, formatDuration(rest))
    }
    val missed = missedHint(candidate, today)
    val title = candidate.parentTitle?.let { "$it › ${candidate.title}" } ?: candidate.title
    val description = listOfNotNull(
        title,
        missed?.second,
        if (candidate.indent) stringResource(R.string.cd_planner_subtask) else null,
        stringResource(R.string.cd_priority, candidate.priority),
        deadline?.let { stringResource(R.string.cd_deadline, it) },
        if (candidate.overdue) stringResource(R.string.cd_overdue) else null,
        if (showFolder) folder else null,
        when (val rest = candidate.remainingMin) {
            null -> stringResource(R.string.cd_planner_block_length, formatDuration(candidate.blockMin))
            0 -> if (candidate.missed) null else stringResource(R.string.cd_planner_remaining, formatDuration(0))
            else -> stringResource(R.string.cd_planner_remaining, formatDuration(rest))
        },
    ).joinToString(". ")

    DisposableEffect(candidate.taskId) {
        onDispose {
            drag.rowBounds.remove(candidate.taskId)
            drag.ringBounds.remove(candidate.taskId)
        }
    }
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 52.dp)
            .onGloballyPositioned { drag.rowBounds[candidate.taskId] = it.boundsInRoot() }
            .alpha(if (lifted) 0.4f else 1f)
            .clickable(onClickLabel = actionSchedule) { onSchedule(candidate.taskId) }
            .padding(start = (if (candidate.indent) 32.dp else 8.dp) + (if (depth == 1) 16.dp else 0.dp))
            .semantics(mergeDescendants = true) {
                contentDescription = description
                customActions = listOf(
                    CustomAccessibilityAction(actionSchedule) { onSchedule(candidate.taskId); true },
                    CustomAccessibilityAction(actionOpen) { onOpenTask(candidate.taskId); true },
                )
            },
        verticalAlignment = Alignment.CenterVertically,
    ) {
        // W21: Griff zurückhaltend („Text gedämpft“ mit 60 % Deckkraft).
        Icon(
            Icons.Outlined.DragIndicator,
            contentDescription = null,
            tint = AppTheme.colors.muted.copy(alpha = AppTheme.colors.muted.alpha * TRAY_GRIP_ALPHA),
            modifier = Modifier.size(20.dp),
        )
        // W21: Ring statt Punkt, ein Erledigt-Knopf wie in den Listen; die Fläche startet kein Ziehen.
        CompleteCircle(
            priority = candidate.priority,
            completed = false,
            title = title,
            onClick = { onComplete(candidate.taskId) },
            fillAlpha = TRAY_RING_FILL,
            modifier = Modifier.onGloballyPositioned { drag.ringBounds[candidate.taskId] = it.boundsInRoot() },
        )
        Column(Modifier.weight(1f).padding(vertical = 6.dp).clearAndSetSemantics { }) {
            Text(title, style = MaterialTheme.typography.bodyMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (missed != null) {
                    // W24: at the front, in the error color.
                    Text(
                        missed.first + if (deadline != null || showFolder || length != null) " · " else "",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.error,
                        maxLines = 1,
                    )
                }
                if (deadline != null) {
                    Text(
                        if (showFolder || length != null) "$deadline · " else deadline,
                        style = MaterialTheme.typography.bodySmall,
                        color = if (candidate.overdue) AppTheme.colors.overdue else AppTheme.colors.muted,
                        maxLines = 1,
                    )
                }
                if (showFolder) {
                    if (candidate.folderName == null) {
                        Icon(Icons.Outlined.Inbox, contentDescription = null, tint = AppTheme.colors.muted, modifier = Modifier.size(14.dp))
                    } else {
                        ProjectFolderIcon(candidate.folderColor, size = 14.dp)
                    }
                    Spacer(Modifier.width(4.dp))
                    Text(
                        folder,
                        style = MaterialTheme.typography.bodySmall,
                        color = AppTheme.colors.muted,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                    if (length != null) Text(" · ", style = MaterialTheme.typography.bodySmall, color = AppTheme.colors.muted, maxLines = 1)
                }
                if (length != null) Text(length, style = MaterialTheme.typography.bodySmall, color = AppTheme.colors.muted, maxLines = 1)
            }
        }
        Box {
            IconButton(onClick = { menuOpen = true }) {
                Icon(Icons.Outlined.MoreVert, contentDescription = stringResource(R.string.cd_task_menu, title))
            }
            DropdownMenu(expanded = menuOpen, onDismissRequest = { menuOpen = false }) {
                DropdownMenuItem(text = { Text(actionSchedule) }, onClick = { menuOpen = false; onSchedule(candidate.taskId) })
                DropdownMenuItem(text = { Text(actionOpen) }, onClick = { menuOpen = false; onOpenTask(candidate.taskId) })
            }
        }
    }
}

/** Zusammengeklappte Einplan-Liste am Rand der breiten Ansicht: nur die Schaltfläche zum Öffnen. */
@Composable
fun PlannerTrayRail(onExpand: () -> Unit, modifier: Modifier = Modifier) {
    Column(modifier.background(MaterialTheme.colorScheme.surface).width(48.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Spacer(Modifier.height(4.dp))
        IconButton(onClick = onExpand) {
            Icon(Icons.Outlined.ExpandLess, contentDescription = stringResource(R.string.planner_tray_expand))
        }
    }
}

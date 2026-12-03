package de.todoplaner.app.ui.list

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Label
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.outlined.CalendarToday
import androidx.compose.material.icons.outlined.Checklist
import androidx.compose.material.icons.outlined.EventBusy
import androidx.compose.material.icons.outlined.Event
import androidx.compose.material.icons.outlined.ExpandLess
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.Inbox
import androidx.compose.material.icons.outlined.MoreVert
import androidx.compose.material.icons.outlined.Repeat
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SwipeToDismissBox
import androidx.compose.material3.SwipeToDismissBoxValue
import androidx.compose.material3.Text
import androidx.compose.material3.rememberSwipeToDismissBoxState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import de.todoplaner.app.R
import de.todoplaner.app.ui.common.ProjectFolderIcon
import de.todoplaner.app.ui.common.dateWords
import de.todoplaner.app.ui.format.formatDeadline
import de.todoplaner.app.ui.format.formatLongDate
import de.todoplaner.app.ui.format.formatRelativeDate
import de.todoplaner.app.ui.format.formatTime
import de.todoplaner.app.ui.theme.AppTheme
import kotlinx.coroutines.launch
import java.time.LocalDate

/** Was eine Zeile auslösen kann. */
class RowCallbacks(
    val onOpen: (String) -> Unit,
    val onToggleComplete: (String) -> Unit,
    val onPickDeadline: (TaskRowUi) -> Unit,
    val onMove: (String, Int) -> Unit,
    val onDelete: (String) -> Unit,
    val onToggleCollapsed: (String) -> Unit,
    val onAddSubtask: ((TaskRowUi) -> Unit)?,
    /** „Einplanen …“: Zeitblock ohne Ziehen anlegen; `null` = Eintrag nicht zeigen. */
    val onSchedule: ((String) -> Unit)? = null,
    /** Archiviertes Projekt: nur Öffnen, Ein-/Ausklappen; kein Abhaken, Wischen oder ändernde Menüeinträge. */
    val readOnly: Boolean = false,
    /** „Duplizieren“ (AP27, W9); `null` = Eintrag nicht zeigen. */
    val onDuplicate: ((String) -> Unit)? = null,
    /** „Unteraufgabe von …“ (W14, nur Listen mit eigener Reihenfolge); `null` = nicht zeigen. */
    val onMakeSubtaskOf: ((String) -> Unit)? = null,
    /** „Zur Hauptaufgabe machen“ (W14); `null` = nicht zeigen. */
    val onMakeMainTask: ((String) -> Unit)? = null,
)

/** Erledigt-Kreis in Prioritätsfarbe; 48 dp Tippfläche. */
@Composable
fun CompleteCircle(
    priority: Int,
    completed: Boolean,
    title: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    /** Nur Statusanzeige (nicht antippbar), Vorlesetext „offen/erledigt, nur lesbar“. */
    readOnly: Boolean = false,
    /** Füllung des offenen Kreises; `null` = wie die Listen (12 %, bei P4 keine). Ablage (W21): 15 % bei jeder Priorität. */
    fillAlpha: Float? = null,
) {
    val color = AppTheme.colors.priority(priority)
    val openFill = when {
        fillAlpha != null -> color.copy(alpha = fillAlpha)
        priority < 4 -> color.copy(alpha = 0.12f)
        else -> Color.Transparent
    }
    val description = if (readOnly) {
        stringResource(if (completed) R.string.cd_done_read_only else R.string.cd_open_read_only, title)
    } else {
        stringResource(if (completed) R.string.cd_reopen_task else R.string.cd_complete_task, title)
    }
    Box(
        modifier
            .size(48.dp)
            .clip(CircleShape)
            .then(if (readOnly) Modifier else Modifier.clickable(role = Role.Checkbox, onClick = onClick))
            .semantics {
                contentDescription = description
            },
        contentAlignment = Alignment.Center,
    ) {
        Box(
            Modifier
                .size(22.dp)
                .clip(CircleShape)
                .background(if (completed) color else openFill)
                .border(2.dp, color, CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            if (completed) {
                Icon(Icons.Filled.Check, contentDescription = null, tint = MaterialTheme.colorScheme.surface, modifier = Modifier.size(16.dp))
            }
        }
    }
}

@Composable
fun TaskRow(row: TaskRowUi, today: LocalDate, callbacks: RowCallbacks, modifier: Modifier = Modifier) {
    val swipeState = rememberSwipeToDismissBoxState()
    val scope = rememberCoroutineScope()
    val colors = AppTheme.colors

    SwipeToDismissBox(
        state = swipeState,
        modifier = modifier,
        enableDismissFromStartToEnd = !callbacks.readOnly,
        enableDismissFromEndToStart = !callbacks.readOnly,
        onDismiss = { value ->
            when (value) {
                SwipeToDismissBoxValue.StartToEnd -> callbacks.onToggleComplete(row.id)
                SwipeToDismissBoxValue.EndToStart -> callbacks.onPickDeadline(row)
                SwipeToDismissBoxValue.Settled -> Unit
            }
            scope.launch { swipeState.reset() }
        },
        backgroundContent = {
            val direction = swipeState.dismissDirection
            val (bg, icon, alignment) = when (direction) {
                SwipeToDismissBoxValue.StartToEnd -> Triple(colors.swipeComplete, Icons.Filled.Check, Alignment.CenterStart)
                SwipeToDismissBoxValue.EndToStart -> Triple(colors.swipeDeadline, Icons.Outlined.CalendarToday, Alignment.CenterEnd)
                SwipeToDismissBoxValue.Settled -> Triple(Color.Transparent, null, Alignment.Center)
            }
            Box(Modifier.fillMaxSize().background(bg).padding(horizontal = 24.dp), contentAlignment = alignment) {
                if (icon != null) Icon(icon, contentDescription = null, tint = colors.onSwipe)
            }
        },
    ) {
        TaskRowContent(row, today, callbacks)
    }
}

@Composable
private fun TaskRowContent(row: TaskRowUi, today: LocalDate, callbacks: RowCallbacks) {
    var menuOpen by remember { mutableStateOf(false) }
    val words = dateWords()
    val description = rowDescription(row, today)

    val actionComplete = stringResource(if (row.completed) R.string.action_reopen else R.string.action_complete)
    val actionDeadline = stringResource(R.string.action_pick_deadline)
    val actionSchedule = stringResource(R.string.planner_schedule)
    val readOnly = callbacks.readOnly
    val schedule = callbacks.onSchedule?.takeIf { !row.completed && !readOnly }
    val actionUp = stringResource(R.string.action_move_up)
    val actionDown = stringResource(R.string.action_move_down)
    val actionDelete = stringResource(R.string.action_delete)
    val actionDuplicate = stringResource(R.string.action_duplicate)
    val duplicate = callbacks.onDuplicate?.takeIf { !readOnly }
    val makeSubtaskOf = callbacks.onMakeSubtaskOf?.takeIf { !readOnly && !row.isSubtask && !row.hasChildren }
    val makeMainTask = callbacks.onMakeMainTask?.takeIf { !readOnly && row.isSubtask }
    val actionMakeSubtaskOf = stringResource(R.string.action_make_subtask_of)
    val actionMakeMainTask = stringResource(R.string.action_make_main_task)
    val actionExpand = stringResource(if (row.collapsed) R.string.action_expand else R.string.action_collapse)

    Column(Modifier.background(MaterialTheme.colorScheme.background)) {
        Row(
            Modifier
                .fillMaxWidth()
                .heightIn(min = 56.dp)
                .padding(start = if (row.indented) 36.dp else 4.dp, end = 0.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            CompleteCircle(row.priority, row.completed, row.title, onClick = { callbacks.onToggleComplete(row.id) }, readOnly = readOnly)
            Column(
                Modifier
                    .weight(1f)
                    .clickable(onClickLabel = stringResource(R.string.action_edit)) { callbacks.onOpen(row.id) }
                    .padding(vertical = 10.dp)
                    .semantics(mergeDescendants = true) {
                        contentDescription = description
                        customActions = buildList {
                            if (!readOnly) {
                                add(CustomAccessibilityAction(actionComplete) { callbacks.onToggleComplete(row.id); true })
                                add(CustomAccessibilityAction(actionDeadline) { callbacks.onPickDeadline(row); true })
                            }
                            if (schedule != null) add(CustomAccessibilityAction(actionSchedule) { schedule(row.id); true })
                            if (row.canMoveUp) add(CustomAccessibilityAction(actionUp) { callbacks.onMove(row.id, -1); true })
                            if (row.canMoveDown) add(CustomAccessibilityAction(actionDown) { callbacks.onMove(row.id, 1); true })
                            if (row.hasChildren) add(CustomAccessibilityAction(actionExpand) { callbacks.onToggleCollapsed(row.id); true })
                            if (duplicate != null) add(CustomAccessibilityAction(actionDuplicate) { duplicate(row.id); true })
                            if (makeSubtaskOf != null) add(CustomAccessibilityAction(actionMakeSubtaskOf) { makeSubtaskOf(row.id); true })
                            if (makeMainTask != null) add(CustomAccessibilityAction(actionMakeMainTask) { makeMainTask(row.id); true })
                            if (!readOnly) add(CustomAccessibilityAction(actionDelete) { callbacks.onDelete(row.id); true })
                        }
                    },
            ) {
                Text(
                    row.title,
                    style = MaterialTheme.typography.bodyLarge,
                    // Vor dem Start („Sichtbar ab“) so blass wie Erledigtes, aber nicht durchgestrichen (AP25).
                    color = if (row.completed || row.startsOn != null) AppTheme.colors.muted else MaterialTheme.colorScheme.onBackground,
                    textDecoration = if (row.completed) TextDecoration.LineThrough else null,
                    maxLines = 3,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.clearAndSetSemantics { },
                )
                row.excerpt?.let { ExcerptText(it, Modifier.clearAndSetSemantics { }) }
                MetaLine(row, today, words, Modifier.clearAndSetSemantics { })
            }
            if (row.hasChildren) {
                IconButton(onClick = { callbacks.onToggleCollapsed(row.id) }) {
                    Icon(
                        if (row.collapsed) Icons.Outlined.ExpandMore else Icons.Outlined.ExpandLess,
                        contentDescription = actionExpand,
                    )
                }
            }
            Box {
                IconButton(onClick = { menuOpen = true }) {
                    Icon(Icons.Outlined.MoreVert, contentDescription = stringResource(R.string.cd_task_menu, row.title))
                }
                DropdownMenu(expanded = menuOpen, onDismissRequest = { menuOpen = false }) {
                    if (!readOnly) {
                        DropdownMenuItem(text = { Text(actionComplete) }, onClick = { menuOpen = false; callbacks.onToggleComplete(row.id) })
                        DropdownMenuItem(text = { Text(actionDeadline) }, onClick = { menuOpen = false; callbacks.onPickDeadline(row) })
                    }
                    if (schedule != null) {
                        DropdownMenuItem(text = { Text(actionSchedule) }, onClick = { menuOpen = false; schedule(row.id) })
                    }
                    DropdownMenuItem(text = { Text(stringResource(R.string.action_edit)) }, onClick = { menuOpen = false; callbacks.onOpen(row.id) })
                    val addSubtask = callbacks.onAddSubtask
                    if (addSubtask != null && !row.isSubtask && !readOnly) {
                        DropdownMenuItem(text = { Text(stringResource(R.string.action_add_subtask)) }, onClick = { menuOpen = false; addSubtask(row) })
                    }
                    if (row.canMoveUp) {
                        DropdownMenuItem(text = { Text(actionUp) }, onClick = { menuOpen = false; callbacks.onMove(row.id, -1) })
                    }
                    if (row.canMoveDown) {
                        DropdownMenuItem(text = { Text(actionDown) }, onClick = { menuOpen = false; callbacks.onMove(row.id, 1) })
                    }
                    if (makeSubtaskOf != null) {
                        DropdownMenuItem(text = { Text(actionMakeSubtaskOf) }, onClick = { menuOpen = false; makeSubtaskOf(row.id) })
                    }
                    if (makeMainTask != null) {
                        DropdownMenuItem(text = { Text(actionMakeMainTask) }, onClick = { menuOpen = false; makeMainTask(row.id) })
                    }
                    if (duplicate != null) {
                        DropdownMenuItem(text = { Text(actionDuplicate) }, onClick = { menuOpen = false; duplicate(row.id) })
                    }
                    if (!readOnly) {
                        DropdownMenuItem(
                            text = { Text(actionDelete, color = MaterialTheme.colorScheme.error) },
                            onClick = { menuOpen = false; callbacks.onDelete(row.id) },
                        )
                    }
                }
            }
        }
        HorizontalDivider(
            Modifier.padding(start = if (row.indented) 84.dp else 52.dp),
            color = AppTheme.colors.divider,
        )
    }
}

@Composable
private fun MetaLine(row: TaskRowUi, today: LocalDate, words: de.todoplaner.app.ui.format.DateWords, modifier: Modifier) {
    val muted = AppTheme.colors.muted
    val hasMeta = row.deadlineDate != null || row.blockStart != null || row.recurring || row.subtasksTotal > 0 ||
        row.labels.isNotEmpty() || row.projectLabel != null || row.startsOn != null
    if (!hasMeta) return
    FlowRow(
        modifier.padding(top = 2.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        row.startsOn?.let { start ->
            Text(
                stringResource(R.string.visible_from_row, formatRelativeDate(start, today, words)),
                style = MaterialTheme.typography.bodyMedium,
                color = muted,
                maxLines = 1,
            )
        }
        val date = row.deadlineDate
        if (date != null) {
            val color = when {
                row.overdue -> AppTheme.colors.overdue
                date == today -> MaterialTheme.colorScheme.primary
                else -> muted
            }
            MetaItem(if (row.overdue) Icons.Outlined.EventBusy else Icons.Outlined.Event, formatDeadline(date, row.deadlineTime, today, words), color)
        }
        val block = row.blockStart
        if (block != null) {
            val text = if (block.toLocalDate() == today) formatTime(block.toLocalTime())
            else formatRelativeDate(block.toLocalDate(), today, words) + " " + formatTime(block.toLocalTime())
            MetaItem(Icons.Outlined.Schedule, text, muted)
        }
        if (row.recurring) MetaItem(Icons.Outlined.Repeat, null, muted)
        if (row.subtasksTotal > 0) MetaItem(Icons.Outlined.Checklist, "${row.subtasksDone}/${row.subtasksTotal}", muted)
        row.labels.forEach { label ->
            MetaItem(Icons.AutoMirrored.Outlined.Label, label.name, muted, iconTint = AppTheme.colors.key(label.color))
        }
        val project = row.projectLabel
        if (project != null) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (project.name == null) {
                    Icon(Icons.Outlined.Inbox, contentDescription = null, tint = muted, modifier = Modifier.size(14.dp))
                } else {
                    ProjectFolderIcon(project.color, size = 14.dp)
                }
                Spacer(Modifier.width(4.dp))
                Text(
                    project.name ?: stringResource(R.string.nav_inbox),
                    style = MaterialTheme.typography.bodyMedium,
                    color = muted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

/**
 * Beschreibungsauszug (W13): klein und gedämpft unter dem Titel. Mit Aufzählung jede Zeile einzeln
 * abgeschnitten; ohne Aufzählung eine Textzeile ([plainMaxLines], Board 2).
 */
@Composable
fun ExcerptText(excerpt: Excerpt, modifier: Modifier = Modifier, plainMaxLines: Int = 1) {
    Column(modifier.padding(top = 1.dp)) {
        excerpt.lines.forEach { line ->
            Text(
                line,
                style = MaterialTheme.typography.bodyMedium,
                color = AppTheme.colors.muted,
                maxLines = if (excerpt.list) 1 else plainMaxLines,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
private fun MetaItem(icon: ImageVector, text: String?, color: Color, iconTint: Color = color) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        // Labelfarbe nur am Symbol, nie als Schriftfarbe (AP22b).
        Icon(icon, contentDescription = null, tint = iconTint, modifier = Modifier.size(14.dp))
        if (text != null) {
            Spacer(Modifier.width(4.dp))
            Text(text, style = MaterialTheme.typography.bodyMedium, color = color, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

/** Vorlesetext: Titel, Priorität als Text, Deadline (mit „überfällig“), weitere Angaben. */
@Composable
private fun rowDescription(row: TaskRowUi, today: LocalDate): String {
    val words = dateWords()
    val parts = mutableListOf(row.title)
    // Bildschirmleser liest den Auszug direkt nach dem Titel (W13).
    row.excerpt?.let { parts += it.lines.joinToString(" ") }
    parts += stringResource(R.string.cd_priority, row.priority)
    if (row.completed) parts += stringResource(R.string.cd_completed)
    row.startsOn?.let { parts += stringResource(R.string.cd_visible_from, formatLongDate(it, today, words.locale)) }
    row.deadlineDate?.let { date ->
        parts += stringResource(R.string.cd_deadline, formatDeadline(date, row.deadlineTime, today, words))
        if (row.overdue) parts += stringResource(R.string.cd_overdue)
    }
    row.blockStart?.let { parts += stringResource(R.string.cd_block, formatRelativeDate(it.toLocalDate(), today, words) + " " + formatTime(it.toLocalTime())) }
    if (row.recurring) parts += stringResource(R.string.cd_recurring)
    if (row.subtasksTotal > 0) parts += pluralStringResource(R.plurals.cd_subtasks, row.subtasksTotal, row.subtasksDone, row.subtasksTotal)
    if (row.labels.isNotEmpty()) parts += stringResource(R.string.cd_labels, row.labels.joinToString(", ") { it.name })
    row.projectLabel?.let { parts += stringResource(R.string.cd_project, it.name ?: stringResource(R.string.nav_inbox)) }
    if (row.hasChildren && row.collapsed) parts += stringResource(R.string.cd_collapsed)
    return parts.joinToString(". ")
}

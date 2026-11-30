package de.todoplaner.app.ui.completed

import de.todoplaner.app.ui.list.ExcerptText
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.outlined.ArrowDropDown
import androidx.compose.material.icons.outlined.Inbox
import androidx.compose.material.icons.outlined.Repeat
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import de.todoplaner.app.R
import de.todoplaner.app.domain.CompletedItem
import de.todoplaner.app.domain.CompletedRowUi
import de.todoplaner.app.domain.ProjectChoice
import de.todoplaner.app.ui.LocalSnackbarHost
import de.todoplaner.app.ui.common.ProjectFolderIcon
import de.todoplaner.app.ui.common.LocalEditorOpener
import de.todoplaner.app.ui.common.appViewModel
import de.todoplaner.app.ui.common.dateWords
import de.todoplaner.app.ui.format.DateWords
import de.todoplaner.app.ui.format.formatRelativeDate
import de.todoplaner.app.ui.format.formatShortDate
import de.todoplaner.app.ui.format.formatTime
import de.todoplaner.app.ui.list.CompleteCircle
import de.todoplaner.app.ui.list.EmptyHint
import de.todoplaner.app.ui.nav.EditorRoute
import de.todoplaner.app.ui.theme.AppTheme
import de.todoplaner.core.logic.INBOX_CRITERION
import de.todoplaner.core.model.CompletedGroup
import java.time.LocalDate

/** Ab so vielen Einträgen vor dem Ende kommt die nächste Seite dazu. */
private const val PRELOAD_DISTANCE = 10

/** Erledigt-Ansicht (O17, UI-LEITFADEN „Vorgaben für AP19“). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CompletedScreen(onBack: () -> Unit) {
    val vm = appViewModel(key = "completed") { CompletedViewModel(it) }
    val state by vm.state.collectAsStateWithLifecycle()
    val editor = LocalEditorOpener.current
    val listState = rememberLazyListState()

    // Nachladen kurz vor dem Ende der Liste.
    val nearEnd by remember {
        derivedStateOf {
            val info = listState.layoutInfo
            val last = info.visibleItemsInfo.lastOrNull()?.index ?: -1
            info.totalItemsCount > 0 && last >= info.totalItemsCount - 1 - PRELOAD_DISTANCE
        }
    }
    LaunchedEffect(nearEnd, state.shown, state.hasMore) {
        if (nearEnd && state.hasMore) vm.loadMore()
    }
    // Neue Projektwahl: wieder oben beginnen.
    LaunchedEffect(state.filter) { listState.scrollToItem(0) }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(stringResource(R.string.nav_completed)) },
                navigationIcon = {
                    if (de.todoplaner.app.ui.showsBackArrow()) IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = stringResource(R.string.action_back))
                    }
                },
            )
        },
        snackbarHost = { SnackbarHost(LocalSnackbarHost.current) },
    ) { padding ->
        Column(Modifier.padding(padding).fillMaxSize()) {
            ProjectPicker(state.choices, state.filter, vm::setFilter)
            LazyColumn(state = listState, contentPadding = PaddingValues(bottom = 96.dp), modifier = Modifier.fillMaxSize()) {
                if (state.isEmpty) {
                    item(key = "empty") {
                        EmptyHint(stringResource(if (state.filter == null) R.string.completed_empty else R.string.completed_empty_project))
                    }
                }
                items(state.items, key = { it.key }, contentType = { it::class }) { item ->
                    when (item) {
                        is CompletedItem.Header -> GroupHeader(item.group)
                        is CompletedItem.Row -> CompletedRow(
                            row = item.row,
                            today = state.today,
                            onReopen = vm::reopen,
                            onOpen = { editor.open(EditorRoute(taskId = it)) },
                            modifier = Modifier.animateItem(),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun choiceName(choice: ProjectChoice): String = when {
    choice.value == null -> stringResource(R.string.completed_all_projects)
    choice.value == INBOX_CRITERION -> stringResource(R.string.nav_inbox)
    choice.archived -> stringResource(R.string.completed_archived_name, choice.name.orEmpty())
    else -> choice.name.orEmpty()
}

@Composable
private fun ProjectPicker(choices: List<ProjectChoice>, selected: String?, onSelect: (String?) -> Unit) {
    var open by remember { mutableStateOf(false) }
    val current = choices.firstOrNull { it.value == selected } ?: choices.first()
    val currentName = choiceName(current)
    val description = stringResource(R.string.cd_completed_project_choice, currentName)
    Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(
            stringResource(R.string.completed_project_label),
            style = MaterialTheme.typography.bodyMedium,
            color = AppTheme.colors.muted,
            modifier = Modifier.clearAndSetSemantics { },
        )
        Spacer(Modifier.width(8.dp))
        Box {
            TextButton(
                onClick = { open = true },
                modifier = Modifier.heightIn(min = 48.dp).semantics { contentDescription = description },
            ) {
                Text(currentName, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Icon(Icons.Outlined.ArrowDropDown, contentDescription = null)
            }
            DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
                choices.forEach { choice ->
                    DropdownMenuItem(
                        text = { Text(choiceName(choice), maxLines = 1, overflow = TextOverflow.Ellipsis) },
                        onClick = {
                            open = false
                            onSelect(choice.value)
                        },
                    )
                }
            }
        }
    }
}

@Composable
private fun GroupHeader(group: CompletedGroup) {
    val title = when (group) {
        CompletedGroup.TODAY -> stringResource(R.string.date_today)
        CompletedGroup.YESTERDAY -> stringResource(R.string.date_yesterday)
        CompletedGroup.WEEK -> stringResource(R.string.completed_group_week)
        CompletedGroup.OLDER -> stringResource(R.string.completed_group_older)
    }
    Text(
        title,
        style = MaterialTheme.typography.titleMedium,
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .padding(start = 16.dp, top = 20.dp)
            .semantics { heading() },
    )
}

/** Bei „Heute“ und „Gestern“ nur die Uhrzeit, sonst Datum und Uhrzeit. */
internal fun visibleTime(row: CompletedRowUi, today: LocalDate, words: DateWords): String {
    val time = formatTime(row.at.toLocalTime())
    return if (row.group == CompletedGroup.TODAY || row.group == CompletedGroup.YESTERDAY) time
    else formatRelativeDate(row.at.toLocalDate(), today, words) + " " + time
}

/** Für den Bildschirmleser immer mit Tag („Heute 14:30“). */
internal fun spokenTime(row: CompletedRowUi, today: LocalDate, words: DateWords): String =
    formatRelativeDate(row.at.toLocalDate(), today, words) + " " + formatTime(row.at.toLocalTime())

@Composable
private fun CompletedRow(
    row: CompletedRowUi,
    today: LocalDate,
    onReopen: (String) -> Unit,
    onOpen: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val words = dateWords()
    val muted = AppTheme.colors.muted
    val inbox = stringResource(R.string.nav_inbox)
    val parts = mutableListOf(
        stringResource(
            if (row.isHistory) R.string.cd_completed_history else R.string.cd_completed_entry,
            row.title,
            spokenTime(row, today, words),
        ),
    )
    row.excerpt?.let { parts += it.lines.joinToString(" ") }
    row.dueWas?.let { parts += stringResource(R.string.completed_due_was, formatShortDate(it, today, words.locale)) }
    parts += stringResource(R.string.cd_project, row.projectName ?: inbox)
    row.parentTitle?.let { parts += stringResource(R.string.completed_parent, it) }
    val description = parts.joinToString(". ")
    val reopenLabel = stringResource(R.string.action_reopen)
    val editLabel = stringResource(R.string.action_edit)

    Column(modifier.background(MaterialTheme.colorScheme.background)) {
        Row(
            Modifier.fillMaxWidth().heightIn(min = 56.dp).padding(start = 4.dp, end = 16.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (row.isHistory) {
                Box(Modifier.size(48.dp), contentAlignment = Alignment.Center) {
                    Icon(Icons.Outlined.Repeat, contentDescription = null, tint = muted, modifier = Modifier.size(20.dp))
                }
            } else {
                CompleteCircle(row.priority, completed = true, title = row.title, onClick = { onReopen(row.taskId) })
            }
            Column(
                Modifier
                    .weight(1f)
                    .clickable(onClickLabel = editLabel) { onOpen(row.taskId) }
                    .padding(vertical = 10.dp)
                    .semantics(mergeDescendants = true) {
                        contentDescription = description
                        if (!row.isHistory) {
                            customActions = listOf(CustomAccessibilityAction(reopenLabel) { onReopen(row.taskId); true })
                        }
                    },
            ) {
                Text(
                    row.title,
                    style = MaterialTheme.typography.bodyLarge,
                    color = if (row.isHistory) MaterialTheme.colorScheme.onBackground else muted,
                    textDecoration = if (row.isHistory) null else TextDecoration.LineThrough,
                    maxLines = 3,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.clearAndSetSemantics { },
                )
                row.excerpt?.let { ExcerptText(it, Modifier.clearAndSetSemantics { }) }
                FlowRow(
                    Modifier.padding(top = 2.dp).clearAndSetSemantics { },
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    val meta = MaterialTheme.typography.bodyMedium
                    row.dueWas?.let { Text(stringResource(R.string.completed_due_was, formatShortDate(it, today, words.locale)), style = meta, color = muted) }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        if (row.projectName == null) {
                            Icon(Icons.Outlined.Inbox, contentDescription = null, tint = muted, modifier = Modifier.size(14.dp))
                        } else {
                            ProjectFolderIcon(row.projectColor, size = 14.dp)
                        }
                        Spacer(Modifier.width(4.dp))
                        Text(row.projectName ?: inbox, style = meta, color = muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                    row.parentTitle?.let {
                        Text(stringResource(R.string.completed_parent, it), style = meta, color = muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                    Text(visibleTime(row, today, words), style = meta, color = muted)
                }
            }
        }
        HorizontalDivider(Modifier.padding(start = 52.dp), color = AppTheme.colors.divider)
    }
}

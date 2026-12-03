package de.todoplaner.app.ui.trash

import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.outlined.DeleteForever
import androidx.compose.material.icons.outlined.Inbox
import androidx.compose.material.icons.outlined.MoreVert
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarDuration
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
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalResources
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import de.todoplaner.app.R
import de.todoplaner.app.domain.TrashRowUi
import de.todoplaner.app.ui.LocalSnackbarHost
import de.todoplaner.app.ui.common.ProjectFolderIcon
import de.todoplaner.app.ui.common.ConfirmDialog
import de.todoplaner.app.ui.common.appViewModel
import de.todoplaner.app.ui.common.dateWords
import de.todoplaner.app.ui.format.DateWords
import de.todoplaner.app.ui.format.formatRelativeDate
import de.todoplaner.app.ui.format.formatShortDate
import de.todoplaner.app.ui.format.formatTime
import de.todoplaner.app.ui.list.EmptyHint
import de.todoplaner.app.ui.theme.AppTheme
import de.todoplaner.core.model.TrashKind
import java.time.LocalDate
import java.time.ZonedDateTime

/** Ab so vielen Einträgen vor dem Ende kommt die nächste Seite dazu (wie „Erledigt“). */
private const val PRELOAD_DISTANCE = 10

/** Was der Bestätigungsdialog gerade fragt: eine Zeile oder alles. */
private sealed interface PendingPurge {
    data class One(val id: String, val title: String) : PendingPurge
    data class All(val count: Int) : PendingPurge
}

/** „Gelöscht <Zeit>“: heute und gestern mit Uhrzeit, sonst mit Datum. */
internal fun trashTimeText(at: ZonedDateTime, today: LocalDate, words: DateWords): String {
    val date = at.toLocalDate()
    return if (date == today || date == today.minusDays(1)) {
        formatRelativeDate(date, today, words) + " " + formatTime(at.toLocalTime())
    } else {
        formatShortDate(date, today, words.locale)
    }
}

/** Papierkorb (O18, UI-LEITFADEN „Vorgaben für AP20“). Gelöschtes ist nur lesbar, kein Editor. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TrashScreen(onBack: () -> Unit) {
    val vm = appViewModel(key = "trash") { TrashViewModel(it) }
    val state by vm.state.collectAsStateWithLifecycle()
    val snackbar = LocalSnackbarHost.current
    val resources = LocalResources.current
    val listState = rememberLazyListState()
    var pendingOne by rememberSaveable { mutableStateOf<Pair<String, String>?>(null) }
    var pendingAll by rememberSaveable { mutableStateOf<Int?>(null) }
    val pending: PendingPurge? = pendingOne?.let { PendingPurge.One(it.first, it.second) } ?: pendingAll?.let { PendingPurge.All(it) }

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

    val purged = stringResource(R.string.trash_purged)
    val emptied = stringResource(R.string.trash_emptied)
    val failed = stringResource(R.string.trash_purge_failed)
    LaunchedEffect(vm) {
        vm.notices.collect { notice ->
            val text = when (notice) {
                TrashNotice.PURGED -> purged
                TrashNotice.EMPTIED -> emptied
                TrashNotice.FAILED -> failed
            }
            snackbar.showSnackbar(text, duration = SnackbarDuration.Short)
        }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(stringResource(R.string.nav_trash)) },
                navigationIcon = {
                    if (de.todoplaner.app.ui.showsBackArrow()) IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = stringResource(R.string.action_back))
                    }
                },
                actions = {
                    if (!state.isEmpty) {
                        TextButton(onClick = { pendingAll = state.total }) { Text(stringResource(R.string.trash_empty_action)) }
                    }
                },
            )
        },
        snackbarHost = { SnackbarHost(snackbar) },
    ) { padding ->
        LazyColumn(state = listState, contentPadding = PaddingValues(bottom = 96.dp), modifier = Modifier.padding(padding).fillMaxSize()) {
            item(key = "hint") {
                Text(
                    stringResource(R.string.trash_hint),
                    style = MaterialTheme.typography.bodyMedium,
                    color = AppTheme.colors.muted,
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                )
            }
            if (state.isEmpty) {
                item(key = "empty") { EmptyHint(stringResource(R.string.trash_empty)) }
            }
            items(state.rows, key = { it.key }) { row ->
                TrashRow(
                    row = row,
                    today = state.today,
                    onRestore = {
                        vm.restore(row.id) { title -> resources.getString(R.string.undo_restored_with_parent, title) }
                    },
                    onPurge = { pendingOne = row.id to row.title },
                    modifier = Modifier.animateItem(),
                )
            }
        }
    }

    when (val p = pending) {
        is PendingPurge.One -> ConfirmDialog(
            title = stringResource(R.string.trash_purge),
            text = stringResource(R.string.trash_confirm_one, p.title),
            confirmLabel = stringResource(R.string.trash_purge),
            onConfirm = {
                pendingOne = null
                vm.purge(listOf(p.id))
            },
            onDismiss = { pendingOne = null },
            focusCancel = true,
        )
        is PendingPurge.All -> ConfirmDialog(
            title = stringResource(R.string.trash_empty_action),
            text = pluralStringResource(R.plurals.trash_confirm_all, p.count, p.count),
            confirmLabel = stringResource(R.string.trash_purge),
            onConfirm = {
                pendingAll = null
                vm.empty()
            },
            onDismiss = { pendingAll = null },
            focusCancel = true,
        )
        null -> Unit
    }
}

@Composable
private fun TrashRow(
    row: TrashRowUi,
    today: LocalDate,
    onRestore: () -> Unit,
    onPurge: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val words = dateWords()
    val muted = AppTheme.colors.muted
    val inbox = stringResource(R.string.nav_inbox)
    val isProject = row.kind == TrashKind.PROJECT
    val meta = buildList {
        if (isProject) {
            add(pluralStringResource(R.plurals.trash_tasks, row.count, row.count))
        } else {
            add(row.projectName ?: inbox)
            row.parentTitle?.let { add(stringResource(R.string.trash_parent, it)) }
            if (row.count > 0) {
                add(stringResource(R.string.trash_with_subtasks, pluralStringResource(R.plurals.trash_subtasks, row.count, row.count)))
            }
        }
        add(stringResource(R.string.trash_deleted_at, trashTimeText(row.deletedAt, today, words)))
    }
    val kindText = stringResource(if (isProject) R.string.cd_trash_project else R.string.cd_trash_task, row.title)
    val description = (listOf(kindText) + meta).joinToString(". ")
    var menuOpen by remember { mutableStateOf(false) }

    Column(modifier.background(MaterialTheme.colorScheme.background)) {
        Row(
            Modifier.fillMaxWidth().heightIn(min = 56.dp).padding(start = 4.dp, end = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(Modifier.size(48.dp), contentAlignment = Alignment.Center) {
                if (isProject) {
                    ProjectFolderIcon(row.projectColor)
                } else {
                    Box(Modifier.size(20.dp).clip(CircleShape).border(2.dp, muted, CircleShape))
                }
            }
            Column(
                Modifier
                    .weight(1f)
                    .padding(vertical = 10.dp)
                    .semantics(mergeDescendants = true) { contentDescription = description },
            ) {
                Text(
                    row.title,
                    style = MaterialTheme.typography.bodyLarge,
                    color = muted,
                    textDecoration = TextDecoration.LineThrough,
                    maxLines = 3,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.clearAndSetSemantics { },
                )
                FlowRow(
                    Modifier.padding(top = 2.dp).clearAndSetSemantics { },
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    val style = MaterialTheme.typography.bodyMedium
                    meta.forEachIndexed { i, text ->
                        if (i == 0 && !isProject) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                if (row.projectName == null) {
                                    Icon(Icons.Outlined.Inbox, contentDescription = null, tint = muted, modifier = Modifier.size(14.dp))
                                } else {
                                    ProjectFolderIcon(row.projectColor, size = 14.dp)
                                }
                                Spacer(Modifier.width(4.dp))
                                Text(text, style = style, color = muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                        } else {
                            Text(text, style = style, color = muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }
            }
            val restoreLabel = stringResource(R.string.cd_trash_restore, row.title)
            TextButton(
                onClick = onRestore,
                modifier = Modifier.heightIn(min = 48.dp).semantics { contentDescription = restoreLabel },
            ) { Text(stringResource(R.string.trash_restore)) }
            Box {
                IconButton(onClick = { menuOpen = true }) {
                    Icon(Icons.Outlined.MoreVert, contentDescription = stringResource(R.string.cd_trash_purge, row.title))
                }
                DropdownMenu(expanded = menuOpen, onDismissRequest = { menuOpen = false }) {
                    DropdownMenuItem(
                        text = { Text(stringResource(R.string.trash_purge), color = MaterialTheme.colorScheme.error) },
                        leadingIcon = { Icon(Icons.Outlined.DeleteForever, contentDescription = null, tint = MaterialTheme.colorScheme.error) },
                        onClick = {
                            menuOpen = false
                            onPurge()
                        },
                    )
                }
            }
        }
        HorizontalDivider(Modifier.padding(start = 52.dp), color = AppTheme.colors.divider)
    }
}

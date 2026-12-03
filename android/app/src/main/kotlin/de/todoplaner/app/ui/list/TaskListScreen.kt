package de.todoplaner.app.ui.list

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGesturesAfterLongPress
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.Sort
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.ExpandLess
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.Inbox
import androidx.compose.material.icons.outlined.MoreVert
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TextField
import androidx.compose.material3.TextFieldDefaults
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.zIndex
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import de.todoplaner.app.R
import de.todoplaner.app.domain.Limits
import de.todoplaner.app.domain.SortMode
import de.todoplaner.app.ui.LocalNavLayout
import de.todoplaner.app.ui.LocalSnackbarHost
import de.todoplaner.app.ui.NavLayout
import de.todoplaner.app.ui.SyncIndicator
import de.todoplaner.app.ui.quickadd.LocalQuickAdd
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import de.todoplaner.app.ui.common.rememberTextInput
import de.todoplaner.app.ui.common.ColorDot
import de.todoplaner.app.ui.common.ProjectFolderIcon
import de.todoplaner.app.ui.common.ConfirmDialog
import de.todoplaner.app.ui.common.DeadlinePickerDialog
import de.todoplaner.app.ui.common.LocalAppContainer
import de.todoplaner.app.ui.common.LocalEditorOpener
import de.todoplaner.app.ui.common.NameColorDialog
import de.todoplaner.app.ui.common.appViewModel
import de.todoplaner.app.ui.common.dateWords
import de.todoplaner.app.ui.common.appLocale
import de.todoplaner.app.ui.format.formatRelativeDate
import de.todoplaner.app.ui.format.formatShortDate
import de.todoplaner.app.ui.nav.EditorRoute
import de.todoplaner.app.ui.planner.ScheduleBlockDialog
import de.todoplaner.app.ui.theme.AppTheme
import androidx.compose.ui.platform.LocalConfiguration
import de.todoplaner.app.ui.board.BOARD_WIDE_MIN_DP
import de.todoplaner.app.ui.board.BoardSectionCallbacks
import de.todoplaner.app.ui.board.ProjectBoard
import de.todoplaner.app.ui.filter.FilterEditorDialog
import de.todoplaner.app.ui.filter.describeCriteria
import de.todoplaner.app.ui.manage.SaveTemplateDialog
import de.todoplaner.core.model.ViewMode
import androidx.compose.material.icons.automirrored.outlined.ViewList
import androidx.compose.material.icons.outlined.ViewKanban
import de.todoplaner.app.notify.rememberNotificationPermissionRequest
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import de.todoplaner.app.ui.theme.FieldColors

/** Kopfzeile, Liste und „+“ für alle Aufgabenlisten. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TaskListScreen(
    spec: ListSpec,
    onBack: (() -> Unit)?,
    onOpenSettings: () -> Unit,
) {
    val vm = appViewModel(key = "list-$spec") { ListViewModel(spec, it) }
    val state by vm.state.collectAsStateWithLifecycle()
    // W23: am Handy (unter 600 dp) Liste/Board je Projekt nur lokal, sonst `project.viewMode`.
    val wide = LocalConfiguration.current.screenWidthDp >= BOARD_WIDE_MIN_DP
    val phoneModes by vm.phoneViewModes.collectAsStateWithLifecycle()
    val isBoard = spec is ListSpec.Project && state.project?.let {
        effectiveViewMode(it.viewMode, phoneModes, spec.projectId, wide)
    } == ViewMode.BOARD
    val editor = LocalEditorOpener.current
    val quickAdd = LocalQuickAdd.current
    // Mit Seitenleiste ist jede Seite direkt erreichbar: kein Zurück-Pfeil, Sync-Symbol in der Leiste.
    val withSidebar = LocalNavLayout.current == NavLayout.SIDEBAR

    var deadlineFor by remember { mutableStateOf<TaskRowUi?>(null) }
    val notificationPermission = rememberNotificationPermissionRequest()
    var scheduleTaskId by rememberSaveable { mutableStateOf<String?>(null) }
    var sectionDialog by remember { mutableStateOf<SectionDialog?>(null) }
    var editProject by rememberSaveable { mutableStateOf(false) }
    var editLabel by rememberSaveable { mutableStateOf(false) }
    var confirmDeleteProject by rememberSaveable { mutableStateOf(false) }
    var confirmDeleteLabel by rememberSaveable { mutableStateOf(false) }
    var editFilter by rememberSaveable { mutableStateOf(false) }
    var saveTemplate by rememberSaveable { mutableStateOf(false) }
    var pickParentFor by rememberSaveable { mutableStateOf<String?>(null) }
    val madeMainText = stringResource(R.string.undo_made_main)
    val madeSubtaskText = stringResource(R.string.undo_made_subtask)
    // W14: Ebene ändern nur in Listen mit eigener Reihenfolge (Eingang, Projekt), nicht nur lesbar.
    val manualOrder = state.spec.supportsManualOrder && state.sortMode == SortMode.MANUAL && !state.readOnly

    val newTaskRoute: EditorRoute? = when (spec) {
        ListSpec.Today -> EditorRoute(deadline = state.today.toString())
        ListSpec.Inbox, is ListSpec.Upcoming -> EditorRoute()
        is ListSpec.Project -> if (state.missing) null else EditorRoute(projectId = spec.projectId)
        is ListSpec.Label -> if (state.missing) null else EditorRoute(labelId = spec.labelId)
        is ListSpec.Filter -> if (state.missing) null else vm.filterPrefill().let {
            EditorRoute(projectId = it?.projectId, labelId = it?.labelId, priority = it?.priority)
        }
        ListSpec.Search -> null
    }

    val callbacks = RowCallbacks(
        onOpen = { editor.open(EditorRoute(taskId = it)) },
        onToggleComplete = vm::toggleComplete,
        onPickDeadline = { deadlineFor = it },
        onMove = vm::moveBy,
        onDelete = vm::delete,
        onToggleCollapsed = vm::toggleCollapsed,
        onAddSubtask = { row -> editor.open(EditorRoute(parentId = row.id, nonce = System.nanoTime())) },
        onSchedule = { scheduleTaskId = it },
        readOnly = state.readOnly,
        onDuplicate = { id -> vm.duplicate(id) { copy -> editor.open(EditorRoute(taskId = copy, selectTitle = true, nonce = System.nanoTime())) } },
        onMakeSubtaskOf = if (manualOrder) { id -> pickParentFor = id } else null,
        onMakeMainTask = if (manualOrder) { id -> vm.makeMainTask(id, madeMainText) } else null,
    )

    Scaffold(
        topBar = {
            TopAppBar(
                title = { ListTitle(spec, state, vm::setQuery) },
                navigationIcon = {
                    if (onBack != null && !withSidebar) {
                        IconButton(onClick = onBack) {
                            Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = stringResource(R.string.action_back))
                        }
                    }
                },
                actions = {
                    if (spec == ListSpec.Today && !withSidebar) SyncIndicator(onOpenSettings = onOpenSettings)
                    if (spec is ListSpec.Project && state.project != null) {
                        val board = isBoard
                        IconButton(onClick = { vm.setViewMode(if (board) ViewMode.LIST else ViewMode.BOARD, wide) }) {
                            Icon(
                                if (board) Icons.AutoMirrored.Outlined.ViewList else Icons.Outlined.ViewKanban,
                                contentDescription = stringResource(if (board) R.string.board_view_list else R.string.board_view_board),
                            )
                        }
                    }
                    if (spec.supportsSorting && !state.missing && !isBoard) SortMenu(state.sortMode, vm::setSortMode)
                    if (spec is ListSpec.Project && state.project != null) {
                        ProjectMenu(
                            archived = state.readOnly,
                            onAddSection = { sectionDialog = SectionDialog(null, "") },
                            onEdit = { editProject = true },
                            onSaveTemplate = { saveTemplate = true },
                            onArchive = { vm.setArchived(!(state.project?.archived ?: false)) },
                            onDelete = {
                                if (vm.projectHasContent()) confirmDeleteProject = true
                                else { vm.deleteProject(); onBack?.invoke() }
                            },
                        )
                    }
                    if (spec is ListSpec.Label && state.label != null) {
                        LabelMenu(onEdit = { editLabel = true }, onDelete = { confirmDeleteLabel = true })
                    }
                    if (spec is ListSpec.Filter && state.filter != null) {
                        FilterMenu(onEdit = { editFilter = true }, onDelete = { vm.deleteFilter(); onBack?.invoke() })
                    }
                },
            )
        },
        floatingActionButton = {
            if (newTaskRoute != null && !state.readOnly) {
                // AP26: „+“ öffnet die Schnelleingabe; die Leiste wächst aus diesem Knopf heraus.
                var fabBounds by remember { mutableStateOf<Rect?>(null) }
                FloatingActionButton(
                    onClick = {
                        if (quickAdd != null) quickAdd.open(newTaskRoute, fabBounds)
                        else editor.open(newTaskRoute.copy(nonce = System.nanoTime()))
                    },
                    modifier = Modifier
                        .onGloballyPositioned { fabBounds = it.boundsInRoot() }
                        .graphicsLayer { alpha = if (quickAdd?.covering == true) 0f else 1f },
                ) {
                    Icon(Icons.Filled.Add, contentDescription = stringResource(R.string.action_new_task))
                }
            }
        },
        snackbarHost = { SnackbarHost(LocalSnackbarHost.current) },
    ) { padding ->
        Column(Modifier.padding(padding).fillMaxSize()) {
            if (state.readOnly) ArchivedBanner(onRestore = { vm.setArchived(false) })
            if (spec == ListSpec.Search) IncludeDoneSwitch(state.includeDone, vm::setIncludeDone)
            state.filter?.let { f ->
                Text(
                    describeCriteria(f.criteria),
                    style = MaterialTheme.typography.bodyMedium,
                    color = AppTheme.colors.muted,
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp),
                )
            }
            Box(Modifier.weight(1f).fillMaxWidth()) {
            if (state.missing) {
                EmptyHint(
                    stringResource(
                        when (spec) {
                            is ListSpec.Label -> R.string.empty_label_missing
                            is ListSpec.Filter -> R.string.empty_filter_missing
                            else -> R.string.empty_project_missing
                        },
                    ),
                )
            } else if (isBoard && spec is ListSpec.Project) {
                ProjectBoard(
                    projectId = spec.projectId,
                    readOnly = state.project?.archived == true,
                    sections = BoardSectionCallbacks(
                        onAddSection = { sectionDialog = SectionDialog(null, "") },
                        onRename = { id, name -> sectionDialog = SectionDialog(id, name) },
                        onMove = vm::moveSection,
                        onDelete = vm::deleteSection,
                    ),
                )
            } else {
                TaskList(
                    state = state,
                    callbacks = callbacks,
                    onDrop = vm::dropInGroup,
                    onLevelDrop = { id, level, above ->
                        when (level) {
                            de.todoplaner.app.domain.DragLevel.MAIN -> vm.makeMainTask(id, madeMainText)
                            de.todoplaner.app.domain.DragLevel.CHILD -> if (above != null) vm.indentUnder(id, above) { madeSubtaskText.format(it) }
                            de.todoplaner.app.domain.DragLevel.SAME -> Unit
                        }
                    },
                    onToggleCollapsed = vm::toggleCollapsed,
                    onSectionAction = { header, action ->
                        when (action) {
                            SectionAction.ADD_TASK -> {
                                val route = EditorRoute(projectId = (spec as ListSpec.Project).projectId, sectionId = header.sectionId)
                                // Ohne sichtbares „+“: die Schnelleingabe blendet nur ein.
                                if (quickAdd != null) quickAdd.open(route, origin = null)
                                else editor.open(route.copy(nonce = System.nanoTime()))
                            }
                            SectionAction.RENAME -> sectionDialog = SectionDialog(header.sectionId, header.name.orEmpty())
                            SectionAction.UP -> vm.moveSection(header.sectionId!!, -1)
                            SectionAction.DOWN -> vm.moveSection(header.sectionId!!, 1)
                            SectionAction.DELETE -> vm.deleteSection(header.sectionId!!)
                        }
                    },
                    onAddSection = { sectionDialog = SectionDialog(null, "") },
                )
            }
            }
        }
    }

    deadlineFor?.let { row ->
        DeadlinePickerDialog(
            initialDate = row.deadlineDate,
            initialTime = row.deadlineTime,
            today = state.today,
            weekStart = state.weekStart,
            onConfirm = { date, time ->
                vm.setDeadline(row.id, date, time, onDefaultReminder = notificationPermission.askOnce)
                deadlineFor = null
            },
            onDismiss = { deadlineFor = null },
        )
    }

    pickParentFor?.let { taskId ->
        ParentPickerDialog(
            candidates = remember(taskId, state.items) { vm.parentChoices(taskId) },
            onPick = { parentId ->
                pickParentFor = null
                vm.makeSubtask(taskId, parentId) { madeSubtaskText.format(it) }
            },
            onDismiss = { pickParentFor = null },
        )
    }

    scheduleTaskId?.let { taskId ->
        ScheduleBlockDialog(taskId = taskId, blockId = null, defaultDate = null, onDismiss = { scheduleTaskId = null })
    }

    sectionDialog?.let { dialog ->
        NameColorDialog(
            title = stringResource(if (dialog.sectionId == null) R.string.section_new else R.string.section_rename),
            initialName = dialog.name,
            initialColor = null,
            maxLength = Limits.SECTION_NAME,
            confirmLabel = stringResource(R.string.action_save),
            onConfirm = { name, _ ->
                if (dialog.sectionId == null) vm.addSection(name) else vm.renameSection(dialog.sectionId, name)
                sectionDialog = null
            },
            onDismiss = { sectionDialog = null },
        )
    }

    val project = state.project
    if (editProject && project != null) {
        NameColorDialog(
            title = stringResource(R.string.project_edit),
            initialName = project.name,
            initialColor = project.color,
            maxLength = Limits.PROJECT_NAME,
            confirmLabel = stringResource(R.string.action_save),
            onConfirm = { name, color -> vm.renameProject(name, color); editProject = false },
            onDismiss = { editProject = false },
        )
    }
    if (saveTemplate && project != null) {
        SaveTemplateDialog(projectId = project.id, projectName = project.name, onDismiss = { saveTemplate = false })
    }
    if (confirmDeleteProject && project != null) {
        ConfirmDialog(
            title = stringResource(R.string.project_delete_title),
            text = stringResource(R.string.project_delete_text, project.name),
            confirmLabel = stringResource(R.string.action_delete),
            onConfirm = { confirmDeleteProject = false; vm.deleteProject(); onBack?.invoke() },
            onDismiss = { confirmDeleteProject = false },
        )
    }
    val label = state.label
    if (editLabel && label != null) {
        NameColorDialog(
            title = stringResource(R.string.label_edit),
            initialName = label.name,
            initialColor = label.color,
            maxLength = Limits.LABEL_NAME,
            confirmLabel = stringResource(R.string.action_save),
            onConfirm = { name, color -> vm.updateLabel(name, color); editLabel = false },
            onDismiss = { editLabel = false },
        )
    }
    val filterInfo = state.filter
    if (editFilter && filterInfo != null) {
        val snapshot by LocalAppContainer.current.repository.snapshot.collectAsStateWithLifecycle()
        val stored = snapshot.filters.firstOrNull { it.id == filterInfo.id && !it.deleted }
        FilterEditorDialog(
            filter = stored,
            onConfirm = { draft -> vm.updateFilter(draft); editFilter = false },
            onDismiss = { editFilter = false },
        )
    }
    if (confirmDeleteLabel && label != null) {
        ConfirmDialog(
            title = stringResource(R.string.label_delete_title),
            text = stringResource(R.string.label_delete_text, label.name),
            confirmLabel = stringResource(R.string.action_delete),
            onConfirm = { confirmDeleteLabel = false; vm.deleteLabel(); onBack?.invoke() },
            onDismiss = { confirmDeleteLabel = false },
        )
    }
}

/** Hinweis „archiviert“ mit „Wiederherstellen“ über der Projektansicht (Liste wie Board). */
@Composable
private fun ArchivedBanner(onRestore: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .background(MaterialTheme.colorScheme.surfaceVariant)
            .padding(start = 16.dp, end = 8.dp)
            .heightIn(min = 48.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            stringResource(R.string.project_archived_banner),
            style = MaterialTheme.typography.bodyMedium,
            modifier = Modifier.weight(1f).padding(vertical = 8.dp),
        )
        TextButton(onClick = onRestore) { Text(stringResource(R.string.action_unarchive)) }
    }
}

/** „Erledigte einbeziehen“ unter dem Suchfeld, Vorgabe aus (UI-LEITFADEN, Vorgaben für AP22). */
@Composable
private fun IncludeDoneSwitch(checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .toggleable(value = checked, role = Role.Switch, onValueChange = onChange)
            .padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(stringResource(R.string.search_include_done), modifier = Modifier.weight(1f))
        Switch(checked = checked, onCheckedChange = null)
    }
}

private data class SectionDialog(val sectionId: String?, val name: String)

enum class SectionAction { ADD_TASK, RENAME, UP, DOWN, DELETE }

@Composable
private fun ListTitle(spec: ListSpec, state: ListUiState, onQuery: (String) -> Unit) {
    when (spec) {
        ListSpec.Today -> Column {
            Text(stringResource(R.string.nav_today), maxLines = 1)
            Text(
                formatShortDate(state.today, state.today, appLocale()),
                style = MaterialTheme.typography.bodyMedium,
                color = AppTheme.colors.muted,
            )
        }
        // AP27 (W7): Kopf wie die Projektseite, mit Eingangssymbol statt Farbpunkt.
        ListSpec.Inbox -> Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Outlined.Inbox, contentDescription = null, modifier = Modifier.padding(end = 8.dp))
            Text(stringResource(R.string.nav_inbox), maxLines = 1)
        }
        is ListSpec.Upcoming -> Text(stringResource(R.string.nav_upcoming))
        is ListSpec.Project -> Row(verticalAlignment = Alignment.CenterVertically) {
            state.project?.let {
                // W21: Ordner in der Projektfarbe, so groß wie das Eingangssymbol im Kopf.
                ProjectFolderIcon(it.color, size = 24.dp)
                Spacer(Modifier.width(8.dp))
            }
            Text(
                state.project?.name ?: stringResource(R.string.project),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            if (state.project?.archived == true) {
                Spacer(Modifier.width(8.dp))
                Text(stringResource(R.string.project_archived_tag), style = MaterialTheme.typography.bodyMedium, color = AppTheme.colors.muted)
            }
        }
        is ListSpec.Label -> Row(verticalAlignment = Alignment.CenterVertically) {
            state.label?.let {
                ColorDot(it.color, size = 12.dp)
                Spacer(Modifier.width(8.dp))
            }
            Text(state.label?.name ?: stringResource(R.string.label), maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        is ListSpec.Filter -> Row(verticalAlignment = Alignment.CenterVertically) {
            state.filter?.let {
                ColorDot(it.color, size = 12.dp)
                Spacer(Modifier.width(8.dp))
            }
            Text(state.filter?.name ?: stringResource(R.string.filter), maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        ListSpec.Search -> {
            val focus = remember { FocusRequester() }
            LaunchedEffect(Unit) { focus.requestFocus() }
            val queryInput = rememberTextInput(state.query)
            TextField(
                value = queryInput.text,
                onValueChange = { onQuery(queryInput.input(it)) },
                placeholder = { Text(stringResource(R.string.search_hint)) },
                singleLine = true,
                trailingIcon = {
                    if (state.query.isNotEmpty()) {
                        IconButton(onClick = { onQuery("") }) {
                            Icon(Icons.Outlined.Close, contentDescription = stringResource(R.string.action_clear_search))
                        }
                    }
                },
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                colors = TextFieldDefaults.colors(
                    focusedContainerColor = Color.Transparent,
                    unfocusedContainerColor = Color.Transparent,
                    unfocusedIndicatorColor = MaterialTheme.colorScheme.outline,
                ),
                modifier = Modifier.fillMaxWidth().focusRequester(focus),
            )
        }
    }
}

@Composable
private fun SortMenu(mode: SortMode, onSelect: (SortMode) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Box {
        IconButton(onClick = { open = true }) {
            Icon(Icons.AutoMirrored.Outlined.Sort, contentDescription = stringResource(R.string.sort_title))
        }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            listOf(
                SortMode.MANUAL to R.string.sort_manual,
                SortMode.PRIORITY to R.string.sort_priority,
                SortMode.DEADLINE to R.string.sort_deadline,
            ).forEach { (value, label) ->
                DropdownMenuItem(
                    text = { Text(stringResource(label)) },
                    leadingIcon = { RadioButton(selected = mode == value, onClick = null, colors = FieldColors.radio()) },
                    onClick = { onSelect(value); open = false },
                )
            }
        }
    }
}

@Composable
private fun ProjectMenu(
    archived: Boolean,
    onAddSection: () -> Unit,
    onEdit: () -> Unit,
    onSaveTemplate: () -> Unit,
    onArchive: () -> Unit,
    onDelete: () -> Unit,
) {
    var open by remember { mutableStateOf(false) }
    Box {
        IconButton(onClick = { open = true }) {
            Icon(Icons.Outlined.MoreVert, contentDescription = stringResource(R.string.cd_project_menu))
        }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            if (!archived) {
                DropdownMenuItem(text = { Text(stringResource(R.string.section_new)) }, onClick = { open = false; onAddSection() })
            }
            DropdownMenuItem(text = { Text(stringResource(R.string.project_edit)) }, onClick = { open = false; onEdit() })
            // Auch bei archivierten Projekten: Speichern als Vorlage ändert das Projekt nicht (UI-LEITFADEN nach AP16).
            DropdownMenuItem(text = { Text(stringResource(R.string.template_save)) }, onClick = { open = false; onSaveTemplate() })
            DropdownMenuItem(
                text = { Text(stringResource(if (archived) R.string.action_unarchive else R.string.action_archive)) },
                onClick = { open = false; onArchive() },
            )
            DropdownMenuItem(
                text = { Text(stringResource(R.string.action_delete), color = MaterialTheme.colorScheme.error) },
                onClick = { open = false; onDelete() },
            )
        }
    }
}

@Composable
private fun FilterMenu(onEdit: () -> Unit, onDelete: () -> Unit) {
    var open by remember { mutableStateOf(false) }
    Box {
        IconButton(onClick = { open = true }) {
            Icon(Icons.Outlined.MoreVert, contentDescription = stringResource(R.string.cd_filter_menu))
        }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            DropdownMenuItem(text = { Text(stringResource(R.string.filter_edit)) }, onClick = { open = false; onEdit() })
            DropdownMenuItem(
                text = { Text(stringResource(R.string.filter_delete), color = MaterialTheme.colorScheme.error) },
                onClick = { open = false; onDelete() },
            )
        }
    }
}

@Composable
private fun LabelMenu(onEdit: () -> Unit, onDelete: () -> Unit) {
    var open by remember { mutableStateOf(false) }
    Box {
        IconButton(onClick = { open = true }) {
            Icon(Icons.Outlined.MoreVert, contentDescription = stringResource(R.string.cd_label_menu))
        }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            DropdownMenuItem(text = { Text(stringResource(R.string.label_edit)) }, onClick = { open = false; onEdit() })
            DropdownMenuItem(
                text = { Text(stringResource(R.string.action_delete), color = MaterialTheme.colorScheme.error) },
                onClick = { open = false; onDelete() },
            )
        }
    }
}

@Composable
private fun TaskList(
    state: ListUiState,
    callbacks: RowCallbacks,
    onDrop: (String, List<String>) -> Unit,
    onLevelDrop: (String, de.todoplaner.app.domain.DragLevel, String?) -> Unit,
    onToggleCollapsed: (String) -> Unit,
    onSectionAction: (ListItem.Header, SectionAction) -> Unit,
    onAddSection: () -> Unit,
) {
    val listState = rememberLazyListState()
    val drag = rememberDragReorderState(listState, onDrop, onLevelDrop)
    val haptics = LocalHapticFeedback.current
    LaunchedEffect(state.items) { drag.reset() }
    val items = drag.items ?: state.items
    val canDrag = state.spec.supportsManualOrder && state.sortMode == SortMode.MANUAL && !state.readOnly
    val currentItems by rememberUpdatedState(state.items)

    LazyColumn(
        state = listState,
        contentPadding = PaddingValues(bottom = 96.dp),
        modifier = Modifier
            .fillMaxSize()
            .then(
                if (canDrag) {
                    Modifier.pointerInput(state.spec) {
                        detectDragGesturesAfterLongPress(
                            onDragStart = { offset ->
                                if (drag.start(offset.y, currentItems)) haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                            },
                            onDrag = { change, amount ->
                                if (drag.draggingKey != null) {
                                    change.consume()
                                    drag.drag(amount.y, amount.x)
                                }
                            },
                            onDragEnd = drag::end,
                            onDragCancel = drag::cancel,
                        )
                    }
                } else {
                    Modifier
                },
            ),
    ) {
        if (state.isEmpty) {
            item(key = "empty") { EmptyHint(emptyText(state)) }
        }
        items(items, key = { it.key }, contentType = { it::class }) { item ->
            when (item) {
                is ListItem.Header -> HeaderRow(item, state.today, state.readOnly, onToggleCollapsed, onSectionAction)
                is ListItem.Row -> {
                    val dragging = item.key == drag.draggingKey
                    TaskRow(
                        row = item.task,
                        today = state.today,
                        callbacks = callbacks,
                        modifier = if (dragging) {
                            Modifier
                                .zIndex(1f)
                                .graphicsLayer {
                                    translationY = drag.translation
                                    translationX = drag.levelShift
                                    shadowElevation = 8.dp.toPx()
                                }
                        } else {
                            Modifier.animateItem()
                        },
                    )
                }
                ListItem.AddSection -> TextButton(
                    onClick = onAddSection,
                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 8.dp).heightIn(min = 48.dp),
                ) {
                    Icon(Icons.Filled.Add, contentDescription = null)
                    Spacer(Modifier.width(8.dp))
                    Text(stringResource(R.string.section_new))
                }
            }
        }
    }
}

@Composable
private fun emptyText(state: ListUiState): String = when (val spec = state.spec) {
    ListSpec.Today -> stringResource(R.string.empty_today)
    ListSpec.Inbox -> stringResource(R.string.empty_inbox)
    is ListSpec.Upcoming -> stringResource(R.string.empty_upcoming, spec.days)
    is ListSpec.Project -> stringResource(R.string.empty_project)
    is ListSpec.Label -> stringResource(R.string.empty_label)
    is ListSpec.Filter -> stringResource(R.string.empty_filter)
    ListSpec.Search -> stringResource(if (state.query.isBlank()) R.string.empty_search_start else R.string.empty_search)
}

@Composable
fun EmptyHint(text: String) {
    Text(
        text,
        style = MaterialTheme.typography.bodyLarge,
        color = AppTheme.colors.muted,
        textAlign = TextAlign.Center,
        modifier = Modifier.fillMaxWidth().padding(horizontal = 32.dp, vertical = 48.dp),
    )
}

@Composable
private fun HeaderRow(
    header: ListItem.Header,
    today: LocalDate,
    readOnly: Boolean,
    onToggleCollapsed: (String) -> Unit,
    onSectionAction: (ListItem.Header, SectionAction) -> Unit,
) {
    val words = dateWords()
    val title = when (header.kind) {
        HeaderKind.OVERDUE -> stringResource(R.string.header_overdue)
        HeaderKind.TODAY -> stringResource(R.string.date_today) + " · " + formatShortDate(today, today, words.locale)
        HeaderKind.DAY -> {
            val date = header.date!!
            val days = ChronoUnit.DAYS.between(today, date)
            if (days in 0..6) formatRelativeDate(date, today, words) + " · " + formatShortDate(date, today, words.locale)
            else formatShortDate(date, today, words.locale)
        }
        HeaderKind.SECTION -> header.name.orEmpty()
    }
    val color = when (header.kind) {
        HeaderKind.OVERDUE -> AppTheme.colors.overdue
        else -> MaterialTheme.colorScheme.onBackground
    }
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .then(
                if (header.kind == HeaderKind.SECTION) Modifier.clickable { onToggleCollapsed("s:${header.sectionId}") } else Modifier,
            )
            .padding(start = 16.dp, top = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        // Titel und Zähler teilen sich den Platz links; die Schaltflächen stehen am rechten Rand.
        Row(
            Modifier.weight(1f),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(
                title,
                style = MaterialTheme.typography.titleMedium,
                color = color,
                modifier = Modifier.weight(1f, fill = false).semantics { heading() },
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            if (header.count > 0 || header.kind == HeaderKind.SECTION) {
                Text(header.count.toString(), style = MaterialTheme.typography.bodyMedium, color = AppTheme.colors.muted)
            }
        }
        if (header.kind == HeaderKind.SECTION) {
            Icon(
                if (header.collapsed) Icons.Outlined.ExpandMore else Icons.Outlined.ExpandLess,
                contentDescription = stringResource(
                    if (header.collapsed) R.string.action_expand_section else R.string.action_collapse_section,
                ),
            )
            if (!readOnly) SectionMenu(header, onSectionAction)
        }
    }
}

@Composable
private fun SectionMenu(header: ListItem.Header, onAction: (ListItem.Header, SectionAction) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Box {
        IconButton(onClick = { open = true }) {
            Icon(Icons.Outlined.MoreVert, contentDescription = stringResource(R.string.cd_section_menu, header.name.orEmpty()))
        }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            DropdownMenuItem(text = { Text(stringResource(R.string.action_new_task)) }, onClick = { open = false; onAction(header, SectionAction.ADD_TASK) })
            DropdownMenuItem(text = { Text(stringResource(R.string.section_rename)) }, onClick = { open = false; onAction(header, SectionAction.RENAME) })
            if (header.canMoveUp) {
                DropdownMenuItem(text = { Text(stringResource(R.string.action_move_up)) }, onClick = { open = false; onAction(header, SectionAction.UP) })
            }
            if (header.canMoveDown) {
                DropdownMenuItem(text = { Text(stringResource(R.string.action_move_down)) }, onClick = { open = false; onAction(header, SectionAction.DOWN) })
            }
            DropdownMenuItem(
                text = { Text(stringResource(R.string.action_delete), color = MaterialTheme.colorScheme.error) },
                onClick = { open = false; onAction(header, SectionAction.DELETE) },
            )
        }
    }
}

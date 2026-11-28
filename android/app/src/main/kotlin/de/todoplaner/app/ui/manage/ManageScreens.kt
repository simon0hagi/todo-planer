package de.todoplaner.app.ui.manage

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.MoreVert
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import de.todoplaner.app.R
import de.todoplaner.app.domain.Limits
import de.todoplaner.app.ui.LocalSnackbarHost
import de.todoplaner.app.ui.common.ColorDot
import de.todoplaner.app.ui.common.ProjectFolderIcon
import de.todoplaner.app.ui.common.ConfirmDialog
import de.todoplaner.app.ui.common.NameColorDialog
import de.todoplaner.app.ui.common.appViewModel
import de.todoplaner.app.ui.filter.FilterEditorDialog
import de.todoplaner.app.ui.filter.describeCriteria
import de.todoplaner.app.ui.list.EmptyHint
import androidx.compose.foundation.layout.Column
import de.todoplaner.app.ui.theme.AppTheme

/** Ein Eintrag zum Bearbeiten (id `null` = neu). */
private data class EditTarget(val id: String?, val name: String, val color: String)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ProjectsScreen(onBack: () -> Unit, onOpenProject: (String) -> Unit) {
    val vm = appViewModel { CatalogViewModel(it) }
    val state by vm.state.collectAsStateWithLifecycle()
    var edit by remember { mutableStateOf<EditTarget?>(null) }
    var confirmDelete by remember { mutableStateOf<ProjectItem?>(null) }
    // Vorlagen (AP16): Dialog „Aus Vorlage anlegen“ (Wert = vorgewählte Vorlage, "" = keine) und Umbenennen.
    var fromTemplate by remember { mutableStateOf<String?>(null) }
    var renameTemplate by remember { mutableStateOf<TemplateItem?>(null) }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(stringResource(R.string.projects_title)) },
                navigationIcon = {
                    if (de.todoplaner.app.ui.showsBackArrow()) IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = stringResource(R.string.action_back))
                    }
                },
            )
        },
        floatingActionButton = {
            FloatingActionButton(onClick = { edit = EditTarget(null, "", "teal") }) {
                Icon(Icons.Filled.Add, contentDescription = stringResource(R.string.project_new))
            }
        },
        snackbarHost = { SnackbarHost(LocalSnackbarHost.current) },
    ) { padding ->
        LazyColumn(Modifier.padding(padding).fillMaxSize(), contentPadding = PaddingValues(bottom = 96.dp)) {
            if (state.projects.isEmpty() && state.archivedProjects.isEmpty()) {
                item { EmptyHint(stringResource(R.string.projects_empty)) }
            }
            itemsIndexed(state.projects, key = { _, p -> p.id }) { index, project ->
                ProjectManageRow(
                    project = project,
                    canMoveUp = index > 0,
                    canMoveDown = index < state.projects.lastIndex,
                    onOpen = { onOpenProject(project.id) },
                    onEdit = { edit = EditTarget(project.id, project.name, project.color) },
                    onMove = { vm.moveProject(project.id, it) },
                    onArchive = { vm.setArchived(project.id, true) },
                    onDelete = { if (vm.projectHasContent(project.id)) confirmDelete = project else vm.deleteProject(project.id) },
                )
            }
            if (state.archivedProjects.isNotEmpty()) {
                item(key = "archived-header") {
                    Text(
                        stringResource(R.string.projects_archived),
                        style = MaterialTheme.typography.titleMedium,
                        modifier = Modifier.padding(start = 16.dp, top = 24.dp, bottom = 8.dp).semantics { heading() },
                    )
                }
                itemsIndexed(state.archivedProjects, key = { _, p -> p.id }) { _, project ->
                    ProjectManageRow(
                        project = project,
                        canMoveUp = false,
                        canMoveDown = false,
                        onOpen = { onOpenProject(project.id) },
                        onEdit = { edit = EditTarget(project.id, project.name, project.color) },
                        onMove = {},
                        onArchive = { vm.setArchived(project.id, false) },
                        onDelete = { if (vm.projectHasContent(project.id)) confirmDelete = project else vm.deleteProject(project.id) },
                    )
                }
            }
            item(key = "templates-header") {
                Row(
                    Modifier.fillMaxWidth().padding(start = 16.dp, top = 24.dp, end = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        stringResource(R.string.templates_title),
                        style = MaterialTheme.typography.titleMedium,
                        modifier = Modifier.weight(1f).semantics { heading() },
                    )
                    if (state.templates.isNotEmpty()) {
                        TextButton(onClick = { fromTemplate = "" }, modifier = Modifier.heightIn(min = 48.dp)) {
                            Text(stringResource(R.string.template_from))
                        }
                    }
                }
            }
            if (state.templates.isEmpty()) {
                item(key = "templates-empty") {
                    Text(
                        stringResource(R.string.templates_empty),
                        color = AppTheme.colors.muted,
                        style = MaterialTheme.typography.bodyMedium,
                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                    )
                }
            }
            itemsIndexed(state.templates, key = { _, t -> "t-" + t.id }) { _, template ->
                TemplateRow(
                    template = template,
                    onCreate = { fromTemplate = template.id },
                    onRename = { renameTemplate = template },
                    onDelete = { vm.deleteTemplate(template.id) },
                )
            }
        }
    }

    fromTemplate?.let { initial ->
        NewFromTemplateDialog(
            templates = state.templates,
            initialTemplateId = initial.ifEmpty { null },
            onConfirm = { templateId, name ->
                fromTemplate = null
                vm.createFromTemplate(templateId, name, onCreated = onOpenProject)
            },
            onDismiss = { fromTemplate = null },
        )
    }
    renameTemplate?.let { template ->
        NameColorDialog(
            title = stringResource(R.string.template_rename),
            initialName = template.name,
            initialColor = null,
            maxLength = Limits.PROJECT_NAME,
            confirmLabel = stringResource(R.string.action_save),
            onConfirm = { name, _ ->
                vm.renameTemplate(template.id, name)
                renameTemplate = null
            },
            onDismiss = { renameTemplate = null },
        )
    }

    edit?.let { target ->
        NameColorDialog(
            title = stringResource(if (target.id == null) R.string.project_new else R.string.project_edit),
            initialName = target.name,
            initialColor = target.color,
            maxLength = Limits.PROJECT_NAME,
            confirmLabel = stringResource(R.string.action_save),
            onConfirm = { name, color ->
                if (target.id == null) vm.createProject(name, color) else vm.updateProject(target.id, name, color)
                edit = null
            },
            onDismiss = { edit = null },
            extraActionLabel = if (target.id == null && state.templates.isNotEmpty()) stringResource(R.string.template_from_short) else null,
            onExtraAction = { edit = null; fromTemplate = "" },
        )
    }
    confirmDelete?.let { project ->
        ConfirmDialog(
            title = stringResource(R.string.project_delete_title),
            text = stringResource(R.string.project_delete_text, project.name),
            confirmLabel = stringResource(R.string.action_delete),
            onConfirm = { vm.deleteProject(project.id); confirmDelete = null },
            onDismiss = { confirmDelete = null },
        )
    }
}

/** Zeile einer Vorlage: Name, Anzahl Abschnitte/Aufgaben, Menü (AP16). */
@Composable
private fun TemplateRow(template: TemplateItem, onCreate: () -> Unit, onRename: () -> Unit, onDelete: () -> Unit) {
    var menu by remember { mutableStateOf(false) }
    Row(
        Modifier.fillMaxWidth().heightIn(min = 56.dp).padding(start = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(Icons.Outlined.ContentCopy, contentDescription = null, tint = AppTheme.colors.muted)
        Spacer(Modifier.width(16.dp))
        Column(Modifier.weight(1f).padding(vertical = 8.dp)) {
            Text(template.name, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(
                templateCountsText(template.counts),
                style = MaterialTheme.typography.bodySmall,
                color = if (template.counts == null) MaterialTheme.colorScheme.error else AppTheme.colors.muted,
            )
        }
        Box {
            IconButton(onClick = { menu = true }) {
                Icon(Icons.Outlined.MoreVert, contentDescription = stringResource(R.string.cd_menu_for, template.name))
            }
            DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                DropdownMenuItem(text = { Text(stringResource(R.string.template_create_project)) }, onClick = { menu = false; onCreate() })
                DropdownMenuItem(text = { Text(stringResource(R.string.template_action_rename)) }, onClick = { menu = false; onRename() })
                DropdownMenuItem(
                    text = { Text(stringResource(R.string.action_delete), color = MaterialTheme.colorScheme.error) },
                    onClick = { menu = false; onDelete() },
                )
            }
        }
    }
}

@Composable
private fun ProjectManageRow(
    project: ProjectItem,
    canMoveUp: Boolean,
    canMoveDown: Boolean,
    onOpen: () -> Unit,
    onEdit: () -> Unit,
    onMove: (Int) -> Unit,
    onArchive: () -> Unit,
    onDelete: () -> Unit,
) {
    var menu by remember { mutableStateOf(false) }
    Row(
        Modifier.fillMaxWidth().heightIn(min = 56.dp).clickable(onClick = onOpen).padding(start = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        ProjectFolderIcon(project.color)
        Spacer(Modifier.width(16.dp))
        Text(project.name, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
        if (project.openCount > 0) Text(project.openCount.toString(), color = AppTheme.colors.muted)
        Box {
            IconButton(onClick = { menu = true }) {
                Icon(Icons.Outlined.MoreVert, contentDescription = stringResource(R.string.cd_menu_for, project.name))
            }
            DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                DropdownMenuItem(text = { Text(stringResource(R.string.project_edit)) }, onClick = { menu = false; onEdit() })
                if (canMoveUp) DropdownMenuItem(text = { Text(stringResource(R.string.action_move_up)) }, onClick = { menu = false; onMove(-1) })
                if (canMoveDown) DropdownMenuItem(text = { Text(stringResource(R.string.action_move_down)) }, onClick = { menu = false; onMove(1) })
                DropdownMenuItem(
                    text = { Text(stringResource(if (project.archived) R.string.action_unarchive else R.string.action_archive)) },
                    onClick = { menu = false; onArchive() },
                )
                DropdownMenuItem(
                    text = { Text(stringResource(R.string.action_delete), color = MaterialTheme.colorScheme.error) },
                    onClick = { menu = false; onDelete() },
                )
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LabelsScreen(onBack: () -> Unit, onOpenLabel: (String) -> Unit) {
    val vm = appViewModel { CatalogViewModel(it) }
    val state by vm.state.collectAsStateWithLifecycle()
    var edit by remember { mutableStateOf<EditTarget?>(null) }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(stringResource(R.string.labels_title)) },
                navigationIcon = {
                    if (de.todoplaner.app.ui.showsBackArrow()) IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = stringResource(R.string.action_back))
                    }
                },
            )
        },
        floatingActionButton = {
            FloatingActionButton(onClick = { edit = EditTarget(null, "", "blue") }) {
                Icon(Icons.Filled.Add, contentDescription = stringResource(R.string.label_new))
            }
        },
        snackbarHost = { SnackbarHost(LocalSnackbarHost.current) },
    ) { padding ->
        LazyColumn(Modifier.padding(padding).fillMaxSize(), contentPadding = PaddingValues(bottom = 96.dp)) {
            if (state.labels.isEmpty()) item { EmptyHint(stringResource(R.string.labels_empty)) }
            itemsIndexed(state.labels, key = { _, l -> l.id }) { _, label ->
                var menu by remember { mutableStateOf(false) }
                Row(
                    Modifier.fillMaxWidth().heightIn(min = 56.dp).clickable { onOpenLabel(label.id) }.padding(start = 16.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    ColorDot(label.color, size = 12.dp)
                    Spacer(Modifier.width(16.dp))
                    Text(label.name, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                    if (label.openCount > 0) Text(label.openCount.toString(), color = AppTheme.colors.muted)
                    Box {
                        IconButton(onClick = { menu = true }) {
                            Icon(Icons.Outlined.MoreVert, contentDescription = stringResource(R.string.cd_menu_for, label.name))
                        }
                        DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                            DropdownMenuItem(
                                text = { Text(stringResource(R.string.label_edit)) },
                                onClick = { menu = false; edit = EditTarget(label.id, label.name, label.color) },
                            )
                            DropdownMenuItem(
                                text = { Text(stringResource(R.string.action_delete), color = MaterialTheme.colorScheme.error) },
                                onClick = { menu = false; vm.deleteLabel(label.id) },
                            )
                        }
                    }
                }
            }
        }
    }

    edit?.let { target ->
        NameColorDialog(
            title = stringResource(if (target.id == null) R.string.label_new else R.string.label_edit),
            initialName = target.name,
            initialColor = target.color,
            maxLength = Limits.LABEL_NAME,
            confirmLabel = stringResource(R.string.action_save),
            onConfirm = { name, color ->
                if (target.id == null) vm.createLabel(name, color) else vm.updateLabel(target.id, name, color)
                edit = null
            },
            onDismiss = { edit = null },
        )
    }
}

/** Filter-Verwaltung (O6): Liste nach sortOrder, Nach oben/unten, Bearbeiten, Löschen mit Rückgängig. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FiltersScreen(onBack: () -> Unit, onOpenFilter: (String) -> Unit) {
    val vm = appViewModel { CatalogViewModel(it) }
    val state by vm.state.collectAsStateWithLifecycle()
    // null = kein Dialog, "" = neuer Filter, sonst id des Filters.
    var edit by remember { mutableStateOf<String?>(null) }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(stringResource(R.string.filters_title)) },
                navigationIcon = {
                    if (de.todoplaner.app.ui.showsBackArrow()) IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = stringResource(R.string.action_back))
                    }
                },
            )
        },
        floatingActionButton = {
            FloatingActionButton(onClick = { edit = "" }) {
                Icon(Icons.Filled.Add, contentDescription = stringResource(R.string.filter_new))
            }
        },
        snackbarHost = { SnackbarHost(LocalSnackbarHost.current) },
    ) { padding ->
        LazyColumn(Modifier.padding(padding).fillMaxSize(), contentPadding = PaddingValues(bottom = 96.dp)) {
            if (state.filters.isEmpty()) item { EmptyHint(stringResource(R.string.filters_empty)) }
            itemsIndexed(state.filters, key = { _, f -> f.id }) { index, filter ->
                var menu by remember { mutableStateOf(false) }
                Row(
                    Modifier.fillMaxWidth().heightIn(min = 56.dp).clickable { onOpenFilter(filter.id) }.padding(start = 16.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    ColorDot(filter.color, size = 12.dp)
                    Spacer(Modifier.width(16.dp))
                    Column(Modifier.weight(1f).padding(vertical = 8.dp)) {
                        Text(filter.name, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(describeCriteria(filter.criteria), style = MaterialTheme.typography.bodySmall, color = AppTheme.colors.muted)
                    }
                    if (filter.count > 0) Text(filter.count.toString(), color = AppTheme.colors.muted)
                    Box {
                        IconButton(onClick = { menu = true }) {
                            Icon(Icons.Outlined.MoreVert, contentDescription = stringResource(R.string.cd_menu_for, filter.name))
                        }
                        DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                            DropdownMenuItem(text = { Text(stringResource(R.string.filter_edit)) }, onClick = { menu = false; edit = filter.id })
                            if (index > 0) {
                                DropdownMenuItem(text = { Text(stringResource(R.string.action_move_up)) }, onClick = { menu = false; vm.moveFilter(filter.id, -1) })
                            }
                            if (index < state.filters.lastIndex) {
                                DropdownMenuItem(text = { Text(stringResource(R.string.action_move_down)) }, onClick = { menu = false; vm.moveFilter(filter.id, 1) })
                            }
                            DropdownMenuItem(
                                text = { Text(stringResource(R.string.action_delete), color = MaterialTheme.colorScheme.error) },
                                onClick = { menu = false; vm.deleteFilter(filter.id) },
                            )
                        }
                    }
                }
            }
        }
    }

    edit?.let { id ->
        val existing = if (id.isEmpty()) null else vm.filter(id)
        FilterEditorDialog(
            filter = existing,
            onConfirm = { draft ->
                if (existing == null) vm.createFilter(draft, onCreated = onOpenFilter) else vm.updateFilter(existing.id, draft)
                edit = null
            },
            onDismiss = { edit = null },
        )
    }
}

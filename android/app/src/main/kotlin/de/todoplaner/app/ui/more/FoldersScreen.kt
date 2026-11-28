package de.todoplaner.app.ui.more

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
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
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.outlined.ExpandLess
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.Inbox
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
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
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import de.todoplaner.app.R
import de.todoplaner.app.domain.Limits
import de.todoplaner.app.ui.LocalSnackbarHost
import de.todoplaner.app.ui.SyncIndicator
import de.todoplaner.app.ui.common.ProjectFolderIcon
import de.todoplaner.app.ui.common.NameColorDialog
import de.todoplaner.app.ui.common.appViewModel
import de.todoplaner.app.ui.manage.CatalogUiState
import de.todoplaner.app.ui.manage.CatalogViewModel
import de.todoplaner.app.ui.manage.NewFromTemplateDialog
import de.todoplaner.app.ui.theme.AppTheme

/** Eine Zeile der Ordnerliste: Eingang ([projectId] `null`) oder Projekt. */
data class FolderRow(val projectId: String?, val name: String?, val color: String?, val count: Int, val archived: Boolean)

/**
 * Ordnerliste (AP27, W7): Eingang zuerst (Name `null` = „Eingang“), dann die Projekte in ihrer
 * Reihenfolge; archivierte getrennt dahinter (eingeklappt angezeigt). Rein, für Tests.
 */
fun folderRows(state: CatalogUiState): Pair<List<FolderRow>, List<FolderRow>> {
    val main = listOf(FolderRow(null, null, null, state.inboxCount, archived = false)) +
        state.projects.map { FolderRow(it.id, it.name, it.color, it.openCount, archived = false) }
    val archived = state.archivedProjects.map { FolderRow(it.id, it.name, it.color, it.openCount, archived = true) }
    return main to archived
}

/** Tab „Projekte“ am Handy und in der Rail: Eingang und Projekte; „Verwalten“ führt zur Projektverwaltung. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FoldersScreen(
    onInbox: () -> Unit,
    onProject: (String) -> Unit,
    onManageProjects: () -> Unit,
    onOpenSettings: () -> Unit,
) {
    val vm = appViewModel { CatalogViewModel(it) }
    val state by vm.state.collectAsStateWithLifecycle()
    var newProject by remember { mutableStateOf(false) }
    var fromTemplate by remember { mutableStateOf(false) }
    var showArchived by rememberSaveable { mutableStateOf(false) }
    val (rows, archived) = folderRows(state)

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(stringResource(R.string.projects_title)) },
                actions = {
                    TextButton(onClick = onManageProjects) { Text(stringResource(R.string.action_manage)) }
                    SyncIndicator(onOpenSettings = onOpenSettings)
                },
            )
        },
        snackbarHost = { SnackbarHost(LocalSnackbarHost.current) },
    ) { padding ->
        LazyColumn(Modifier.padding(padding).fillMaxSize()) {
            items(rows, key = { "f-" + (it.projectId ?: "inbox") }) { row ->
                FolderNavRow(row, onClick = { if (row.projectId == null) onInbox() else onProject(row.projectId) })
            }
            item(key = "new-project") {
                TextButton(onClick = { newProject = true }, modifier = Modifier.padding(start = 8.dp).heightIn(min = 48.dp)) {
                    Icon(Icons.Filled.Add, contentDescription = null)
                    Spacer(Modifier.width(8.dp))
                    Text(stringResource(R.string.project_new))
                }
            }
            if (archived.isNotEmpty()) {
                item(key = "archived-header") {
                    val expand = stringResource(R.string.cd_folders_archived_expand)
                    val collapse = stringResource(R.string.cd_folders_archived_collapse)
                    val title = stringResource(R.string.folders_archived, archived.size)
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .heightIn(min = 48.dp)
                            .clickable(role = Role.Button, onClickLabel = if (showArchived) collapse else expand) { showArchived = !showArchived }
                            .semantics(mergeDescendants = true) {
                                heading()
                                stateDescription = if (showArchived) collapse else expand
                            }
                            .padding(horizontal = 16.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(title, style = MaterialTheme.typography.titleSmall, color = AppTheme.colors.muted, modifier = Modifier.weight(1f))
                        Icon(if (showArchived) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore, contentDescription = null, tint = AppTheme.colors.muted)
                    }
                }
                if (showArchived) {
                    items(archived, key = { "a-" + it.projectId }) { row ->
                        FolderNavRow(row, onClick = { row.projectId?.let(onProject) })
                    }
                }
            }
        }
    }

    if (newProject) {
        NameColorDialog(
            title = stringResource(R.string.project_new),
            initialName = "",
            initialColor = "teal",
            maxLength = Limits.PROJECT_NAME,
            confirmLabel = stringResource(R.string.action_save),
            onConfirm = { name, color ->
                newProject = false
                vm.createProject(name, color, onCreated = onProject)
            },
            onDismiss = { newProject = false },
            extraActionLabel = if (state.templates.isNotEmpty()) stringResource(R.string.template_from_short) else null,
            onExtraAction = { newProject = false; fromTemplate = true },
        )
    }
    if (fromTemplate) {
        NewFromTemplateDialog(
            templates = state.templates,
            initialTemplateId = null,
            onConfirm = { templateId, name ->
                fromTemplate = false
                vm.createFromTemplate(templateId, name, onCreated = onProject)
            },
            onDismiss = { fromTemplate = false },
        )
    }
}

/** Eingang mit Eingangssymbol, Projekte mit Farbpunkt; Bildschirmleser „Uni, 4 offene Aufgaben“ (W19). */
@Composable
private fun FolderNavRow(row: FolderRow, onClick: () -> Unit) {
    val name = row.name ?: stringResource(R.string.nav_inbox)
    val description = if (row.count > 0) {
        LocalContext.current.resources.getQuantityString(R.plurals.cd_folder_count, row.count, name, row.count)
    } else {
        name
    }
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 56.dp)
            .clickable(onClick = onClick)
            .semantics { contentDescription = description }
            .padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(24.dp).clearAndSetSemantics { }, contentAlignment = Alignment.Center) {
            if (row.projectId == null) Icon(Icons.Outlined.Inbox, contentDescription = null) else ProjectFolderIcon(row.color)
        }
        Spacer(Modifier.width(16.dp))
        Text(
            name,
            style = MaterialTheme.typography.bodyLarge,
            color = if (row.archived) AppTheme.colors.muted else MaterialTheme.colorScheme.onBackground,
            modifier = Modifier.weight(1f).clearAndSetSemantics { },
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        if (row.count > 0) {
            Text(row.count.toString(), color = AppTheme.colors.muted, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.clearAndSetSemantics { })
        }
    }
}

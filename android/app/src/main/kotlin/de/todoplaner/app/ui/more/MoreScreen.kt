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
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material.icons.outlined.TaskAlt
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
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
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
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
import de.todoplaner.app.ui.common.NameColorDialog
import de.todoplaner.app.ui.common.appViewModel
import de.todoplaner.app.ui.manage.CatalogViewModel
import de.todoplaner.app.ui.manage.NewFromTemplateDialog
import de.todoplaner.app.ui.syncErrorText
import de.todoplaner.app.ui.theme.AppTheme
import de.todoplaner.core.repo.SyncState

/** „Mehr“: Demnächst, Suche, Erledigt, Papierkorb, Projekte, Labels, Filter, Einstellungen. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MoreScreen(
    onUpcoming: () -> Unit,
    onSearch: () -> Unit,
    onCompleted: () -> Unit,
    onTrash: () -> Unit,
    onProject: (String) -> Unit,
    onManageProjects: () -> Unit,
    onLabel: (String) -> Unit,
    onManageLabels: () -> Unit,
    onFilter: (String) -> Unit,
    onManageFilters: () -> Unit,
    onSettings: () -> Unit,
) {
    val vm = appViewModel { CatalogViewModel(it) }
    val state by vm.state.collectAsStateWithLifecycle()
    var newProject by remember { mutableStateOf(false) }
    var fromTemplate by remember { mutableStateOf(false) }

    Scaffold(
        topBar = { TopAppBar(title = { Text(stringResource(R.string.nav_more)) }) },
        snackbarHost = { SnackbarHost(LocalSnackbarHost.current) },
    ) { padding ->
        LazyColumn(Modifier.padding(padding).fillMaxSize()) {
            if (state.sync.state == SyncState.UNPAIRED || state.sync.state == SyncState.ERROR) {
                item {
                    Row(
                        Modifier.fillMaxWidth().clickable(onClick = onSettings).padding(16.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(Icons.Outlined.CloudOff, contentDescription = null, tint = AppTheme.colors.muted)
                        Spacer(Modifier.width(16.dp))
                        Text(
                            if (state.sync.state == SyncState.UNPAIRED) stringResource(R.string.sync_unpaired_hint)
                            else syncErrorText(state.sync.lastError),
                            style = MaterialTheme.typography.bodyMedium,
                            color = if (state.sync.state == SyncState.ERROR) AppTheme.colors.overdue else AppTheme.colors.muted,
                        )
                    }
                    HorizontalDivider(color = AppTheme.colors.divider)
                }
            }
            item { NavRow(Icons.Outlined.CalendarMonth, stringResource(R.string.nav_upcoming), onClick = onUpcoming) }
            item { NavRow(Icons.Outlined.Search, stringResource(R.string.nav_search), onClick = onSearch) }
            item { NavRow(Icons.Outlined.TaskAlt, stringResource(R.string.nav_completed), onClick = onCompleted) }
            item { NavRow(Icons.Outlined.Delete, stringResource(R.string.nav_trash), onClick = onTrash) }

            item {
                GroupHeader(stringResource(R.string.projects_title), stringResource(R.string.action_manage), onManageProjects)
            }
            items(state.projects, key = { "p-" + it.id }) { project ->
                NavRow(
                    icon = null,
                    colorKey = project.color,
                    text = project.name,
                    count = project.openCount,
                    onClick = { onProject(project.id) },
                )
            }
            item {
                TextButton(onClick = { newProject = true }, modifier = Modifier.padding(start = 8.dp).heightIn(min = 48.dp)) {
                    Icon(Icons.Filled.Add, contentDescription = null)
                    Spacer(Modifier.width(8.dp))
                    Text(stringResource(R.string.project_new))
                }
            }

            item { GroupHeader(stringResource(R.string.labels_title), stringResource(R.string.action_manage), onManageLabels) }
            if (state.labels.isEmpty()) {
                item {
                    Text(
                        stringResource(R.string.labels_empty),
                        color = AppTheme.colors.muted,
                        style = MaterialTheme.typography.bodyMedium,
                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                    )
                }
            }
            items(state.labels, key = { "l-" + it.id }) { label ->
                NavRow(icon = null, colorKey = label.color, text = label.name, count = label.openCount, onClick = { onLabel(label.id) })
            }
            item { GroupHeader(stringResource(R.string.filters_title), stringResource(R.string.action_manage), onManageFilters) }
            if (state.filters.isEmpty()) {
                item {
                    Text(
                        stringResource(R.string.filters_empty),
                        color = AppTheme.colors.muted,
                        style = MaterialTheme.typography.bodyMedium,
                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                    )
                }
            }
            items(state.filters, key = { "f-" + it.id }) { filter ->
                NavRow(icon = null, colorKey = filter.color, text = filter.name, count = filter.count, onClick = { onFilter(filter.id) })
            }
            item {
                HorizontalDivider(Modifier.padding(top = 8.dp), color = AppTheme.colors.divider)
                NavRow(Icons.Outlined.Settings, stringResource(R.string.nav_settings), onClick = onSettings)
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

@Composable
private fun GroupHeader(title: String, action: String, onAction: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().padding(start = 16.dp, top = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(title, style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f).semantics { heading() })
        TextButton(onClick = onAction) { Text(action) }
    }
}

@Composable
private fun NavRow(
    icon: ImageVector?,
    text: String,
    onClick: () -> Unit,
    colorKey: String? = null,
    count: Int = 0,
) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = 56.dp).clickable(onClick = onClick).padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(24.dp), contentAlignment = Alignment.Center) {
            if (icon != null) Icon(icon, contentDescription = null) else ColorDot(colorKey, size = 12.dp)
        }
        Spacer(Modifier.width(16.dp))
        Text(text, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
        if (count > 0) Text(count.toString(), color = AppTheme.colors.muted, style = MaterialTheme.typography.bodyMedium)
    }
}


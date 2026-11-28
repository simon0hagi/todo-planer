package de.todoplaner.app.ui.sidebar

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.Event
import androidx.compose.material.icons.outlined.Inbox
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material.icons.outlined.TaskAlt
import androidx.compose.material.icons.outlined.Today
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.isTraversalGroup
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import de.todoplaner.app.AppContainer
import de.todoplaner.app.R
import de.todoplaner.app.domain.Limits
import de.todoplaner.app.ui.SyncIndicator
import de.todoplaner.app.ui.common.ColorMarker
import de.todoplaner.app.ui.common.ColorMarkerIcon
import de.todoplaner.app.ui.common.NameColorDialog
import de.todoplaner.app.ui.common.appViewModel
import de.todoplaner.app.ui.filter.FilterEditorDialog
import de.todoplaner.app.ui.manage.CatalogViewModel
import de.todoplaner.app.ui.manage.NewFromTemplateDialog
import de.todoplaner.app.ui.syncErrorText
import de.todoplaner.app.ui.theme.AppTheme
import de.todoplaner.core.repo.SyncState
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn

/** Inhalt der Seitenleiste, neu berechnet bei jeder Änderung der Daten und beim Tageswechsel. */
class SidebarViewModel(container: AppContainer) : ViewModel() {
    private val clock = container.clock
    val entries: StateFlow<List<SidebarEntry>> =
        combine(container.repository.snapshot, clock.today) { data, today -> buildSidebar(data, today, clock.zone()) }
            .stateIn(
                viewModelScope,
                SharingStarted.Eagerly,
                buildSidebar(container.repository.snapshot.value, clock.today.value, clock.zone()),
            )
}

private enum class CreateDialog { PROJECT, TEMPLATE, LABEL, FILTER }

/**
 * Feste Seitenleiste ab 840 dp (UI-LEITFADEN „Vorgaben für AP26“): Inhalt und Reihenfolge wie die
 * Seitenleiste der Website. [selected] ist hervorgehoben; [onNavigate] wechselt ohne Übergang.
 */
@Composable
fun AppSidebar(selected: SidebarTarget?, onNavigate: (SidebarTarget) -> Unit, modifier: Modifier = Modifier) {
    val vm = appViewModel { SidebarViewModel(it) }
    val entries by vm.entries.collectAsStateWithLifecycle()
    val catalog = appViewModel(key = "sidebar-catalog") { CatalogViewModel(it) }
    val catalogState by catalog.state.collectAsStateWithLifecycle()
    var dialog by remember { mutableStateOf<CreateDialog?>(null) }
    val navigationName = stringResource(R.string.sidebar_title)

    Column(
        modifier
            .fillMaxHeight()
            .background(MaterialTheme.colorScheme.surface)
            .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Vertical + WindowInsetsSides.Start))
            .semantics {
                isTraversalGroup = true
                contentDescription = navigationName
            },
    ) {
        Text(
            stringResource(R.string.app_name),
            style = MaterialTheme.typography.titleLarge,
            fontWeight = FontWeight.SemiBold,
            color = MaterialTheme.colorScheme.onSurface,
            modifier = Modifier.padding(start = 20.dp, end = 16.dp, top = 16.dp, bottom = 8.dp).semantics { heading() },
        )
        LazyColumn(Modifier.weight(1f).fillMaxWidth().selectableGroup(), contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 8.dp)) {
            items(entries, key = { it.key }) { entry ->
                when (entry) {
                    is SidebarEntry.View -> SidebarRow(
                        icon = viewIcon(entry.target),
                        colorKey = null,
                        text = viewName(entry.target),
                        count = entry.count,
                        folder = entry.target == SidebarTarget.INBOX,
                        selected = entry.target == selected,
                        onClick = { onNavigate(entry.target) },
                    )
                    is SidebarEntry.Header -> GroupHeader(
                        group = entry.group,
                        onOpen = { onNavigate(entry.group.manage) },
                        onAdd = {
                            dialog = when (entry.group) {
                                SidebarGroup.FILTERS -> CreateDialog.FILTER
                                SidebarGroup.PROJECTS -> CreateDialog.PROJECT
                                SidebarGroup.LABELS -> CreateDialog.LABEL
                            }
                        },
                    )
                    is SidebarEntry.Item -> SidebarRow(
                        icon = null,
                        marker = entry.marker,
                        colorKey = entry.color,
                        text = entry.name,
                        count = entry.count,
                        folder = true,
                        selected = entry.target == selected,
                        onClick = { onNavigate(entry.target) },
                    )
                    is SidebarEntry.Empty -> Text(
                        stringResource(R.string.sidebar_projects_empty),
                        style = MaterialTheme.typography.bodySmall,
                        color = AppTheme.colors.muted,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 4.dp),
                    )
                }
            }
        }
        HorizontalDivider(color = AppTheme.colors.divider)
        Column(Modifier.padding(8.dp)) {
            SidebarRow(
                icon = Icons.Outlined.Settings,
                colorKey = null,
                text = stringResource(R.string.nav_settings),
                count = null,
                selected = selected == SidebarTarget.SETTINGS,
                onClick = { onNavigate(SidebarTarget.SETTINGS) },
            )
            SyncRow(onOpenSettings = { onNavigate(SidebarTarget.SETTINGS) })
        }
    }

    when (dialog) {
        CreateDialog.PROJECT -> NameColorDialog(
            title = stringResource(R.string.project_new),
            initialName = "",
            initialColor = "teal",
            maxLength = Limits.PROJECT_NAME,
            confirmLabel = stringResource(R.string.action_save),
            onConfirm = { name, color ->
                dialog = null
                catalog.createProject(name, color) { onNavigate(SidebarTarget(SidebarTarget.Kind.PROJECT, it)) }
            },
            onDismiss = { dialog = null },
            extraActionLabel = if (catalogState.templates.isNotEmpty()) stringResource(R.string.template_from_short) else null,
            onExtraAction = { dialog = CreateDialog.TEMPLATE },
        )
        CreateDialog.TEMPLATE -> NewFromTemplateDialog(
            templates = catalogState.templates,
            initialTemplateId = null,
            onConfirm = { templateId, name ->
                dialog = null
                catalog.createFromTemplate(templateId, name) { onNavigate(SidebarTarget(SidebarTarget.Kind.PROJECT, it)) }
            },
            onDismiss = { dialog = null },
        )
        CreateDialog.LABEL -> NameColorDialog(
            title = stringResource(R.string.label_new),
            initialName = "",
            initialColor = "blue",
            maxLength = Limits.LABEL_NAME,
            confirmLabel = stringResource(R.string.action_save),
            onConfirm = { name, color ->
                dialog = null
                catalog.createLabel(name, color)
            },
            onDismiss = { dialog = null },
        )
        CreateDialog.FILTER -> FilterEditorDialog(
            filter = null,
            onConfirm = { draft ->
                dialog = null
                catalog.createFilter(draft) { onNavigate(SidebarTarget(SidebarTarget.Kind.FILTER, it)) }
            },
            onDismiss = { dialog = null },
        )
        null -> Unit
    }
}

private fun viewIcon(target: SidebarTarget): ImageVector = when (target.kind) {
    SidebarTarget.Kind.INBOX -> Icons.Outlined.Inbox
    SidebarTarget.Kind.TODAY -> Icons.Outlined.Today
    SidebarTarget.Kind.UPCOMING -> Icons.Outlined.Event
    SidebarTarget.Kind.PLANNER -> Icons.Outlined.CalendarMonth
    SidebarTarget.Kind.SEARCH -> Icons.Outlined.Search
    SidebarTarget.Kind.COMPLETED -> Icons.Outlined.TaskAlt
    SidebarTarget.Kind.TRASH -> Icons.Outlined.Delete
    else -> Icons.Outlined.Settings
}

@Composable
private fun viewName(target: SidebarTarget): String = stringResource(
    when (target.kind) {
        SidebarTarget.Kind.INBOX -> R.string.nav_inbox
        SidebarTarget.Kind.TODAY -> R.string.nav_today
        SidebarTarget.Kind.UPCOMING -> R.string.nav_upcoming
        SidebarTarget.Kind.PLANNER -> R.string.nav_planner
        SidebarTarget.Kind.SEARCH -> R.string.nav_search
        SidebarTarget.Kind.COMPLETED -> R.string.nav_completed
        SidebarTarget.Kind.TRASH -> R.string.nav_trash
        else -> R.string.nav_settings
    },
)

/**
 * Eintrag: Symbol bzw. Farbpunkt, Name, Zähler. Gewählt: Akzentfarbe für Symbol und Text, Fläche
 * in der Hintergrundfarbe (wie die Website). Bildschirmleser: „Heute, 4 Aufgaben“.
 */
@Composable
private fun SidebarRow(
    icon: ImageVector?,
    colorKey: String?,
    marker: ColorMarker = ColorMarker.DOT,
    text: String,
    count: Int?,
    selected: Boolean,
    onClick: () -> Unit,
    /** Eingang oder Projekt (W19): Bildschirmleser „Uni, 4 offene Aufgaben“. */
    folder: Boolean = false,
) {
    val color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface
    val shown = count?.takeIf { it > 0 }
    val description = if (shown == null) {
        text
    } else {
        val plural = if (folder) R.plurals.cd_folder_count else R.plurals.cd_sidebar_count
        LocalContext.current.resources.getQuantityString(plural, shown, text, shown)
    }
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .clip(RoundedCornerShape(8.dp))
            .background(if (selected) MaterialTheme.colorScheme.background else Color.Transparent)
            .selectable(selected = selected, role = Role.Tab, onClick = onClick)
            .semantics { contentDescription = description }
            .padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(20.dp).clearAndSetSemantics { }, contentAlignment = Alignment.Center) {
            if (icon != null) Icon(icon, contentDescription = null, tint = color, modifier = Modifier.size(20.dp))
            else ColorMarkerIcon(marker, colorKey)
        }
        Spacer(Modifier.width(12.dp))
        Text(
            text,
            style = MaterialTheme.typography.bodyMedium,
            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
            color = color,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f).clearAndSetSemantics { },
        )
        if (shown != null) {
            Text(
                shown.toString(),
                style = MaterialTheme.typography.bodySmall,
                color = AppTheme.colors.muted,
                modifier = Modifier.clearAndSetSemantics { },
            )
        }
    }
}

/** Überschrift „Filter“, „Projekte“, „Labels“ (führt zur Verwaltung, wie die Website) und „+“. */
@Composable
private fun GroupHeader(group: SidebarGroup, onOpen: () -> Unit, onAdd: () -> Unit) {
    val title = stringResource(
        when (group) {
            SidebarGroup.FILTERS -> R.string.filters_title
            SidebarGroup.PROJECTS -> R.string.projects_title
            SidebarGroup.LABELS -> R.string.labels_title
        },
    )
    val addLabel = stringResource(
        when (group) {
            SidebarGroup.FILTERS -> R.string.filter_new
            SidebarGroup.PROJECTS -> R.string.project_new
            SidebarGroup.LABELS -> R.string.label_new
        },
    )
    Row(Modifier.fillMaxWidth().padding(top = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(
            title.uppercase(),
            style = MaterialTheme.typography.labelMedium,
            fontWeight = FontWeight.SemiBold,
            color = AppTheme.colors.muted,
            modifier = Modifier
                .weight(1f)
                .heightIn(min = 48.dp)
                .clip(RoundedCornerShape(8.dp))
                .clickable(role = Role.Button, onClick = onOpen)
                .semantics {
                    heading()
                    contentDescription = title
                }
                .padding(horizontal = 12.dp)
                .wrapContentHeight(Alignment.CenterVertically),
        )
        IconButton(onClick = onAdd) {
            Icon(Icons.Filled.Add, contentDescription = addLabel, tint = AppTheme.colors.muted)
        }
    }
}


/** Sync-Symbol (Verhalten nach AP24) mit Text nur bei Fehler oder „nicht gekoppelt“ (wie die Website). */
@Composable
private fun SyncRow(onOpenSettings: () -> Unit) {
    val container = de.todoplaner.app.ui.common.LocalAppContainer.current
    val status by container.syncControl.status.collectAsStateWithLifecycle()
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
        SyncIndicator(onOpenSettings = onOpenSettings)
        val text = when (status.state) {
            SyncState.UNPAIRED -> stringResource(R.string.sync_state_unpaired)
            SyncState.ERROR -> syncErrorText(status.lastError)
            else -> null
        }
        if (text != null) {
            Text(
                text,
                style = MaterialTheme.typography.bodySmall,
                color = if (status.state == SyncState.ERROR) AppTheme.colors.overdue else AppTheme.colors.muted,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f).clearAndSetSemantics { },
            )
        }
    }
}

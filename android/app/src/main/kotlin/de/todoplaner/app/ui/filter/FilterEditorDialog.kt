package de.todoplaner.app.ui.filter

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Flag
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import de.todoplaner.app.R
import de.todoplaner.app.domain.FilterDraft
import de.todoplaner.app.domain.FilterLimits
import de.todoplaner.app.domain.criteriaFromDraft
import de.todoplaner.app.domain.draftFromFilter
import de.todoplaner.app.domain.toggled
import de.todoplaner.app.domain.validateName
import de.todoplaner.app.ui.common.ColorChooser
import de.todoplaner.app.ui.common.ColorMarker
import de.todoplaner.app.ui.common.ColorMarkerIcon
import de.todoplaner.app.ui.common.LocalAppContainer
import de.todoplaner.app.ui.common.fieldErrorText
import de.todoplaner.app.ui.theme.AppTheme
import de.todoplaner.core.logic.INBOX_CRITERION
import de.todoplaner.core.logic.filterView
import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.model.DeadlineCriterion
import de.todoplaner.core.model.Filter
import de.todoplaner.core.model.LabelMode
import de.todoplaner.core.model.ScheduledCriterion
import de.todoplaner.app.ui.theme.FieldColors

/** Eine Wahlmöglichkeit; [note] z. B. „(archiviert)“ oder „(gelöscht)“. */
private data class Choice(val id: String, val name: String, val color: String?, val note: String? = null)

/** Projekte inkl. Eingang und archivierter, dazu gewählte ids, die es nicht mehr gibt. */
private fun projectChoices(data: DataSnapshot, selected: List<String>, inbox: String, archived: String, deleted: String, unknown: String): List<Choice> {
    val live = data.projects.filter { !it.deleted }.distinctBy { it.id }.sortedWith(compareBy({ it.sortOrder }, { it.id }))
    val choices = listOf(Choice(INBOX_CRITERION, inbox, null)) +
        live.filter { !it.archived }.map { Choice(it.id, it.name, it.color) } +
        live.filter { it.archived }.map { Choice(it.id, it.name, it.color, archived) }
    return choices + missing(choices, selected, data.projects.filter { it.deleted }.associate { it.id to it.name }, deleted, unknown)
}

private fun labelChoices(data: DataSnapshot, selected: List<String>, deleted: String, unknown: String): List<Choice> {
    val choices = data.labels.filter { !it.deleted }.distinctBy { it.id }
        .sortedWith(compareBy({ it.name.lowercase() }, { it.id }))
        .map { Choice(it.id, it.name, it.color) }
    return choices + missing(choices, selected, data.labels.filter { it.deleted }.associate { it.id to it.name }, deleted, unknown)
}

private fun missing(known: List<Choice>, selected: List<String>, deletedNames: Map<String, String>, deleted: String, unknown: String): List<Choice> {
    val ids = known.map { it.id }.toSet()
    return selected.filter { it !in ids }.map { Choice(it, deletedNames[it] ?: unknown, null, deleted) }
}

/** Filter-Editor (O6): Name, Farbe und Kriterien, mit Vorschau „n Aufgaben“. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun FilterEditorDialog(filter: Filter?, onConfirm: (FilterDraft) -> Unit, onDismiss: () -> Unit) {
    val container = LocalAppContainer.current
    val data by container.repository.snapshot.collectAsStateWithLifecycle()
    val today by container.clock.today.collectAsStateWithLifecycle()
    var draft by remember { mutableStateOf(draftFromFilter(filter)) }
    var showError by remember { mutableStateOf(false) }
    val error = validateName(draft.name, FilterLimits.NAME)
    val count = remember(data, today, draft) { filterView(data, criteriaFromDraft(draft), today, container.clock.now()).size }

    val inbox = stringResource(R.string.nav_inbox)
    val archived = stringResource(R.string.filter_archived)
    val deleted = stringResource(R.string.filter_deleted)
    val unknown = stringResource(R.string.filter_unknown)
    val projects = remember(data, draft.projectIds) { projectChoices(data, draft.projectIds, inbox, archived, deleted, unknown) }
    val labels = remember(data, draft.labelIds) { labelChoices(data, draft.labelIds, deleted, unknown) }

    fun submit() {
        if (error == null) onConfirm(draft) else showError = true
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(if (filter == null) R.string.filter_new else R.string.filter_edit)) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                OutlinedTextField(
                    value = draft.name,
                    onValueChange = { draft = draft.copy(name = it); showError = false },
                    label = { Text(stringResource(R.string.field_name)) },
                    placeholder = { Text(stringResource(R.string.filter_name_hint)) },
                    singleLine = true,
                    isError = showError && error != null,
                    supportingText = if (showError && error != null) {
                        { Text(fieldErrorText(error, max = FilterLimits.NAME)) }
                    } else null,
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
                    modifier = Modifier.fillMaxWidth(),
                )
                Text(stringResource(R.string.field_color), style = MaterialTheme.typography.labelLarge)
                ColorChooser(selected = draft.color, onSelect = { draft = draft.copy(color = it) })

                GroupTitle(stringResource(R.string.filter_priority), stringResource(R.string.filter_any_hint))
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    (1..4).forEach { p ->
                        val description = stringResource(R.string.cd_priority_n, p)
                        FilterChip(
                            selected = p in draft.priorities,
                            onClick = { draft = draft.copy(priorities = draft.priorities.toggled(p)) },
                            label = { Text("P$p") },
                            leadingIcon = { Icon(Icons.Outlined.Flag, contentDescription = null, tint = AppTheme.colors.priority(p)) },
                            modifier = Modifier.semantics { contentDescription = description },
                        )
                    }
                }

                GroupTitle(stringResource(R.string.filter_projects), stringResource(R.string.filter_any_hint))
                projects.forEach { c ->
                    CheckRow(c, checked = c.id in draft.projectIds, marker = ColorMarker.FOLDER) { draft = draft.copy(projectIds = draft.projectIds.toggled(c.id)) }
                }

                GroupTitle(stringResource(R.string.filter_labels), stringResource(R.string.filter_any_hint))
                if (labels.isEmpty()) {
                    Text(stringResource(R.string.filter_labels_none), color = AppTheme.colors.muted, style = MaterialTheme.typography.bodyMedium)
                } else {
                    labels.forEach { c ->
                        CheckRow(c, checked = c.id in draft.labelIds) { draft = draft.copy(labelIds = draft.labelIds.toggled(c.id)) }
                    }
                    Row {
                        listOf(LabelMode.ANY to R.string.filter_label_any, LabelMode.ALL to R.string.filter_label_all).forEach { (mode, text) ->
                            RadioRow(
                                text = stringResource(text),
                                selected = draft.labelMode == mode,
                                enabled = draft.labelIds.size >= 2,
                            ) { draft = draft.copy(labelMode = mode) }
                        }
                    }
                }

                GroupTitle(stringResource(R.string.filter_deadline), null)
                listOf(
                    null to R.string.filter_egal,
                    DeadlineCriterion.OVERDUE to R.string.filter_deadline_overdue,
                    DeadlineCriterion.TODAY to R.string.filter_deadline_today,
                    DeadlineCriterion.NEXT7 to R.string.filter_deadline_next7,
                    DeadlineCriterion.NEXT30 to R.string.filter_deadline_next30,
                    DeadlineCriterion.ANY to R.string.filter_deadline_any,
                    DeadlineCriterion.NONE to R.string.filter_deadline_none,
                ).forEach { (value, text) ->
                    RadioRow(stringResource(text), selected = draft.deadline == value) { draft = draft.copy(deadline = value) }
                }

                GroupTitle(stringResource(R.string.filter_scheduled), null)
                listOf(
                    null to R.string.filter_egal,
                    ScheduledCriterion.YES to R.string.filter_scheduled_yes,
                    ScheduledCriterion.NO to R.string.filter_scheduled_no,
                ).forEach { (value, text) ->
                    RadioRow(stringResource(text), selected = draft.scheduled == value) { draft = draft.copy(scheduled = value) }
                }

                Text(
                    pluralStringResource(R.plurals.filter_count, count, count),
                    style = MaterialTheme.typography.bodyMedium,
                    color = AppTheme.colors.muted,
                    modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                )
            }
        },
        confirmButton = { TextButton(onClick = ::submit) { Text(stringResource(R.string.action_save)) } },
        dismissButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.action_cancel)) } },
    )
}

@Composable
private fun GroupTitle(title: String, hint: String?) {
    Row(Modifier.padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(title, style = MaterialTheme.typography.labelLarge, modifier = Modifier.semantics { heading() })
        if (hint != null) {
            Spacer(Modifier.width(8.dp))
            Text(hint, style = MaterialTheme.typography.bodySmall, color = AppTheme.colors.muted)
        }
    }
}

@Composable
private fun CheckRow(choice: Choice, checked: Boolean, marker: ColorMarker = ColorMarker.DOT, onToggle: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .toggleable(value = checked, role = Role.Checkbox, onValueChange = { onToggle() }),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Checkbox(checked = checked, onCheckedChange = null, colors = FieldColors.checkbox())
        Spacer(Modifier.width(12.dp))
        if (choice.id != INBOX_CRITERION) {
            ColorMarkerIcon(marker, choice.color)
            Spacer(Modifier.width(8.dp))
        }
        Text(
            if (choice.note != null) "${choice.name} ${choice.note}" else choice.name,
            style = MaterialTheme.typography.bodyLarge,
            modifier = Modifier.weight(1f),
        )
    }
}

@Composable
private fun RadioRow(text: String, selected: Boolean, enabled: Boolean = true, onSelect: () -> Unit) {
    Row(
        Modifier
            .heightIn(min = 48.dp)
            .selectable(selected = selected, enabled = enabled, role = Role.RadioButton, onClick = onSelect)
            .padding(end = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        RadioButton(selected = selected, onClick = null, enabled = enabled, colors = FieldColors.radio())
        Spacer(Modifier.width(8.dp))
        Text(text, style = MaterialTheme.typography.bodyLarge, color = if (enabled) MaterialTheme.colorScheme.onSurface else AppTheme.colors.muted)
    }
}

/** Kurzbeschreibung der Kriterien für Verwaltung und Filterkopf. */
@Composable
fun describeCriteria(criteria: de.todoplaner.core.model.FilterCriteria): String {
    val parts = mutableListOf<String>()
    criteria.priorities?.takeIf { it.isNotEmpty() }?.let { list -> parts += list.joinToString(", ") { "P$it" } }
    val projects = criteria.projectIds.orEmpty()
    when {
        projects.size == 1 && projects[0] == INBOX_CRITERION -> parts += stringResource(R.string.nav_inbox)
        projects.isNotEmpty() -> parts += pluralStringResource(R.plurals.filter_summary_projects, projects.size, projects.size)
    }
    val labels = criteria.labelIds.orEmpty()
    when {
        labels.size == 1 -> parts += pluralStringResource(R.plurals.filter_summary_labels, 1, 1)
        labels.size > 1 -> parts += stringResource(
            R.string.filter_summary_labels_mode,
            pluralStringResource(R.plurals.filter_summary_labels, labels.size, labels.size),
            stringResource(if (criteria.labelMode == LabelMode.ALL) R.string.filter_summary_label_all else R.string.filter_summary_label_any),
        )
    }
    criteria.deadline?.let {
        parts += stringResource(
            when (it) {
                DeadlineCriterion.OVERDUE -> R.string.filter_deadline_overdue
                DeadlineCriterion.TODAY -> R.string.filter_deadline_today
                DeadlineCriterion.NEXT7 -> R.string.filter_deadline_next7
                DeadlineCriterion.NEXT30 -> R.string.filter_deadline_next30
                DeadlineCriterion.ANY -> R.string.filter_deadline_any
                DeadlineCriterion.NONE -> R.string.filter_deadline_none
            },
        )
    }
    criteria.scheduled?.let {
        parts += stringResource(if (it == ScheduledCriterion.YES) R.string.filter_summary_scheduled else R.string.filter_summary_not_scheduled)
    }
    return if (parts.isEmpty()) stringResource(R.string.filter_summary_all) else parts.joinToString(" · ")
}

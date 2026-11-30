package de.todoplaner.app.ui.manage

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import de.todoplaner.app.R
import de.todoplaner.app.domain.Limits
import de.todoplaner.app.domain.SaveTemplateResult
import de.todoplaner.app.domain.SizeLevel
import de.todoplaner.app.domain.TemplateCounts
import de.todoplaner.app.domain.estimateTemplateBytes
import de.todoplaner.app.domain.sizeLevel
import de.todoplaner.app.domain.templateCounts
import de.todoplaner.app.domain.validateName
import de.todoplaner.app.ui.common.LocalAppContainer
import de.todoplaner.app.ui.common.fieldErrorText
import de.todoplaner.app.ui.theme.AppTheme
import de.todoplaner.core.logic.templateFromProject
import kotlinx.coroutines.launch
import de.todoplaner.app.ui.theme.FieldColors

/*
 * Vorlagen (O15, AP16): „Als Vorlage speichern“ und „Aus Vorlage anlegen“. Gegenstück zu
 * web/src/features/templates/TemplateDialogs.tsx.
 */

/** „2 Abschnitte · 5 Aufgaben“ bzw. die Meldung für eine unlesbare Version. */
@Composable
fun templateCountsText(counts: TemplateCounts?): String =
    if (counts == null) {
        stringResource(R.string.template_unreadable)
    } else {
        pluralStringResource(R.plurals.template_sections, counts.sections, counts.sections) + " · " +
            pluralStringResource(R.plurals.template_tasks, counts.tasks, counts.tasks)
    }

/**
 * Speichert die Struktur des Projekts [projectId] als Vorlage (Name vorbelegt mit
 * [projectName]). Ab 80 % von 32 KiB steht eine Warnung da, über 32 KiB − 512 Byte wird nicht
 * gespeichert.
 */
@Composable
fun SaveTemplateDialog(projectId: String, projectName: String, onDismiss: () -> Unit) {
    val container = LocalAppContainer.current
    // Inhalt beim Öffnen festhalten; spätere Änderungen am Projekt ändern den Dialog nicht.
    val content = remember(projectId) { templateFromProject(container.repository.snapshot.value, projectId)?.toJson() }
    var name by rememberSaveable { mutableStateOf(projectName) }
    var showError by remember { mutableStateOf(false) }
    val error = validateName(name, Limits.PROJECT_NAME)
    val bytes = content?.let { estimateTemplateBytes(name, it) } ?: 0
    val level = sizeLevel(bytes)
    val kib = (bytes + 1023) / 1024
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { focus.requestFocus() }

    fun submit() {
        if (content == null) return onDismiss()
        if (error != null) {
            showError = true
            return
        }
        if (level == SizeLevel.TOO_LARGE) return
        container.appScope.launch {
            val result = container.catalogActions.saveTemplate(projectId, name)
            if (result !is SaveTemplateResult.TooLarge) onDismiss()
        }
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.template_save)) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it; showError = false },
                    label = { Text(stringResource(R.string.template_name)) },
                    singleLine = true,
                    isError = showError && error != null,
                    supportingText = if (showError && error != null) {
                        { Text(fieldErrorText(error, max = Limits.PROJECT_NAME)) }
                    } else null,
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Done),
                    keyboardActions = KeyboardActions(onDone = { submit() }),
                    modifier = Modifier.fillMaxWidth().focusRequester(focus),
                )
                Text(
                    if (content == null) stringResource(R.string.empty_project_missing)
                    else stringResource(R.string.template_contains, templateCountsText(templateCounts(content))),
                    style = MaterialTheme.typography.bodyMedium,
                )
                Text(stringResource(R.string.template_hint), style = MaterialTheme.typography.bodySmall, color = AppTheme.colors.muted)
                when (level) {
                    SizeLevel.TOO_LARGE -> Text(
                        stringResource(R.string.template_too_large, kib, Limits.RECORD_BYTES / 1024),
                        color = MaterialTheme.colorScheme.error,
                        style = MaterialTheme.typography.bodyMedium,
                        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                    )
                    SizeLevel.WARN -> Text(
                        stringResource(R.string.template_size_warning, kib, Limits.RECORD_BYTES / 1024),
                        style = MaterialTheme.typography.bodyMedium,
                    )
                    SizeLevel.OK -> Unit
                }
            }
        },
        confirmButton = {
            TextButton(onClick = ::submit, enabled = content != null && level != SizeLevel.TOO_LARGE) {
                Text(stringResource(R.string.action_save))
            }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.action_cancel)) } },
    )
}

/**
 * Vorlage wählen und daraus ein Projekt anlegen. Der Projektname folgt der gewählten Vorlage,
 * bis man ihn selbst ändert. Eine Vorlage mit unlesbarer Version lässt sich wählen, aber nicht
 * anlegen (Meldung aus LOGIC.md 12).
 */
@Composable
fun NewFromTemplateDialog(
    templates: List<TemplateItem>,
    initialTemplateId: String?,
    onConfirm: (templateId: String, name: String) -> Unit,
    onDismiss: () -> Unit,
) {
    var selectedId by rememberSaveable { mutableStateOf(templates.firstOrNull { it.id == initialTemplateId }?.id ?: templates.firstOrNull()?.id) }
    val selected = templates.firstOrNull { it.id == selectedId }
    var name by rememberSaveable { mutableStateOf(selected?.name.orEmpty()) }
    var nameEdited by rememberSaveable { mutableStateOf(false) }
    var showError by remember { mutableStateOf(false) }
    val error = validateName(name, Limits.PROJECT_NAME)
    val readable = selected?.counts != null

    fun submit() {
        val template = selected ?: return
        if (!readable) return
        if (error != null) {
            showError = true
            return
        }
        onConfirm(template.id, name.trim())
    }

    if (templates.isEmpty()) {
        AlertDialog(
            onDismissRequest = onDismiss,
            title = { Text(stringResource(R.string.template_from)) },
            text = { Text(stringResource(R.string.template_none)) },
            confirmButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.action_close)) } },
        )
        return
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.template_from)) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(stringResource(R.string.template_choose), style = MaterialTheme.typography.labelLarge)
                Column(Modifier.selectableGroup()) {
                    templates.forEach { t ->
                        val isSelected = t.id == selectedId
                        Row(
                            Modifier
                                .fillMaxWidth()
                                .heightIn(min = 48.dp)
                                .selectable(selected = isSelected, role = Role.RadioButton, onClick = {
                                    selectedId = t.id
                                    if (!nameEdited) name = t.name
                                }),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            RadioButton(selected = isSelected, onClick = null, colors = FieldColors.radio())
                            Column(Modifier.padding(start = 12.dp, top = 4.dp, bottom = 4.dp)) {
                                Text(t.name)
                                Text(
                                    templateCountsText(t.counts),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = if (t.counts == null) MaterialTheme.colorScheme.error else AppTheme.colors.muted,
                                )
                            }
                        }
                    }
                }
                if (selected != null && !readable) {
                    Text(
                        stringResource(R.string.template_unreadable),
                        color = MaterialTheme.colorScheme.error,
                        style = MaterialTheme.typography.bodyMedium,
                        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                    )
                }
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it; nameEdited = true; showError = false },
                    label = { Text(stringResource(R.string.template_project_name)) },
                    singleLine = true,
                    isError = showError && error != null,
                    supportingText = if (showError && error != null) {
                        { Text(fieldErrorText(error, max = Limits.PROJECT_NAME)) }
                    } else null,
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Done),
                    keyboardActions = KeyboardActions(onDone = { submit() }),
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
        confirmButton = {
            TextButton(onClick = ::submit, enabled = readable) { Text(stringResource(R.string.template_action_create)) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.action_cancel)) } },
    )
}

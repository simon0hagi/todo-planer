package de.todoplaner.app.ui.editor

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Label
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Flag
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Event
import androidx.compose.material.icons.outlined.Inbox
import androidx.compose.material.icons.outlined.MoreVert
import androidx.compose.material.icons.outlined.Notifications
import androidx.compose.material.icons.outlined.Repeat
import androidx.compose.material.icons.outlined.Timer
import androidx.compose.material.icons.outlined.ViewAgenda
import androidx.compose.material.icons.outlined.Visibility
import androidx.compose.material3.AssistChip
import androidx.compose.material3.AssistChipDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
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
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import de.todoplaner.app.R
import de.todoplaner.app.notify.NotificationPermissionRequest
import de.todoplaner.app.notify.ReminderPermissionHint
import de.todoplaner.app.notify.rememberNotificationPermissionRequest
import de.todoplaner.app.domain.FieldError
import de.todoplaner.app.domain.Limits
import de.todoplaner.app.domain.SizeLevel
import de.todoplaner.app.ui.LocalSnackbarHost
import de.todoplaner.app.ui.common.ProjectFolderIcon
import de.todoplaner.app.ui.common.ConfirmDialog
import de.todoplaner.app.ui.common.LocalEditorOpener
import de.todoplaner.app.ui.common.DeadlinePickerDialog
import de.todoplaner.app.ui.common.VisibleFromPickerDialog
import de.todoplaner.app.ui.common.savedAppViewModel
import de.todoplaner.app.ui.common.dateWords
import de.todoplaner.app.ui.common.fieldErrorText
import de.todoplaner.app.ui.common.recurrenceWords
import de.todoplaner.app.ui.common.rememberTextInput
import de.todoplaner.app.ui.format.describeRecurrence
import de.todoplaner.app.ui.format.formatDeadline
import de.todoplaner.core.logic.formatDuration
import de.todoplaner.app.ui.format.formatRelativeDate
import de.todoplaner.app.ui.list.CompleteCircle
import de.todoplaner.app.ui.list.EmptyHint
import de.todoplaner.app.ui.nav.EditorRoute
import de.todoplaner.app.ui.theme.AppTheme

/**
 * Aufgaben-Editor (Seite auf dem Handy, Bereich neben der Liste auf dem Tablet).
 * [onClose] schließt ohne weitere Rückfrage; ungespeicherte Änderungen fragt der Editor selbst ab.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun EditorScreen(route: EditorRoute, onClose: () -> Unit, vm: EditorViewModel = editorViewModel(route)) {
    val state by vm.state.collectAsStateWithLifecycle()
    val closed by vm.closed.collectAsStateWithLifecycle()
    val opener = LocalEditorOpener.current
    LaunchedEffect(closed) {
        if (closed) {
            // Nach „Duplizieren“ (W9): Editor der Kopie öffnen, Titel markiert.
            val copy = vm.copied.value
            onClose()
            if (copy != null) opener.open(EditorRoute(taskId = copy, selectTitle = true, nonce = System.nanoTime()))
        }
    }

    var confirmDiscard by remember { mutableStateOf(false) }
    val requestClose = { if (state.dirty) confirmDiscard = true else onClose() }
    BackHandler(enabled = state.dirty && !closed) { confirmDiscard = true }
    // Text im Feld „Unteraufgabe hinzufügen“; Strg+Enter übernimmt ihn vor dem Speichern (W12).
    var pendingSubtask by rememberSaveable { mutableStateOf("") }
    val saveFromKeyboard = {
        if (state.mode != EditorMode.MISSING && EditorField.START !in state.errors) {
            val added = pendingSubtask.isBlank() || vm.addSubtask(pendingSubtask) == null
            if (added) {
                pendingSubtask = ""
                vm.save()
            }
        }
    }

    Scaffold(
        modifier = Modifier.onPreviewKeyEvent { event ->
            val native = event.nativeKeyEvent
            // Auch das Loslassen schlucken, damit das Textfeld keinen Zeilenumbruch bekommt.
            val combo = isSaveShortcut(native.keyCode, true, native.isCtrlPressed, native.isMetaPressed, native.isAltPressed, native.isShiftPressed)
            if (combo && event.type == KeyEventType.KeyDown) saveFromKeyboard()
            combo
        },
        topBar = {
            TopAppBar(
                title = {
                    Text(
                        stringResource(
                            when {
                                state.mode == EditorMode.NEW && state.isSubtask -> R.string.editor_new_subtask
                                state.mode == EditorMode.NEW -> R.string.editor_new
                                else -> R.string.editor_edit
                            },
                        ),
                    )
                },
                navigationIcon = {
                    IconButton(onClick = requestClose) {
                        Icon(Icons.Outlined.Close, contentDescription = stringResource(R.string.action_close))
                    }
                },
                actions = {
                    if (state.mode != EditorMode.MISSING) {
                        // Start nach der Deadline: Speichern gesperrt (UI-LEITFADEN „Vorgaben für AP25“).
                        TextButton(onClick = { vm.save() }, enabled = EditorField.START !in state.errors) {
                            Text(stringResource(R.string.action_save))
                        }
                        if (state.mode == EditorMode.EDIT) {
                            EditorMenu(
                                completed = state.completed,
                                onToggleComplete = vm::saveAndToggleComplete,
                                onDuplicate = vm::saveAndDuplicate,
                                onDelete = vm::delete,
                            )
                        }
                    }
                },
            )
        },
        snackbarHost = { SnackbarHost(LocalSnackbarHost.current) },
    ) { padding ->
        if (state.mode == EditorMode.MISSING) {
            Box(Modifier.padding(padding)) { EmptyHint(stringResource(R.string.editor_missing)) }
        } else {
            EditorContent(state, vm, pendingSubtask, { pendingSubtask = it }, route.selectTitle, Modifier.padding(padding))
        }
    }

    if (confirmDiscard) {
        ConfirmDialog(
            title = stringResource(R.string.editor_discard_title),
            text = stringResource(R.string.editor_discard_text),
            confirmLabel = stringResource(R.string.action_discard),
            onConfirm = { confirmDiscard = false; onClose() },
            onDismiss = { confirmDiscard = false },
        )
    }
}

/** Das ViewModel zu [route]; derselbe Aufruf liefert dieselbe Instanz (z. B. für „Teilen an“). */
@Composable
fun editorViewModel(route: EditorRoute): EditorViewModel =
    savedAppViewModel(key = route.viewModelKey()) { container, saved -> EditorViewModel(route, container, saved) }

@Composable
private fun EditorMenu(completed: Boolean, onToggleComplete: () -> Unit, onDuplicate: () -> Unit, onDelete: () -> Unit) {
    var open by remember { mutableStateOf(false) }
    Box {
        IconButton(onClick = { open = true }) {
            Icon(Icons.Outlined.MoreVert, contentDescription = stringResource(R.string.cd_more_actions))
        }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            DropdownMenuItem(
                text = { Text(stringResource(if (completed) R.string.action_reopen else R.string.action_complete)) },
                onClick = { open = false; onToggleComplete() },
            )
            DropdownMenuItem(
                text = { Text(stringResource(R.string.action_duplicate)) },
                onClick = { open = false; onDuplicate() },
            )
            DropdownMenuItem(
                text = { Text(stringResource(R.string.action_delete), color = MaterialTheme.colorScheme.error) },
                onClick = { open = false; onDelete() },
            )
        }
    }
}

private enum class EditorDialog { DEADLINE, VISIBLE_FROM, LABELS, DURATION, RECURRENCE, REMINDER }

@Composable
private fun EditorContent(
    state: EditorUiState,
    vm: EditorViewModel,
    pendingSubtask: String,
    onPendingSubtask: (String) -> Unit,
    selectTitle: Boolean,
    modifier: Modifier,
) {
    val draft = state.draft
    var dialog by rememberSaveable { mutableStateOf<EditorDialog?>(null) }
    val titleFocus = remember { FocusRequester() }
    LaunchedEffect(Unit) { if (state.mode == EditorMode.NEW || selectTitle) titleFocus.requestFocus() }
    val words = dateWords()
    val notificationPermission = rememberNotificationPermissionRequest()
    // Standard-Erinnerung (W17) ist da: wie beim ersten Anlegen einer Erinnerung einmal nachfragen.
    val hasDefaultReminder = draft.defaultReminder.id != null
    LaunchedEffect(hasDefaultReminder) { if (hasDefaultReminder) notificationPermission.askOnce() }

    Column(
        modifier
            .fillMaxSize()
            .imePadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        if (state.isSubtask && state.parentTitle != null) {
            Text(
                stringResource(R.string.editor_subtask_of, state.parentTitle),
                style = MaterialTheme.typography.bodyMedium,
                color = AppTheme.colors.muted,
            )
        }
        val titleError = state.errors[EditorField.TITLE]
        val titleInput = rememberTextInput(draft.title)
        // Mit Auswahl, damit der Titel einer Kopie markiert ankommt (W9).
        var titleValue by remember {
            val text = titleInput.text
            mutableStateOf(TextFieldValue(text, if (selectTitle) TextRange(0, text.length) else TextRange(text.length)))
        }
        if (titleValue.text != titleInput.text) titleValue = TextFieldValue(titleInput.text, TextRange(titleInput.text.length))
        OutlinedTextField(
            value = titleValue,
            onValueChange = { value ->
                titleValue = value
                if (value.text != titleInput.text) vm.setTitle(titleInput.input(value.text))
            },
            label = { Text(stringResource(R.string.field_title)) },
            isError = titleError != null,
            supportingText = titleError?.let { { Text(fieldErrorText(it, max = Limits.TASK_TITLE)) } },
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Next),
            modifier = Modifier.fillMaxWidth().focusRequester(titleFocus),
        )
        val descriptionError = state.errors[EditorField.DESCRIPTION]
        val descriptionInput = rememberTextInput(draft.description)
        OutlinedTextField(
            value = descriptionInput.text,
            onValueChange = { vm.setDescription(descriptionInput.input(it)) },
            label = { Text(stringResource(R.string.field_description)) },
            minLines = 2,
            maxLines = 8,
            isError = descriptionError != null,
            supportingText = { DescriptionCounter(state, descriptionError) },
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
            modifier = Modifier.fillMaxWidth(),
        )

        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            val deadline = draft.deadlineDate
            EditorChip(
                icon = Icons.Outlined.Event,
                text = if (deadline == null) stringResource(R.string.field_deadline)
                else formatDeadline(deadline, draft.deadlineTime, state.today, words),
                tint = if (deadline != null && deadline < state.today) AppTheme.colors.overdue else null,
                onClick = { dialog = EditorDialog.DEADLINE },
            )
            if (!state.isSubtask) {
                // „Sichtbar ab“ direkt nach der Deadline; Unteraufgaben richten sich nach der Elternaufgabe.
                val start = draft.startDate
                EditorChip(
                    icon = Icons.Outlined.Visibility,
                    text = if (start == null) stringResource(R.string.field_visible_from)
                    else stringResource(R.string.visible_from_value, formatRelativeDate(start, state.today, words)),
                    tint = if (EditorField.START in state.errors) MaterialTheme.colorScheme.error else null,
                    onClick = { dialog = EditorDialog.VISIBLE_FROM },
                )
            }
            PriorityChip(draft.priority, vm::setPriority)
            if (!state.isSubtask) {
                ProjectChip(state, vm::setProject)
                if (draft.projectId != null && state.sections.isNotEmpty()) SectionChip(state, vm::setSection)
            }
            EditorChip(
                icon = Icons.AutoMirrored.Outlined.Label,
                text = if (draft.labelIds.isEmpty()) stringResource(R.string.field_labels)
                else state.labels.filter { it.id in draft.labelIds }.joinToString(", ") { it.name }
                    .ifEmpty { stringResource(R.string.field_labels) },
                onClick = { dialog = EditorDialog.LABELS },
            )
            EditorChip(
                icon = Icons.Outlined.Timer,
                text = draft.durationMin?.let(::formatDuration)
                    ?: state.subtaskSum?.let { stringResource(R.string.duration_sum, formatDuration(it)) }
                    ?: stringResource(R.string.field_duration),
                onClick = { dialog = EditorDialog.DURATION },
            )
            EditorChip(
                icon = Icons.Outlined.Repeat,
                text = draft.recurrence?.let { describeRecurrence(it, recurrenceWords()) } ?: stringResource(R.string.field_recurrence),
                onClick = { dialog = EditorDialog.RECURRENCE },
            )
        }
        state.errors[EditorField.START]?.let { error ->
            Text(
                fieldErrorText(error),
                color = MaterialTheme.colorScheme.error,
                style = MaterialTheme.typography.bodyMedium,
                modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
            )
        }
        if (!state.isSubtask && draft.startDate != null && draft.recurrence != null) {
            Text(
                stringResource(R.string.visible_from_recurring_hint),
                color = AppTheme.colors.muted,
                style = MaterialTheme.typography.bodyMedium,
            )
        }
        if (state.saveFailed) {
            Text(
                stringResource(R.string.editor_save_failed),
                color = MaterialTheme.colorScheme.error,
                style = MaterialTheme.typography.bodyMedium,
                modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
            )
        }
        state.errors[EditorField.RECURRENCE]?.let { error ->
            Text(fieldErrorText(error, range = Limits.INTERVAL), color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodyMedium)
        }
        state.errors[EditorField.LABELS]?.let { error ->
            Text(fieldErrorText(error, max = Limits.MAX_LABELS), color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodyMedium)
        }

        HorizontalDivider(color = AppTheme.colors.divider)
        RemindersSection(state, notificationPermission, onAdd = { dialog = EditorDialog.REMINDER }, onRemove = vm::removeReminder)

        if (!state.isSubtask) {
            HorizontalDivider(color = AppTheme.colors.divider)
            SubtasksSection(state, vm, pendingSubtask, onPendingSubtask)
        }
        Spacer(Modifier.heightIn(min = 24.dp))
    }

    when (dialog) {
        EditorDialog.DEADLINE -> DeadlinePickerDialog(
            initialDate = draft.deadlineDate,
            initialTime = draft.deadlineTime,
            today = state.today,
            weekStart = state.weekStart,
            onConfirm = { date, time -> vm.setDeadline(date, time); dialog = null },
            onDismiss = { dialog = null },
        )
        EditorDialog.VISIBLE_FROM -> VisibleFromPickerDialog(
            initialDate = draft.startDate,
            today = state.today,
            weekStart = state.weekStart,
            onConfirm = { vm.setStartDate(it); dialog = null },
            onDismiss = { dialog = null },
        )
        EditorDialog.LABELS -> LabelsDialog(state.labels, draft.labelIds, vm::toggleLabel) { dialog = null }
        EditorDialog.DURATION -> DurationDialog(draft.durationMin, state.subtaskSum, onConfirm = { vm.setDuration(it); dialog = null }) { dialog = null }
        EditorDialog.RECURRENCE -> RecurrenceDialog(
            initial = draft.recurrence,
            deadline = draft.deadlineDate,
            onConfirm = { vm.setRecurrence(it); dialog = null },
            onDismiss = { dialog = null },
        )
        EditorDialog.REMINDER -> ReminderDialog(
            today = state.today,
            deadline = draft.deadlineDate,
            onConfirm = { kind, at, offset ->
                if (vm.addReminder(kind, at, offset)) {
                    dialog = null
                    // Erste Erinnerung: jetzt (einmalig) nach der Erlaubnis für Benachrichtigungen fragen.
                    notificationPermission.askOnce()
                }
            },
            onDismiss = { dialog = null },
        )
        null -> Unit
    }
}

/**
 * Zähler unter der Beschreibung („1 234 / 10 000“). Warnt rechtzeitig vor der Zeichengrenze und
 * vor der 32-KiB-Grenze je Datensatz (DATA-MODEL.md); die Warnung steht als Text da, nicht nur
 * als Farbe.
 */
@Composable
private fun DescriptionCounter(state: EditorUiState, error: FieldError?) {
    val counter = stringResource(R.string.description_counter, state.descriptionLength, Limits.TASK_DESCRIPTION)
    val kib = (state.recordBytes + 1023) / 1024
    val message = when {
        error == FieldError.TOO_LARGE -> stringResource(R.string.description_too_large, kib, Limits.RECORD_BYTES / 1024)
        error != null -> fieldErrorText(error, max = Limits.TASK_DESCRIPTION)
        state.sizeLevel == SizeLevel.WARN -> stringResource(R.string.description_size_warning, kib, Limits.RECORD_BYTES / 1024)
        state.descriptionLength >= Limits.TASK_DESCRIPTION_WARN ->
            (Limits.TASK_DESCRIPTION - state.descriptionLength).let { left ->
                androidx.compose.ui.res.pluralStringResource(R.plurals.description_length_warning, left, left)
            }
        else -> null
    }
    val color = when {
        error != null -> MaterialTheme.colorScheme.error
        message != null -> MaterialTheme.colorScheme.onSurface
        else -> AppTheme.colors.muted
    }
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(
            message.orEmpty(),
            color = color,
            modifier = Modifier.weight(1f).semantics { if (message != null) liveRegion = LiveRegionMode.Polite },
        )
        Text(counter, color = color)
    }
}

@Composable
private fun EditorChip(icon: ImageVector, text: String, onClick: () -> Unit, tint: androidx.compose.ui.graphics.Color? = null) {
    AssistChip(
        onClick = onClick,
        label = { Text(text, maxLines = 1, overflow = TextOverflow.Ellipsis) },
        leadingIcon = { Icon(icon, contentDescription = null, modifier = Modifier.size(AssistChipDefaults.IconSize), tint = tint ?: AppTheme.colors.muted) },
        modifier = Modifier.heightIn(min = 48.dp),
    )
}

@Composable
private fun PriorityChip(priority: Int, onSelect: (Int) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Box {
        AssistChip(
            onClick = { open = true },
            label = { Text(stringResource(R.string.priority_short, priority)) },
            leadingIcon = { Icon(Icons.Filled.Flag, contentDescription = null, tint = AppTheme.colors.priority(priority), modifier = Modifier.size(AssistChipDefaults.IconSize)) },
            modifier = Modifier.heightIn(min = 48.dp).semantics { },
        )
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            (1..4).forEach { p ->
                DropdownMenuItem(
                    text = { Text(stringResource(R.string.priority_long, p)) },
                    leadingIcon = { Icon(Icons.Filled.Flag, contentDescription = null, tint = AppTheme.colors.priority(p)) },
                    onClick = { onSelect(p); open = false },
                )
            }
        }
    }
}

@Composable
private fun ProjectChip(state: EditorUiState, onSelect: (String?) -> Unit) {
    var open by remember { mutableStateOf(false) }
    val current = state.projects.firstOrNull { it.id == state.draft.projectId }
    Box {
        AssistChip(
            onClick = { open = true },
            label = { Text(current?.name ?: stringResource(R.string.nav_inbox), maxLines = 1, overflow = TextOverflow.Ellipsis) },
            leadingIcon = {
                if (current == null) Icon(Icons.Outlined.Inbox, contentDescription = null, modifier = Modifier.size(AssistChipDefaults.IconSize))
                else ProjectFolderIcon(current.color, size = AssistChipDefaults.IconSize)
            },
            modifier = Modifier.heightIn(min = 48.dp),
        )
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            DropdownMenuItem(
                text = { Text(stringResource(R.string.nav_inbox)) },
                leadingIcon = { Icon(Icons.Outlined.Inbox, contentDescription = null) },
                onClick = { onSelect(null); open = false },
            )
            state.projects.forEach { p ->
                DropdownMenuItem(
                    text = { Text(p.name) },
                    leadingIcon = { ProjectFolderIcon(p.color) },
                    onClick = { onSelect(p.id); open = false },
                )
            }
        }
    }
}

@Composable
private fun SectionChip(state: EditorUiState, onSelect: (String?) -> Unit) {
    var open by remember { mutableStateOf(false) }
    val current = state.sections.firstOrNull { it.id == state.draft.sectionId }
    Box {
        AssistChip(
            onClick = { open = true },
            label = { Text(current?.name ?: stringResource(R.string.section_none), maxLines = 1, overflow = TextOverflow.Ellipsis) },
            leadingIcon = { Icon(Icons.Outlined.ViewAgenda, contentDescription = null, modifier = Modifier.size(AssistChipDefaults.IconSize)) },
            modifier = Modifier.heightIn(min = 48.dp),
        )
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            DropdownMenuItem(text = { Text(stringResource(R.string.section_none)) }, onClick = { onSelect(null); open = false })
            state.sections.forEach { s ->
                DropdownMenuItem(text = { Text(s.name) }, onClick = { onSelect(s.id); open = false })
            }
        }
    }
}

@Composable
private fun RemindersSection(
    state: EditorUiState,
    notificationPermission: NotificationPermissionRequest,
    onAdd: () -> Unit,
    onRemove: (String) -> Unit,
) {
    Column {
        Text(
            stringResource(R.string.field_reminders),
            style = MaterialTheme.typography.titleMedium,
            modifier = Modifier.semantics { heading() },
        )
        state.draft.reminders.forEach { reminder ->
            val text = describeReminder(reminder, state.today)
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
                Icon(Icons.Outlined.Notifications, contentDescription = null, tint = AppTheme.colors.muted)
                Spacer(Modifier.width(12.dp))
                Text(text, modifier = Modifier.weight(1f))
                IconButton(onClick = { onRemove(reminder.id) }) {
                    Icon(Icons.Outlined.Close, contentDescription = stringResource(R.string.cd_remove_reminder, text))
                }
            }
        }
        if (state.draft.reminders.isNotEmpty()) ReminderPermissionHint(notificationPermission)
        TextButton(onClick = onAdd, modifier = Modifier.heightIn(min = 48.dp)) {
            Icon(Icons.Filled.Add, contentDescription = null)
            Spacer(Modifier.width(8.dp))
            Text(stringResource(R.string.reminder_add))
        }
    }
}

@Composable
private fun SubtasksSection(state: EditorUiState, vm: EditorViewModel, newTitle: String, setNewTitle: (String) -> Unit) {
    var error by remember { mutableStateOf<FieldError?>(null) }
    fun add() {
        error = vm.addSubtask(newTitle)
        if (error == null) setNewTitle("")
    }
    Column {
        Text(
            stringResource(R.string.field_subtasks),
            style = MaterialTheme.typography.titleMedium,
            modifier = Modifier.semantics { heading() },
        )
        state.draft.subtasks.forEach { sub ->
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
                CompleteCircle(priority = 4, completed = sub.done, title = sub.title, onClick = { vm.toggleSubtask(sub.id) })
                Text(
                    sub.title,
                    modifier = Modifier.weight(1f),
                    color = if (sub.done) AppTheme.colors.muted else MaterialTheme.colorScheme.onSurface,
                    textDecoration = if (sub.done) androidx.compose.ui.text.style.TextDecoration.LineThrough else null,
                )
                IconButton(onClick = { vm.removeSubtask(sub.id) }) {
                    Icon(Icons.Outlined.Close, contentDescription = stringResource(R.string.cd_remove_subtask, sub.title))
                }
            }
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            OutlinedTextField(
                value = newTitle,
                onValueChange = { setNewTitle(it); error = null },
                label = { Text(stringResource(R.string.subtask_add)) },
                singleLine = true,
                isError = error != null,
                supportingText = error?.let { { Text(fieldErrorText(it, max = Limits.TASK_TITLE)) } },
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Done),
                keyboardActions = KeyboardActions(onDone = { add() }),
                modifier = Modifier.weight(1f),
            )
            IconButton(onClick = ::add) {
                Icon(Icons.Filled.Add, contentDescription = stringResource(R.string.subtask_add))
            }
        }
    }
}

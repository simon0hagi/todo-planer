package de.todoplaner.app.ui.editor

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Switch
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
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import de.todoplaner.app.R
import de.todoplaner.app.domain.IntInput
import de.todoplaner.app.domain.Limits
import de.todoplaner.app.domain.parseIntInput
import de.todoplaner.app.ui.LocalAppZone
import de.todoplaner.app.ui.common.ColorDot
import de.todoplaner.app.ui.common.DateOnlyPickerDialog
import de.todoplaner.app.ui.common.TimePickerDialog
import de.todoplaner.app.ui.common.dateWords
import de.todoplaner.app.ui.common.fieldErrorText
import de.todoplaner.app.ui.common.recurrenceWords
import de.todoplaner.app.ui.format.describeRecurrence
import de.todoplaner.app.ui.format.OffsetWords
import de.todoplaner.app.ui.format.formatDeadline
import de.todoplaner.app.ui.format.formatOffset
import de.todoplaner.core.logic.formatDuration
import de.todoplaner.core.model.Freq
import de.todoplaner.core.model.Recurrence
import de.todoplaner.core.model.RecurrenceBasis
import de.todoplaner.core.model.ReminderKind
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import de.todoplaner.app.ui.theme.FieldColors

@Composable
fun LabelsDialog(labels: List<Option>, selected: List<String>, onToggle: (String) -> Unit, onDismiss: () -> Unit) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.field_labels)) },
        text = {
            if (labels.isEmpty()) {
                Text(stringResource(R.string.labels_none_yet))
            } else {
                Column(Modifier.verticalScroll(rememberScrollState())) {
                    labels.forEach { label ->
                        val checked = label.id in selected
                        val enabled = checked || selected.size < Limits.MAX_LABELS
                        Row(
                            Modifier
                                .fillMaxWidth()
                                .heightIn(min = 48.dp)
                                .toggleable(value = checked, enabled = enabled, role = Role.Checkbox) { onToggle(label.id) },
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Checkbox(checked = checked, onCheckedChange = null, enabled = enabled, colors = FieldColors.checkbox())
                            ColorDot(label.color, size = 10.dp)
                            Text(label.name)
                        }
                    }
                    if (selected.size >= Limits.MAX_LABELS) {
                        Text(stringResource(R.string.error_too_many_labels, Limits.MAX_LABELS), color = MaterialTheme.colorScheme.error)
                    }
                }
            }
        },
        confirmButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.action_done)) } },
    )
}

/**
 * Dauer (W16): Text wie `90`, `1,5 h`, `1h30` oder `1:30`. Leer = keine eigene Dauer; dann gilt
 * [subtaskSum] (Summe der offenen Unteraufgaben), falls vorhanden. Der Fehler erscheint nach „OK“.
 */
@Composable
fun DurationDialog(initial: Int?, subtaskSum: Int?, onConfirm: (Int?) -> Unit, onDismiss: () -> Unit) {
    var text by rememberSaveable { mutableStateOf(initial?.let(::formatDuration).orEmpty()) }
    var shown by rememberSaveable { mutableStateOf<String?>(null) }
    val parsed = durationInput(text)
    val error = when {
        shown != text -> null
        parsed is DurationInput.Unknown -> stringResource(R.string.duration_unknown)
        parsed is DurationInput.OutOfRange -> stringResource(R.string.duration_range)
        else -> null
    }
    val showSum = subtaskSum != null && text.isBlank()
    // Fokus gleich im Feld: Material zeigt den Platzhalter („Summe: …“) nur im fokussierten Feld.
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { focus.requestFocus() }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.field_duration)) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf(15, 30, 45, 60, 90, 120).forEach { minutes ->
                        val label = formatDuration(minutes)
                        FilterChip(
                            selected = parsed == DurationInput.Ok(minutes),
                            onClick = { text = label },
                            label = { Text(label) },
                        )
                    }
                }
                OutlinedTextField(
                    value = text,
                    onValueChange = { value -> text = value.take(20) },
                    label = { Text(stringResource(R.string.field_duration)) },
                    placeholder = {
                        Text(
                            if (showSum && subtaskSum != null) stringResource(R.string.duration_sum, formatDuration(subtaskSum))
                            else stringResource(R.string.duration_placeholder),
                        )
                    },
                    singleLine = true,
                    isError = error != null,
                    supportingText = when {
                        error != null -> { { Text(error) } }
                        showSum -> { { Text(stringResource(R.string.duration_sum_hint)) } }
                        else -> null
                    },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Text),
                    modifier = Modifier.fillMaxWidth().focusRequester(focus),
                )
            }
        },
        confirmButton = {
            TextButton(onClick = { (parsed as? DurationInput.Ok)?.let { onConfirm(it.minutes) } ?: run { shown = text } }) {
                Text(stringResource(R.string.action_ok))
            }
        },
        dismissButton = {
            Row {
                TextButton(onClick = { onConfirm(null) }) { Text(stringResource(R.string.duration_none)) }
                TextButton(onClick = onDismiss) { Text(stringResource(R.string.action_cancel)) }
            }
        },
    )
}

private enum class RecurrencePreset { NONE, DAILY, WEEKDAYS, WEEKLY, BIWEEKLY, MONTHLY, YEARLY, CUSTOM }

private fun presetOf(r: Recurrence?): RecurrencePreset = when {
    r == null -> RecurrencePreset.NONE
    r.basis != RecurrenceBasis.DEADLINE -> RecurrencePreset.CUSTOM
    r.freq == Freq.DAILY && r.interval == 1 -> RecurrencePreset.DAILY
    r.freq == Freq.WEEKLY && r.interval == 1 && r.weekdays.sorted() == listOf(1, 2, 3, 4, 5) -> RecurrencePreset.WEEKDAYS
    r.freq == Freq.WEEKLY && r.interval == 1 && r.weekdays.isEmpty() -> RecurrencePreset.WEEKLY
    r.freq == Freq.WEEKLY && r.interval == 2 && r.weekdays.isEmpty() -> RecurrencePreset.BIWEEKLY
    r.freq == Freq.MONTHLY && r.interval == 1 -> RecurrencePreset.MONTHLY
    r.freq == Freq.YEARLY && r.interval == 1 -> RecurrencePreset.YEARLY
    else -> RecurrencePreset.CUSTOM
}

/**
 * Wiederholung wählen: Vorlagen und „Benutzerdefiniert“ (Rhythmus, Abstand, Wochentage, ab
 * Erledigung). `monthDay` setzt der Editor beim Speichern auf den Tag der Deadline.
 */
@Composable
fun RecurrenceDialog(initial: Recurrence?, deadline: LocalDate?, onConfirm: (Recurrence?) -> Unit, onDismiss: () -> Unit) {
    var preset by rememberSaveable { mutableStateOf(presetOf(initial)) }
    var freq by rememberSaveable { mutableStateOf(initial?.freq ?: Freq.DAILY) }
    var intervalText by rememberSaveable { mutableStateOf((initial?.interval ?: 1).toString()) }
    var weekdays by rememberSaveable { mutableStateOf(initial?.weekdays.orEmpty()) }
    var fromCompletion by rememberSaveable { mutableStateOf(initial?.basis == RecurrenceBasis.COMPLETION) }
    val interval = parseIntInput(intervalText, Limits.INTERVAL, optional = false)
    val monthDay = initial?.monthDay ?: deadline?.dayOfMonth

    fun result(): Recurrence? = when (preset) {
        RecurrencePreset.NONE -> null
        RecurrencePreset.DAILY -> Recurrence(Freq.DAILY, 1, basis = RecurrenceBasis.DEADLINE)
        RecurrencePreset.WEEKDAYS -> Recurrence(Freq.WEEKLY, 1, weekdays = listOf(1, 2, 3, 4, 5), basis = RecurrenceBasis.DEADLINE)
        RecurrencePreset.WEEKLY -> Recurrence(Freq.WEEKLY, 1, basis = RecurrenceBasis.DEADLINE)
        RecurrencePreset.BIWEEKLY -> Recurrence(Freq.WEEKLY, 2, basis = RecurrenceBasis.DEADLINE)
        RecurrencePreset.MONTHLY -> Recurrence(Freq.MONTHLY, 1, monthDay = monthDay, basis = RecurrenceBasis.DEADLINE)
        RecurrencePreset.YEARLY -> Recurrence(Freq.YEARLY, 1, monthDay = monthDay, basis = RecurrenceBasis.DEADLINE)
        RecurrencePreset.CUSTOM -> (interval as? IntInput.Ok)?.value?.let { n ->
            Recurrence(
                freq = freq,
                interval = n,
                weekdays = if (freq == Freq.WEEKLY && !fromCompletion) weekdays.sorted() else emptyList(),
                monthDay = if (freq == Freq.MONTHLY || freq == Freq.YEARLY) monthDay else null,
                basis = if (fromCompletion) RecurrenceBasis.COMPLETION else RecurrenceBasis.DEADLINE,
            )
        }
    }

    val words = recurrenceWords()
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.field_recurrence)) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState())) {
                val labels = mapOf(
                    RecurrencePreset.NONE to stringResource(R.string.rec_none),
                    RecurrencePreset.DAILY to words.daily,
                    RecurrencePreset.WEEKDAYS to words.weekdays,
                    RecurrencePreset.WEEKLY to words.weekly,
                    RecurrencePreset.BIWEEKLY to words.everyNWeeks.format(2),
                    RecurrencePreset.MONTHLY to words.monthly,
                    RecurrencePreset.YEARLY to words.yearly,
                    RecurrencePreset.CUSTOM to stringResource(R.string.rec_custom),
                )
                labels.forEach { (value, label) ->
                    RadioRow(label, selected = preset == value) { preset = value }
                }
                if (preset == RecurrencePreset.CUSTOM) {
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf(
                            Freq.DAILY to R.string.rec_unit_days,
                            Freq.WEEKLY to R.string.rec_unit_weeks,
                            Freq.MONTHLY to R.string.rec_unit_months,
                            Freq.YEARLY to R.string.rec_unit_years,
                        ).forEach { (f, label) ->
                            FilterChip(selected = freq == f, onClick = { freq = f }, label = { Text(stringResource(label)) })
                        }
                    }
                    OutlinedTextField(
                        value = intervalText,
                        onValueChange = { v -> intervalText = v.filter { it.isDigit() }.take(3) },
                        label = { Text(stringResource(R.string.rec_interval)) },
                        singleLine = true,
                        isError = interval is IntInput.Error,
                        supportingText = (interval as? IntInput.Error)?.let { { Text(fieldErrorText(it.error, range = Limits.INTERVAL)) } },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    if (freq == Freq.WEEKLY && !fromCompletion) {
                        Text(stringResource(R.string.rec_weekdays_label), style = MaterialTheme.typography.labelLarge)
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            (1..7).forEach { day ->
                                // Mo … So / Mon … Sun in the UI language (AP31).
                                val name = de.todoplaner.app.ui.format.weekdayShortName(day, words.locale)
                                FilterChip(
                                    selected = day in weekdays,
                                    onClick = { weekdays = if (day in weekdays) weekdays - day else weekdays + day },
                                    label = { Text(name) },
                                )
                            }
                        }
                        Text(stringResource(R.string.rec_weekdays_hint), style = MaterialTheme.typography.bodySmall)
                    }
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .heightIn(min = 48.dp)
                            .toggleable(value = fromCompletion, role = Role.Switch) { fromCompletion = it },
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(stringResource(R.string.rec_from_completion_label), modifier = Modifier.weight(1f))
                        Switch(checked = fromCompletion, onCheckedChange = null)
                    }
                    result()?.let { Text(describeRecurrence(it, words), style = MaterialTheme.typography.bodyMedium) }
                }
                if (preset != RecurrencePreset.NONE && deadline == null) {
                    Text(stringResource(R.string.rec_sets_deadline_today), style = MaterialTheme.typography.bodySmall)
                }
            }
        },
        confirmButton = {
            val valid = preset != RecurrencePreset.CUSTOM || interval is IntInput.Ok
            TextButton(onClick = { onConfirm(result()) }, enabled = valid) { Text(stringResource(R.string.action_ok)) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.action_cancel)) } },
    )
}

@Composable
private fun RadioRow(label: String, selected: Boolean, onClick: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .selectable(selected = selected, role = Role.RadioButton, onClick = onClick),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        RadioButton(selected = selected, onClick = null, colors = FieldColors.radio())
        Text(label)
    }
}

/**
 * Erinnerung hinzufügen: fester Zeitpunkt oder x min vor Deadline bzw. Zeitblock.
 * [onlyAbsolute]: nur der feste Zeitpunkt (Schnelleingabe ohne Datum, AP26).
 */
@Composable
fun ReminderDialog(
    today: LocalDate,
    deadline: LocalDate?,
    onConfirm: (ReminderKind, Instant?, Int?) -> Unit,
    onDismiss: () -> Unit,
    onlyAbsolute: Boolean = false,
) {
    val zone = LocalAppZone.current
    var kind by rememberSaveable { mutableStateOf(if (deadline != null && !onlyAbsolute) ReminderKind.BEFORE_DEADLINE else ReminderKind.ABSOLUTE) }
    var date by rememberSaveable { mutableStateOf((deadline ?: today).toString()) }
    var time by rememberSaveable { mutableStateOf(LocalTime.of(9, 0).toString()) }
    var offsetText by rememberSaveable { mutableStateOf("30") }
    var pickDate by remember { mutableStateOf(false) }
    var pickTime by remember { mutableStateOf(false) }
    val offset = parseIntInput(offsetText, Limits.REMINDER_OFFSET, optional = false)
    val words = dateWords()

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.reminder_add)) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                if (!onlyAbsolute) {
                    RadioRow(stringResource(R.string.reminder_kind_absolute), kind == ReminderKind.ABSOLUTE) { kind = ReminderKind.ABSOLUTE }
                    RadioRow(stringResource(R.string.reminder_kind_deadline), kind == ReminderKind.BEFORE_DEADLINE) { kind = ReminderKind.BEFORE_DEADLINE }
                    RadioRow(stringResource(R.string.reminder_kind_block), kind == ReminderKind.BEFORE_BLOCK) { kind = ReminderKind.BEFORE_BLOCK }
                } else {
                    Text(stringResource(R.string.reminder_kind_absolute))
                }
                if (kind == ReminderKind.ABSOLUTE) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        TextButton(onClick = { pickDate = true }) {
                            Text(formatDeadline(LocalDate.parse(date), null, today, words))
                        }
                        TextButton(onClick = { pickTime = true }) {
                            Text(de.todoplaner.app.ui.format.formatTime(LocalTime.parse(time)))
                        }
                    }
                } else {
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf(0, 10, 30, 60, 120, 1440).forEach { minutes ->
                            FilterChip(
                                selected = offsetText == minutes.toString(),
                                onClick = { offsetText = minutes.toString() },
                                label = { Text(if (minutes == 0) stringResource(R.string.reminder_at_time) else formatDuration(minutes)) },
                            )
                        }
                    }
                    OutlinedTextField(
                        value = offsetText,
                        onValueChange = { v -> offsetText = v.filter { it.isDigit() }.take(5) },
                        label = { Text(stringResource(R.string.reminder_offset_minutes)) },
                        singleLine = true,
                        isError = offset is IntInput.Error,
                        supportingText = (offset as? IntInput.Error)?.let { { Text(fieldErrorText(it.error, range = Limits.REMINDER_OFFSET)) } },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    if (kind == ReminderKind.BEFORE_DEADLINE && deadline == null) {
                        Text(stringResource(R.string.reminder_needs_deadline), style = MaterialTheme.typography.bodySmall)
                    }
                    if (kind == ReminderKind.BEFORE_BLOCK) {
                        Text(stringResource(R.string.reminder_block_hint), style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
        },
        confirmButton = {
            val valid = kind == ReminderKind.ABSOLUTE || offset is IntInput.Ok
            TextButton(
                enabled = valid,
                onClick = {
                    if (kind == ReminderKind.ABSOLUTE) {
                        val at = LocalDate.parse(date).atTime(LocalTime.parse(time)).atZone(zone).toInstant()
                        onConfirm(kind, at, null)
                    } else {
                        onConfirm(kind, null, (offset as IntInput.Ok).value)
                    }
                },
            ) { Text(stringResource(R.string.action_add)) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.action_cancel)) } },
    )

    if (pickDate) {
        DateOnlyPickerDialog(LocalDate.parse(date), onConfirm = { date = it.toString(); pickDate = false }, onDismiss = { pickDate = false })
    }
    if (pickTime) {
        TimePickerDialog(LocalTime.parse(time), onConfirm = { time = it.toString(); pickTime = false }, onDismiss = { pickTime = false })
    }
}

@Composable
fun describeReminder(reminder: ReminderDraft, today: LocalDate): String {
    val zone = LocalAppZone.current
    val words = dateWords()
    return when (reminder.kind) {
        ReminderKind.ABSOLUTE -> reminder.at?.atZone(zone)?.let { local ->
            formatDeadline(local.toLocalDate(), local.toLocalTime(), today, words)
        } ?: stringResource(R.string.reminder_kind_absolute)
        // AP30: Wortlaut wie auf der Website („2 Tage vorher (Deadline)“).
        ReminderKind.BEFORE_DEADLINE -> stringResource(R.string.reminder_offset_deadline, formatOffset(reminder.offsetMin ?: 0, offsetWords()))
        ReminderKind.BEFORE_BLOCK -> stringResource(R.string.reminder_offset_block, formatOffset(reminder.offsetMin ?: 0, offsetWords()))
    }
}

@Composable
fun offsetWords(): OffsetWords = OffsetWords(
    atTime = stringResource(R.string.reminder_offset_at_time),
    oneDay = stringResource(R.string.reminder_offset_one_day),
    days = stringResource(R.string.reminder_offset_days),
    before = stringResource(R.string.reminder_offset_before),
    oneWeek = stringResource(R.string.reminder_offset_one_week),
    weeks = stringResource(R.string.reminder_offset_weeks),
)

package de.todoplaner.app.ui.common

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.AssistChip
import androidx.compose.material3.DatePicker
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SelectableDates
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TimePicker
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import de.todoplaner.app.R
import de.todoplaner.app.ui.format.formatTime
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneOffset
import java.time.temporal.TemporalAdjusters

/** „Nächste Woche“ = erster Tag der nächsten Woche (Wochenbeginn aus den Einstellungen). */
fun nextWeekStart(today: LocalDate, weekStart: Int): LocalDate {
    val first = if (weekStart == 7) DayOfWeek.SUNDAY else DayOfWeek.MONDAY
    return today.with(TemporalAdjusters.next(first))
}

private fun LocalDate.toPickerMillis(): Long = atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli()

private fun Long.toPickerDate(): LocalDate = Instant.ofEpochMilli(this).atZone(ZoneOffset.UTC).toLocalDate()

/**
 * Deadline wählen: Schnellwahl Heute / Morgen / Nächste Woche / Keine, darunter Kalender und
 * optional Uhrzeit (UI-LEITFADEN „Deadline-Auswahl“).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DeadlinePickerDialog(
    initialDate: LocalDate?,
    initialTime: LocalTime?,
    today: LocalDate,
    weekStart: Int,
    onConfirm: (LocalDate?, LocalTime?) -> Unit,
    onDismiss: () -> Unit,
) {
    val dateState = rememberDatePickerState(
        initialSelectedDateMillis = (initialDate ?: today).toPickerMillis(),
        initialDisplayedMonthMillis = (initialDate ?: today).withDayOfMonth(1).toPickerMillis(),
        selectableDates = object : SelectableDates {
            override fun isSelectableYear(year: Int): Boolean = year in 1971..2999
        },
    )
    var time by rememberSaveable { mutableStateOf(initialTime?.toString()) }
    var showTime by remember { mutableStateOf(false) }

    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Surface(
            shape = MaterialTheme.shapes.extraLarge,
            color = MaterialTheme.colorScheme.surfaceContainerHigh,
            modifier = Modifier.padding(16.dp).widthIn(max = 420.dp),
        ) {
            Column(Modifier.verticalScroll(rememberScrollState()).padding(vertical = 16.dp)) {
                Text(
                    stringResource(R.string.deadline_choose),
                    style = MaterialTheme.typography.titleLarge,
                    modifier = Modifier.padding(horizontal = 24.dp),
                )
                FlowRow(
                    Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    val currentTime = time?.let(LocalTime::parse)
                    AssistChip(onClick = { onConfirm(today, currentTime) }, label = { Text(stringResource(R.string.date_today)) })
                    AssistChip(onClick = { onConfirm(today.plusDays(1), currentTime) }, label = { Text(stringResource(R.string.date_tomorrow)) })
                    AssistChip(onClick = { onConfirm(nextWeekStart(today, weekStart), currentTime) }, label = { Text(stringResource(R.string.date_next_week)) })
                    AssistChip(onClick = { onConfirm(null, null) }, label = { Text(stringResource(R.string.deadline_none)) })
                }
                DatePicker(
                    state = dateState,
                    title = null,
                    headline = null,
                    showModeToggle = false,
                )
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(Icons.Outlined.Schedule, contentDescription = null)
                    Spacer(Modifier.padding(4.dp))
                    val current = time
                    Text(
                        if (current == null) stringResource(R.string.time_none) else formatTime(LocalTime.parse(current)),
                        modifier = Modifier.weight(1f),
                    )
                    TextButton(onClick = { showTime = true }) {
                        Text(stringResource(if (current == null) R.string.time_add else R.string.time_change))
                    }
                    if (current != null) {
                        TextButton(onClick = { time = null }) { Text(stringResource(R.string.time_remove)) }
                    }
                }
                Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp), horizontalArrangement = Arrangement.End) {
                    TextButton(onClick = onDismiss) { Text(stringResource(R.string.action_cancel)) }
                    TextButton(
                        onClick = {
                            val millis = dateState.selectedDateMillis
                            onConfirm(millis?.toPickerDate(), if (millis == null) null else time?.let(LocalTime::parse))
                        },
                    ) { Text(stringResource(R.string.action_ok)) }
                }
            }
        }
    }

    if (showTime) {
        TimePickerDialog(
            initial = time?.let(LocalTime::parse) ?: LocalTime.of(9, 0),
            onConfirm = { time = it.toString(); showTime = false },
            onDismiss = { showTime = false },
        )
    }
}

/**
 * „Sichtbar ab“ wählen (W5, UI-LEITFADEN „Vorgaben für AP25“): Kurzwahl Heute / Morgen / Nächste
 * Woche / Entfernen, darunter Kalender. [onConfirm] mit `null` entfernt den Start.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun VisibleFromPickerDialog(
    initialDate: LocalDate?,
    today: LocalDate,
    weekStart: Int,
    onConfirm: (LocalDate?) -> Unit,
    onDismiss: () -> Unit,
) {
    val dateState = rememberDatePickerState(
        initialSelectedDateMillis = (initialDate ?: today).toPickerMillis(),
        initialDisplayedMonthMillis = (initialDate ?: today).withDayOfMonth(1).toPickerMillis(),
        selectableDates = object : SelectableDates {
            override fun isSelectableYear(year: Int): Boolean = year in 1971..2999
        },
    )
    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Surface(
            shape = MaterialTheme.shapes.extraLarge,
            color = MaterialTheme.colorScheme.surfaceContainerHigh,
            modifier = Modifier.padding(16.dp).widthIn(max = 420.dp),
        ) {
            Column(Modifier.verticalScroll(rememberScrollState()).padding(vertical = 16.dp)) {
                Text(
                    stringResource(R.string.field_visible_from),
                    style = MaterialTheme.typography.titleLarge,
                    modifier = Modifier.padding(horizontal = 24.dp),
                )
                FlowRow(
                    Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    AssistChip(onClick = { onConfirm(today) }, label = { Text(stringResource(R.string.date_today)) })
                    AssistChip(onClick = { onConfirm(today.plusDays(1)) }, label = { Text(stringResource(R.string.date_tomorrow)) })
                    AssistChip(onClick = { onConfirm(nextWeekStart(today, weekStart)) }, label = { Text(stringResource(R.string.date_next_week)) })
                    if (initialDate != null) {
                        AssistChip(onClick = { onConfirm(null) }, label = { Text(stringResource(R.string.visible_from_remove)) })
                    }
                }
                DatePicker(
                    state = dateState,
                    title = null,
                    headline = null,
                    showModeToggle = false,
                )
                Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp), horizontalArrangement = Arrangement.End) {
                    TextButton(onClick = onDismiss) { Text(stringResource(R.string.action_cancel)) }
                    TextButton(onClick = { onConfirm(dateState.selectedDateMillis?.toPickerDate()) }) {
                        Text(stringResource(R.string.action_ok))
                    }
                }
            }
        }
    }
}

/** Uhrzeit wählen (24 h). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TimePickerDialog(initial: LocalTime, onConfirm: (LocalTime) -> Unit, onDismiss: () -> Unit) {
    val state = rememberTimePickerState(initialHour = initial.hour, initialMinute = initial.minute, is24Hour = true)
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.time_choose)) },
        text = { TimePicker(state = state) },
        confirmButton = {
            TextButton(onClick = { onConfirm(LocalTime.of(state.hour, state.minute)) }) { Text(stringResource(R.string.action_ok)) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.action_cancel)) } },
    )
}

/** Datum allein wählen (z. B. für eine Erinnerung zu einem festen Zeitpunkt). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DateOnlyPickerDialog(initial: LocalDate, onConfirm: (LocalDate) -> Unit, onDismiss: () -> Unit) {
    val state = rememberDatePickerState(initialSelectedDateMillis = initial.toPickerMillis())
    androidx.compose.material3.DatePickerDialog(
        onDismissRequest = onDismiss,
        confirmButton = {
            TextButton(onClick = { state.selectedDateMillis?.let { onConfirm(it.toPickerDate()) } }) {
                Text(stringResource(R.string.action_ok))
            }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.action_cancel)) } },
    ) {
        DatePicker(state = state, showModeToggle = false)
    }
}

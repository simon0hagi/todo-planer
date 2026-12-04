package de.todoplaner.app.ui.planner

import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Event
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.compose.ui.unit.dp
import de.todoplaner.app.R
import de.todoplaner.app.domain.IntInput
import de.todoplaner.app.domain.planner.MAX_BLOCK_MIN
import de.todoplaner.app.domain.planner.minuteOfDay
import de.todoplaner.app.domain.planner.newBlockMinutes
import de.todoplaner.app.domain.planner.resolveLocal
import de.todoplaner.app.domain.planner.suggestedStartMinute
import de.todoplaner.app.domain.parseIntInput
import de.todoplaner.app.ui.common.DateOnlyPickerDialog
import de.todoplaner.app.ui.common.LocalAppContainer
import de.todoplaner.app.ui.common.TimePickerDialog
import de.todoplaner.app.ui.common.dateWords
import de.todoplaner.app.ui.common.fieldErrorText
import de.todoplaner.core.logic.formatDuration
import de.todoplaner.app.ui.format.formatRelativeDate
import de.todoplaner.app.ui.format.formatTime
import de.todoplaner.app.ui.theme.AppTheme
import de.todoplaner.core.logic.resolveSettings
import kotlinx.coroutines.launch
import java.time.Duration
import java.time.LocalDate
import java.time.LocalTime

/** Erlaubte Dauer eines Blocks im Dialog (Minuten), wie `durationMin` einer Aufgabe. */
val BLOCK_DURATION_RANGE = 5..MAX_BLOCK_MIN

private val QUICK_DURATIONS = listOf(15, 30, 45, 60, 90, 120)

/** Vorbelegung des Dialogs. */
private data class ScheduleInitial(val taskTitle: String, val date: LocalDate, val time: LocalTime, val durationMin: Int)

/**
 * „Einplanen …“ ([blockId] `null`: neuer Block für [taskId]) bzw. „Verschieben …“ (bestehender
 * Block) – die Alternative zum Ziehen. Liest die Vorbelegung selbst aus dem Datenbestand und
 * schreibt über `TaskActions` (mit Rückgängig), damit Listen und Planer denselben Dialog nutzen.
 *
 * Datum und Uhrzeit sind lokal; die Dauer zählt in echten Minuten ab dem Beginn.
 */
@Composable
fun ScheduleBlockDialog(taskId: String?, blockId: String?, defaultDate: LocalDate?, onDismiss: () -> Unit) {
    val container = LocalAppContainer.current
    val initial = remember(taskId, blockId) {
        val data = container.repository.snapshot.value
        val zone = container.clock.zone()
        val today = container.clock.today.value
        val settings = resolveSettings(data.settings)
        val block = blockId?.let { id -> data.timeBlocks.firstOrNull { it.id == id && !it.deleted } }
        val task = data.tasks.firstOrNull { it.id == (block?.taskId ?: taskId) && !it.deleted }
        when {
            task == null || (blockId != null && block == null) -> null
            block != null -> {
                val start = block.startAt.atZone(zone)
                ScheduleInitial(
                    task.title,
                    start.toLocalDate(),
                    start.toLocalTime().withSecond(0).withNano(0),
                    Duration.between(block.startAt, block.endAt).toMinutes().toInt().coerceIn(1, MAX_BLOCK_MIN),
                )
            }
            else -> {
                val date = defaultDate ?: today
                val minute = suggestedStartMinute(date, today, minuteOfDay(container.clock.now(), zone), settings.plannerStartHour)
                ScheduleInitial(task.title, date, LocalTime.of(minute / 60, minute % 60), newBlockMinutes(data, task.id, settings.defaultBlockMin, container.clock.now()))
            }
        }
    }
    if (initial == null) {
        // Aufgabe oder Block gibt es nicht mehr (z. B. auf einem anderen Gerät gelöscht).
        LaunchedEffect(Unit) { onDismiss() }
        return
    }

    val today by container.clock.today.collectAsStateWithLifecycle()
    ScheduleDialog(
        title = stringResource(if (blockId == null) R.string.planner_schedule_title else R.string.planner_move_title),
        taskTitle = initial.taskTitle,
        initialDate = initial.date,
        initialTime = initial.time,
        initialDurationMin = initial.durationMin,
        today = today,
        confirmLabel = stringResource(if (blockId == null) R.string.planner_schedule_confirm else R.string.action_save),
        onConfirm = { date, time, durationMin ->
            val start = resolveLocal(date, time.hour * 60 + time.minute, container.clock.zone())
            val end = start.plus(Duration.ofMinutes(durationMin.toLong()))
            // appScope: Das Schreiben soll das Schließen des Dialogs überdauern.
            container.appScope.launch {
                if (blockId == null) {
                    if (taskId != null) container.taskActions.scheduleBlock(taskId, start, end)
                } else {
                    container.taskActions.moveBlock(blockId, start, end)
                }
            }
            onDismiss()
        },
        onDismiss = onDismiss,
    )
}

/** Datum, Startzeit und Dauer wählen. Reine Eingabe; was damit geschieht, bestimmt [onConfirm]. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ScheduleDialog(
    title: String,
    taskTitle: String,
    initialDate: LocalDate,
    initialTime: LocalTime,
    initialDurationMin: Int,
    today: LocalDate,
    confirmLabel: String,
    onConfirm: (LocalDate, LocalTime, Int) -> Unit,
    onDismiss: () -> Unit,
) {
    var dateText by rememberSaveable { mutableStateOf(initialDate.toString()) }
    var timeText by rememberSaveable { mutableStateOf(initialTime.toString()) }
    var durationText by rememberSaveable { mutableStateOf(initialDurationMin.toString()) }
    var pickDate by rememberSaveable { mutableStateOf(false) }
    var pickTime by rememberSaveable { mutableStateOf(false) }

    val date = LocalDate.parse(dateText)
    val time = LocalTime.parse(timeText)
    val duration = parseIntInput(durationText, BLOCK_DURATION_RANGE, optional = false)
    val words = dateWords()

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(title) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState())) {
                Text(
                    taskTitle,
                    style = MaterialTheme.typography.bodyMedium,
                    color = AppTheme.colors.muted,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                Spacer(Modifier.padding(4.dp))
                PickerRow(
                    icon = Icons.Outlined.Event,
                    label = stringResource(R.string.planner_field_date),
                    value = formatRelativeDate(date, today, words),
                    onClick = { pickDate = true },
                )
                PickerRow(
                    icon = Icons.Outlined.Schedule,
                    label = stringResource(R.string.planner_field_start),
                    value = formatTime(time),
                    onClick = { pickTime = true },
                )
                Spacer(Modifier.padding(4.dp))
                OutlinedTextField(
                    value = durationText,
                    onValueChange = { text -> durationText = text.filter(Char::isDigit).take(4) },
                    label = { Text(stringResource(R.string.planner_field_duration)) },
                    singleLine = true,
                    isError = duration is IntInput.Error,
                    supportingText = (duration as? IntInput.Error)?.let { { Text(fieldErrorText(it.error, range = BLOCK_DURATION_RANGE)) } },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    modifier = Modifier.fillMaxWidth(),
                )
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    QUICK_DURATIONS.forEach { minutes ->
                        AssistChip(onClick = { durationText = minutes.toString() }, label = { Text(formatDuration(minutes)) })
                    }
                }
            }
        },
        confirmButton = {
            TextButton(
                enabled = duration is IntInput.Ok,
                onClick = { (duration as? IntInput.Ok)?.value?.let { onConfirm(date, time, it) } },
            ) { Text(confirmLabel) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.action_cancel)) } },
    )

    if (pickDate) {
        DateOnlyPickerDialog(
            initial = date,
            onConfirm = { dateText = it.toString(); pickDate = false },
            onDismiss = { pickDate = false },
        )
    }
    if (pickTime) {
        TimePickerDialog(
            initial = time,
            onConfirm = { timeText = it.toString(); pickTime = false },
            onDismiss = { pickTime = false },
        )
    }
}

@Composable
private fun PickerRow(icon: ImageVector, label: String, value: String, onClick: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 56.dp)
            .clickable(role = Role.Button, onClickLabel = stringResource(R.string.time_change), onClick = onClick),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon, contentDescription = null, tint = AppTheme.colors.muted)
        Spacer(Modifier.width(16.dp))
        Column {
            Text(label, style = MaterialTheme.typography.bodyMedium, color = AppTheme.colors.muted)
            Text(value, style = MaterialTheme.typography.bodyLarge)
        }
    }
}

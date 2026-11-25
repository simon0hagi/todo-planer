package de.todoplaner.app.ui.planner

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Remove
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.FilledTonalIconButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import de.todoplaner.app.R
import de.todoplaner.app.domain.planner.blockMinutes
import de.todoplaner.app.domain.planner.defaultSplitMinutes
import de.todoplaner.app.domain.planner.splitOptions
import de.todoplaner.app.ui.common.LocalAppContainer
import de.todoplaner.app.ui.format.formatDuration
import de.todoplaner.app.ui.theme.AppTheme

private data class SplitInitial(val taskTitle: String, val blockMin: Int, val options: List<Int>, val first: Int)

/**
 * „Aufteilen …“ am Zeitblock (AP27, W10; wie SplitDialog.tsx): Länge des ersten Teils in
 * 15-min-Schritten mit „Kürzer“/„Länger“ wählen; der Block wird gekürzt, der Rest steht als
 * Restzeit wieder in der Ablage. [onConfirm] schreibt (mit Rückgängig).
 */
@Composable
fun SplitBlockDialog(blockId: String, onConfirm: (Int) -> Unit, onDismiss: () -> Unit) {
    val container = LocalAppContainer.current
    val initial = remember(blockId) {
        val data = container.repository.snapshot.value
        val block = data.timeBlocks.firstOrNull { it.id == blockId && !it.deleted }
        val task = block?.let { b -> data.tasks.firstOrNull { it.id == b.taskId && !it.deleted } }
        val length = block?.let(::blockMinutes)
        val first = length?.let(::defaultSplitMinutes)
        if (task == null || length == null || first == null) null else SplitInitial(task.title, length, splitOptions(length), first)
    }
    if (initial == null) {
        LaunchedEffect(Unit) { onDismiss() }
        return
    }

    var first by rememberSaveable(blockId) { mutableIntStateOf(initial.first) }
    val index = initial.options.indexOf(first).coerceAtLeast(0)
    val hint = stringResource(R.string.planner_split_hint, formatDuration(first), formatDuration(initial.blockMin - first))

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.planner_split_title)) },
        text = {
            Column {
                Text(
                    "${initial.taskTitle} · ${formatDuration(initial.blockMin)}",
                    style = MaterialTheme.typography.bodyMedium,
                    color = AppTheme.colors.muted,
                    maxLines = 2,
                )
                Spacer(Modifier.height(16.dp))
                Text(stringResource(R.string.planner_split_first), style = MaterialTheme.typography.labelLarge)
                Spacer(Modifier.height(8.dp))
                Row(
                    Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    FilledTonalIconButton(onClick = { first = initial.options[index - 1] }, enabled = index > 0) {
                        Icon(Icons.Outlined.Remove, contentDescription = stringResource(R.string.planner_split_shorter))
                    }
                    Text(
                        formatDuration(first),
                        style = MaterialTheme.typography.titleLarge,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.widthIn(min = 96.dp).semantics { liveRegion = LiveRegionMode.Polite },
                    )
                    FilledTonalIconButton(onClick = { first = initial.options[index + 1] }, enabled = index < initial.options.lastIndex) {
                        Icon(Icons.Outlined.Add, contentDescription = stringResource(R.string.planner_split_longer))
                    }
                }
                Spacer(Modifier.height(12.dp))
                Text(hint, style = MaterialTheme.typography.bodyMedium, color = AppTheme.colors.muted)
            }
        },
        confirmButton = { TextButton(onClick = { onConfirm(first) }) { Text(stringResource(R.string.planner_split_confirm)) } },
        dismissButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.action_cancel)) } },
    )
}

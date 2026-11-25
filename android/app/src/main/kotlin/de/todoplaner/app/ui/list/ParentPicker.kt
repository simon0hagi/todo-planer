package de.todoplaner.app.ui.list

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import de.todoplaner.app.R
import de.todoplaner.app.ui.theme.AppTheme
import de.todoplaner.core.model.Task

/** „Unteraufgabe von …“ (AP27, W14): Hauptaufgaben desselben Ordners zur Auswahl, ohne Ziehen. */
@Composable
fun ParentPickerDialog(candidates: List<Task>, onPick: (String) -> Unit, onDismiss: () -> Unit) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.pick_parent_title)) },
        text = {
            if (candidates.isEmpty()) {
                Text(stringResource(R.string.pick_parent_empty), color = AppTheme.colors.muted)
            } else {
                Column(Modifier.verticalScroll(rememberScrollState())) {
                    candidates.forEach { task ->
                        Text(
                            task.title,
                            style = MaterialTheme.typography.bodyLarge,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 48.dp)
                                .clickable { onPick(task.id) }
                                .padding(vertical = 12.dp),
                        )
                    }
                }
            }
        },
        confirmButton = {},
        dismissButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.action_cancel)) } },
    )
}

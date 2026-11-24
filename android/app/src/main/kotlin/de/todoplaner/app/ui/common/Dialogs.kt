package de.todoplaner.app.ui.common

import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.AlertDialog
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import de.todoplaner.app.R
import de.todoplaner.app.domain.validateName
import de.todoplaner.app.ui.theme.AppTheme
import de.todoplaner.core.model.COLOR_KEYS

/** Farbe wählen: Kreise mit Namen für Screenreader, je 48 dp. */
@Composable
fun ColorChooser(selected: String, onSelect: (String) -> Unit, modifier: Modifier = Modifier) {
    FlowRow(modifier, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        COLOR_KEYS.forEach { key ->
            val name = colorName(key)
            val isSelected = key == selected
            Box(
                Modifier
                    .size(48.dp)
                    .clip(CircleShape)
                    .selectable(selected = isSelected, role = Role.RadioButton, onClick = { onSelect(key) })
                    .semantics { contentDescription = name },
                contentAlignment = Alignment.Center,
            ) {
                Box(
                    Modifier
                        .size(32.dp)
                        .clip(CircleShape)
                        .border(
                            width = if (isSelected) 3.dp else 0.dp,
                            color = if (isSelected) MaterialTheme.colorScheme.onSurface else AppTheme.colors.key(key),
                            shape = CircleShape,
                        ),
                    contentAlignment = Alignment.Center,
                ) {
                    ColorDot(key, size = if (isSelected) 24.dp else 32.dp)
                    if (isSelected) {
                        Icon(Icons.Filled.Check, contentDescription = null, tint = MaterialTheme.colorScheme.surface, modifier = Modifier.size(16.dp))
                    }
                }
            }
        }
    }
}

/**
 * Name (und optional Farbe) eingeben – für Projekte, Abschnitte und Labels.
 * [initialColor] `null` = keine Farbwahl.
 */
@Composable
fun NameColorDialog(
    title: String,
    initialName: String,
    initialColor: String?,
    maxLength: Int,
    confirmLabel: String,
    onConfirm: (name: String, color: String) -> Unit,
    onDismiss: () -> Unit,
    /** Zusätzliche Schaltfläche unter den Feldern (z. B. „Aus Vorlage …“); schließt den Dialog nicht selbst. */
    extraActionLabel: String? = null,
    onExtraAction: () -> Unit = {},
) {
    var name by rememberSaveable { mutableStateOf(initialName) }
    var color by rememberSaveable { mutableStateOf(initialColor ?: "gray") }
    var showError by remember { mutableStateOf(false) }
    val error = validateName(name, maxLength)
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { focus.requestFocus() }

    fun submit() {
        if (error == null) onConfirm(name.trim(), color) else showError = true
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(title) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it; showError = false },
                    label = { Text(stringResource(R.string.field_name)) },
                    singleLine = true,
                    isError = showError && error != null,
                    supportingText = if (showError && error != null) {
                        { Text(fieldErrorText(error, max = maxLength)) }
                    } else null,
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Done),
                    keyboardActions = androidx.compose.foundation.text.KeyboardActions(onDone = { submit() }),
                    modifier = Modifier.fillMaxWidth().focusRequester(focus),
                )
                if (initialColor != null) {
                    Text(stringResource(R.string.field_color), style = MaterialTheme.typography.labelLarge)
                    ColorChooser(selected = color, onSelect = { color = it })
                }
                if (extraActionLabel != null) {
                    TextButton(onClick = onExtraAction) { Text(extraActionLabel) }
                }
            }
        },
        confirmButton = { TextButton(onClick = ::submit) { Text(confirmLabel) } },
        dismissButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.action_cancel)) } },
    )
}

@Composable
fun ConfirmDialog(
    title: String,
    text: String,
    confirmLabel: String,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
    /** „Abbrechen“ bekommt beim Öffnen den Fokus (Vorgabe-Fokus bei Unumkehrbarem, AP20). */
    focusCancel: Boolean = false,
) {
    val cancelFocus = remember { FocusRequester() }
    if (focusCancel) LaunchedEffect(Unit) { runCatching { cancelFocus.requestFocus() } }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(title) },
        text = { Text(text) },
        confirmButton = {
            TextButton(onClick = onConfirm) { Text(confirmLabel, color = MaterialTheme.colorScheme.error) }
        },
        dismissButton = {
            TextButton(onClick = onDismiss, modifier = Modifier.focusRequester(cancelFocus)) {
                Text(stringResource(R.string.action_cancel))
            }
        },
    )
}

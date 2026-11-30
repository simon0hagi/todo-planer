package de.todoplaner.app.ui.settings

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.outlined.ChevronRight
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.QrCodeScanner
import androidx.compose.material.icons.outlined.TaskAlt
import androidx.compose.material.icons.outlined.Visibility
import androidx.compose.material.icons.outlined.VisibilityOff
import androidx.compose.material3.Button
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import de.todoplaner.app.AppActivity
import de.todoplaner.app.AppVersion
import de.todoplaner.app.R
import de.todoplaner.app.data.ThemeMode
import de.todoplaner.app.i18n.LanguageChoice
import de.todoplaner.app.domain.Limits
import de.todoplaner.app.notify.NotificationSettingsSection
import de.todoplaner.app.ui.LocalAppZone
import de.todoplaner.app.ui.LocalSnackbarHost
import de.todoplaner.app.ui.common.TimePickerDialog
import de.todoplaner.app.ui.common.appViewModel
import de.todoplaner.app.ui.common.dateWords
import de.todoplaner.app.ui.common.fieldErrorText
import de.todoplaner.app.ui.common.rememberTextInput
import de.todoplaner.app.ui.format.formatAbsoluteDate
import de.todoplaner.app.ui.format.formatDeadline
import de.todoplaner.core.logic.REMINDER_OFF
import de.todoplaner.core.logic.formatDuration
import de.todoplaner.app.ui.format.formatTime
import de.todoplaner.app.ui.syncErrorText
import de.todoplaner.app.ui.theme.AppTheme
import de.todoplaner.core.model.SettingsValues
import de.todoplaner.core.repo.SyncState
import java.time.LocalDate
import de.todoplaner.app.ui.theme.FieldColors

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsScreen(onBack: () -> Unit, onCompleted: () -> Unit, onTrash: () -> Unit) {
    val vm = appViewModel { SettingsViewModel(it) }
    val state by vm.state.collectAsStateWithLifecycle()

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(stringResource(R.string.nav_settings)) },
                navigationIcon = {
                    if (de.todoplaner.app.ui.showsBackArrow()) IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = stringResource(R.string.action_back))
                    }
                },
            )
        },
        snackbarHost = { SnackbarHost(LocalSnackbarHost.current) },
    ) { padding ->
        Column(
            Modifier
                .padding(padding)
                .fillMaxSize()
                .imePadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 8.dp)
                .widthIn(max = 640.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            ArchiveSection(onCompleted = onCompleted, onTrash = onTrash)
            HorizontalDivider(color = AppTheme.colors.divider)
            PlanningSection(state, vm)
            HorizontalDivider(color = AppTheme.colors.divider)
            PurgeSection(state.purge, vm::setPurgeMonths)
            HorizontalDivider(color = AppTheme.colors.divider)
            NotificationSettingsSection()
            HorizontalDivider(color = AppTheme.colors.divider)
            AppearanceSection(state.themeMode, vm::setThemeMode)
            HorizontalDivider(color = AppTheme.colors.divider)
            PairingSection(state, vm)
            if (state.dataIsVolatile) {
                HorizontalDivider(color = AppTheme.colors.divider)
                DemoSection(state, vm)
            }
            HorizontalDivider(color = AppTheme.colors.divider)
            VersionSection(AppVersion.current)
        }
    }
}

/** Ganz unten, nicht synchronisiert (UI-LEITFADEN, Vorgaben für AP22). */
@Composable
private fun VersionSection(version: AppVersion) {
    Column(Modifier.padding(vertical = 8.dp).semantics(mergeDescendants = true) {}) {
        Text(stringResource(R.string.settings_version, version.name), style = MaterialTheme.typography.bodyMedium)
        Text(
            stringResource(R.string.settings_build, version.code),
            style = MaterialTheme.typography.bodySmall,
            color = AppTheme.colors.muted,
        )
    }
}

/** Erledigt und Papierkorb (W8, AP27): stehen nicht mehr in der Seitenleiste, sondern hier oben. */
@Composable
private fun ArchiveSection(onCompleted: () -> Unit, onTrash: () -> Unit) {
    Column {
        SectionTitle(stringResource(R.string.settings_archive_title))
        ArchiveRow(Icons.Outlined.TaskAlt, stringResource(R.string.nav_completed), stringResource(R.string.settings_completed_hint), onCompleted)
        ArchiveRow(Icons.Outlined.Delete, stringResource(R.string.nav_trash), stringResource(R.string.settings_trash_hint), onTrash)
    }
}

@Composable
private fun ArchiveRow(icon: androidx.compose.ui.graphics.vector.ImageVector, title: String, hint: String, onClick: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 56.dp)
            .clickable(role = Role.Button, onClick = onClick)
            .semantics(mergeDescendants = true) {},
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon, contentDescription = null, tint = AppTheme.colors.muted)
        Column(Modifier.weight(1f).padding(horizontal = 16.dp, vertical = 8.dp)) {
            Text(title, style = MaterialTheme.typography.bodyLarge)
            Text(hint, style = MaterialTheme.typography.bodyMedium, color = AppTheme.colors.muted)
        }
        Icon(Icons.Outlined.ChevronRight, contentDescription = null, tint = AppTheme.colors.muted)
    }
}

@Composable
private fun SectionTitle(text: String) {
    Text(text, style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(top = 8.dp).semantics { heading() })
}

@Composable
private fun PlanningSection(state: SettingsUiState, vm: SettingsViewModel) {
    var pickTime by remember { mutableStateOf(false) }
    SectionTitle(stringResource(R.string.settings_planning))
    Text(stringResource(R.string.settings_planning_hint), style = MaterialTheme.typography.bodySmall, color = AppTheme.colors.muted)
    val capacityInput = rememberTextInput(state.form.capacityText)
    OutlinedTextField(
        value = capacityInput.text,
        onValueChange = { vm.setCapacity(capacityInput.input(it, SettingsViewModel::cleanMinutes)) },
        label = { Text(stringResource(R.string.settings_capacity)) },
        suffix = { Text("min") },
        singleLine = true,
        isError = state.capacityError != null,
        supportingText = {
            val error = state.capacityError
            if (error != null) Text(fieldErrorText(error, range = Limits.DAILY_CAPACITY))
            else state.form.capacityText.toIntOrNull()?.let { Text(formatDuration(it)) }
        },
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
        modifier = Modifier.fillMaxWidth(),
    )
    val blockInput = rememberTextInput(state.form.blockText)
    OutlinedTextField(
        value = blockInput.text,
        onValueChange = { vm.setBlock(blockInput.input(it, SettingsViewModel::cleanMinutes)) },
        label = { Text(stringResource(R.string.settings_block)) },
        suffix = { Text("min") },
        singleLine = true,
        isError = state.blockError != null,
        supportingText = {
            val error = state.blockError
            if (error != null) Text(fieldErrorText(error, range = Limits.DEFAULT_BLOCK))
            else state.form.blockText.toIntOrNull()?.let { Text(formatDuration(it)) }
        },
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
        modifier = Modifier.fillMaxWidth(),
    )
    val startHourInput = rememberTextInput(state.form.startHourText)
    OutlinedTextField(
        value = startHourInput.text,
        onValueChange = { vm.setStartHour(startHourInput.input(it, SettingsViewModel::cleanHour)) },
        label = { Text(stringResource(R.string.settings_planner_start)) },
        suffix = { Text(stringResource(R.string.settings_planner_start_suffix)) },
        singleLine = true,
        isError = state.startHourError != null,
        supportingText = {
            val error = state.startHourError
            if (error != null) Text(fieldErrorText(error, range = Limits.PLANNER_START_HOUR))
            else Text(stringResource(R.string.settings_planner_start_hint))
        },
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
        modifier = Modifier.fillMaxWidth(),
    )
    Text(stringResource(R.string.settings_week_start), style = MaterialTheme.typography.labelLarge)
    Column(Modifier.selectableGroup()) {
        RadioRow(stringResource(R.string.weekday_monday), state.form.weekStart == 1) { vm.setWeekStart(1) }
        RadioRow(stringResource(R.string.weekday_sunday), state.form.weekStart == 7) { vm.setWeekStart(7) }
    }
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.weight(1f)) {
            Text(stringResource(R.string.settings_reminder_time), style = MaterialTheme.typography.bodyLarge)
            Text(stringResource(R.string.settings_reminder_time_hint), style = MaterialTheme.typography.bodySmall, color = AppTheme.colors.muted)
        }
        TextButton(onClick = { pickTime = true }) { Text(formatTime(state.form.reminderTime)) }
    }
    DefaultReminderRow(
        label = stringResource(R.string.settings_default_reminder_all_day),
        hint = stringResource(R.string.settings_default_reminder_hint),
        value = state.form.reminderAllDayMin,
        options = SettingsViewModel.reminderOptions(SettingsViewModel.ALL_DAY_REMINDER_CHOICES, state.form.reminderAllDayMin),
        allDay = true,
        onSelect = vm::setDefaultReminderAllDay,
    )
    DefaultReminderRow(
        label = stringResource(R.string.settings_default_reminder_timed),
        hint = null,
        value = state.form.reminderTimedMin,
        options = SettingsViewModel.reminderOptions(SettingsViewModel.TIMED_REMINDER_CHOICES, state.form.reminderTimedMin),
        allDay = false,
        onSelect = vm::setDefaultReminderTimed,
    )
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Button(
            onClick = vm::saveSettings,
            enabled = state.formDirty && state.capacityError == null && state.blockError == null && state.startHourError == null,
        ) { Text(stringResource(R.string.action_save)) }
        if (state.saved && !state.formDirty) {
            Text(stringResource(R.string.settings_saved), style = MaterialTheme.typography.bodyMedium, color = AppTheme.colors.muted)
        }
    }
    if (pickTime) {
        TimePickerDialog(state.form.reminderTime, onConfirm = { vm.setReminderTime(it); pickTime = false }, onDismiss = { pickTime = false })
    }
}

/** Text eines Werts der Standard-Erinnerung (W17); die Vorgabe ist gekennzeichnet. */
@Composable
private fun defaultReminderLabel(minutes: Int, allDay: Boolean): String {
    val base = when {
        minutes == REMINDER_OFF -> stringResource(R.string.reminder_setting_off)
        minutes == 0 -> stringResource(if (allDay) R.string.reminder_setting_day_of else R.string.reminder_setting_at_deadline)
        minutes == 1440 -> stringResource(R.string.reminder_setting_one_day)
        minutes == 2880 -> stringResource(R.string.reminder_setting_two_days)
        minutes == 10080 -> stringResource(R.string.reminder_setting_one_week)
        else -> stringResource(R.string.reminder_setting_before, formatDuration(minutes))
    }
    val defaults = SettingsValues()
    val isDefault = minutes == if (allDay) defaults.defaultReminderAllDayMin else defaults.defaultReminderTimedMin
    return if (isDefault) stringResource(R.string.reminder_setting_default, base) else base
}

/** Auswahlfeld „Standard-Erinnerung …“: Bezeichnung links, Wert als Schaltfläche mit Menü. */
@Composable
private fun DefaultReminderRow(label: String, hint: String?, value: Int, options: List<Int>, allDay: Boolean, onSelect: (Int) -> Unit) {
    var open by remember { mutableStateOf(false) }
    val current = defaultReminderLabel(value, allDay)
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.weight(1f)) {
            Text(label, style = MaterialTheme.typography.bodyLarge)
            if (hint != null) Text(hint, style = MaterialTheme.typography.bodySmall, color = AppTheme.colors.muted)
        }
        Box {
            TextButton(onClick = { open = true }, modifier = Modifier.semantics { contentDescription = "$label: $current" }) { Text(current) }
            DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
                options.forEach { minutes ->
                    DropdownMenuItem(
                        text = { Text(defaultReminderLabel(minutes, allDay)) },
                        onClick = { onSelect(minutes); open = false },
                        leadingIcon = { RadioButton(selected = minutes == value, onClick = null) },
                    )
                }
            }
        }
    }
}

/** Karte „Aufräumen“ (UI-LEITFADEN „Vorgaben für AP21“). */
@Composable
private fun PurgeSection(purge: PurgeUi, onSelect: (Int) -> Unit) {
    SectionTitle(stringResource(R.string.settings_purge))
    Text(stringResource(R.string.settings_planning_hint), style = MaterialTheme.typography.bodySmall, color = AppTheme.colors.muted)
    val groupLabel = stringResource(R.string.settings_purge_after)
    Text(groupLabel, style = MaterialTheme.typography.labelLarge)
    Column(Modifier.selectableGroup().semantics { contentDescription = groupLabel }) {
        purge.options.forEach { months ->
            val label = pluralStringResource(R.plurals.settings_purge_months, months, months)
            RadioRow(
                if (months == SettingsValues().purgeMonths) stringResource(R.string.settings_purge_default, label) else label,
                purge.months == months,
            ) { onSelect(months) }
        }
    }
    if (purge.saved) {
        Text(
            stringResource(R.string.settings_saved),
            style = MaterialTheme.typography.bodyMedium,
            color = AppTheme.colors.muted,
            modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
        )
    }
    Text(stringResource(R.string.settings_purge_hint), style = MaterialTheme.typography.bodySmall, color = AppTheme.colors.muted)
}

@Composable
private fun AppearanceSection(mode: ThemeMode, onSelect: (ThemeMode) -> Unit) {
    SectionTitle(stringResource(R.string.settings_appearance))
    Column(Modifier.selectableGroup()) {
        RadioRow(stringResource(R.string.theme_system), mode == ThemeMode.SYSTEM) { onSelect(ThemeMode.SYSTEM) }
        RadioRow(stringResource(R.string.theme_light), mode == ThemeMode.LIGHT) { onSelect(ThemeMode.LIGHT) }
        RadioRow(stringResource(R.string.theme_dark), mode == ThemeMode.DARK) { onSelect(ThemeMode.DARK) }
    }
    LanguageRow()
    Text(stringResource(R.string.settings_device_only), style = MaterialTheme.typography.bodySmall, color = AppTheme.colors.muted)
}

/**
 * „Sprache“ / "Language" (AP31, W26): System, Deutsch, English; per device, applies at once (the
 * activity is recreated, open input survives in the saved state).
 */
@Composable
private fun LanguageRow() {
    val container = de.todoplaner.app.ui.common.LocalAppContainer.current
    val choice by container.devicePrefs.language.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val groupLabel = stringResource(R.string.settings_language)
    Text(groupLabel, style = MaterialTheme.typography.labelLarge, modifier = Modifier.padding(top = 8.dp))
    Column(Modifier.selectableGroup().semantics { contentDescription = groupLabel }) {
        listOf(
            LanguageChoice.SYSTEM to stringResource(R.string.language_system),
            LanguageChoice.GERMAN to stringResource(R.string.language_german),
            LanguageChoice.ENGLISH to stringResource(R.string.language_english),
        ).forEach { (value, label) ->
            RadioRow(label, choice == value) {
                val activity = context.findAppActivity()
                if (activity != null) activity.changeLanguage(value) else container.devicePrefs.setLanguage(value)
            }
        }
    }
}

private tailrec fun android.content.Context.findAppActivity(): AppActivity? = when (this) {
    is AppActivity -> this
    is android.content.ContextWrapper -> baseContext.findAppActivity()
    else -> null
}

@Composable
private fun PairingSection(state: SettingsUiState, vm: SettingsViewModel) {
    val context = LocalContext.current
    var showKey by remember { mutableStateOf(false) }
    val focusManager = LocalFocusManager.current
    SectionTitle(stringResource(R.string.pair_title))
    SyncStatusText(state)
    // Ergebnis der Kopplung direkt unter dem Status: dort bleibt es über der Tastatur sichtbar.
    state.pair.message?.let { message ->
        val text = when (message) {
            PairMessage.Paired -> stringResource(R.string.pair_success)
            PairMessage.Unpaired -> stringResource(R.string.pair_unpaired)
            PairMessage.InvalidQr -> stringResource(R.string.pair_invalid_qr)
            PairMessage.ScanUnavailable -> stringResource(R.string.pair_scan_unavailable)
            is PairMessage.Failed -> syncErrorText(message.error)
        }
        val isError = message !is PairMessage.Paired && message !is PairMessage.Unpaired
        Text(
            text,
            color = if (isError) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onBackground,
            modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
        )
        if (message is PairMessage.Failed && !state.syncAvailable) {
            Text(stringResource(R.string.pair_not_implemented), style = MaterialTheme.typography.bodyMedium, color = AppTheme.colors.muted)
        }
    }

    val host = state.pairedHost
    if (host != null) {
        Text(stringResource(R.string.pair_paired_with, host), style = MaterialTheme.typography.bodyLarge)
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Button(onClick = vm::syncNow) { Text(stringResource(R.string.sync_now)) }
            OutlinedButton(onClick = vm::unpair) { Text(stringResource(R.string.pair_unpair)) }
        }
    } else {
        Text(stringResource(R.string.pair_intro), style = MaterialTheme.typography.bodyMedium)
        OutlinedButton(
            onClick = { QrScanner.scan(context, onResult = vm::onQrScanned, onUnavailable = vm::onScanUnavailable) },
            enabled = !state.pair.busy,
            modifier = Modifier.heightIn(min = 48.dp),
        ) {
            Icon(Icons.Outlined.QrCodeScanner, contentDescription = null)
            Text(stringResource(R.string.pair_scan), modifier = Modifier.padding(start = 8.dp))
        }
        val urlInput = rememberTextInput(state.pair.url)
        val keyInput = rememberTextInput(state.pair.key)
        OutlinedTextField(
            value = urlInput.text,
            onValueChange = { vm.setUrl(urlInput.input(it, SettingsViewModel::cleanUrl)) },
            label = { Text(stringResource(R.string.pair_url)) },
            placeholder = { Text("https://script.google.com/…") },
            singleLine = true,
            isError = state.urlError != null,
            supportingText = state.urlError?.let { { Text(fieldErrorText(it)) } },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri, autoCorrectEnabled = false),
            modifier = Modifier.fillMaxWidth(),
        )
        OutlinedTextField(
            value = keyInput.text,
            onValueChange = { vm.setKey(keyInput.input(it, SettingsViewModel::cleanKey)) },
            label = { Text(stringResource(R.string.pair_key)) },
            singleLine = true,
            isError = state.keyError != null,
            supportingText = state.keyError?.let { { Text(fieldErrorText(it, max = Limits.SYNC_KEY)) } },
            visualTransformation = if (showKey) VisualTransformation.None else PasswordVisualTransformation(),
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, autoCorrectEnabled = false),
            trailingIcon = {
                IconButton(onClick = { showKey = !showKey }) {
                    Icon(
                        if (showKey) Icons.Outlined.VisibilityOff else Icons.Outlined.Visibility,
                        contentDescription = stringResource(if (showKey) R.string.pair_hide_key else R.string.pair_show_key),
                    )
                }
            },
            modifier = Modifier.fillMaxWidth(),
        )
        Button(
            onClick = {
                // Tastatur schließen, damit Fehler an den Feldern und das Ergebnis zu sehen sind.
                focusManager.clearFocus()
                vm.pair()
            },
            enabled = !state.pair.busy,
        ) { Text(stringResource(R.string.pair_action)) }
    }
}

@Composable
private fun SyncStatusText(state: SettingsUiState) {
    val sync = state.sync
    val words = dateWords()
    val zone = LocalAppZone.current
    val stateText = when (sync.state) {
        SyncState.UNPAIRED -> stringResource(R.string.sync_state_unpaired)
        SyncState.IDLE -> stringResource(R.string.sync_state_idle)
        SyncState.SYNCING -> stringResource(R.string.sync_state_syncing)
        SyncState.ERROR -> stringResource(R.string.sync_state_error)
    }
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(stringResource(R.string.sync_status_line, stateText), style = MaterialTheme.typography.bodyMedium)
        val last = sync.lastSyncAt?.atZone(zone)
        Text(
            if (last == null) stringResource(R.string.sync_last_never)
            else stringResource(R.string.sync_last, formatDeadline(last.toLocalDate(), last.toLocalTime(), LocalDate.now(zone), words)),
            style = MaterialTheme.typography.bodyMedium,
            color = AppTheme.colors.muted,
        )
        Text(stringResource(R.string.sync_pending, sync.pendingCount), style = MaterialTheme.typography.bodyMedium, color = AppTheme.colors.muted)
        sync.purgedBefore?.let {
            Text(
                stringResource(R.string.sync_purged_before, formatAbsoluteDate(it.atZone(zone).toLocalDate(), words.locale)),
                style = MaterialTheme.typography.bodyMedium,
                color = AppTheme.colors.muted,
            )
        }
        sync.lastError?.let {
            Text(syncErrorText(it), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.error)
        }
    }
}

@Composable
private fun DemoSection(state: SettingsUiState, vm: SettingsViewModel) {
    SectionTitle(stringResource(R.string.demo_title))
    Text(stringResource(R.string.demo_hint), style = MaterialTheme.typography.bodySmall, color = AppTheme.colors.muted)
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .toggleable(value = state.demoOnStart, role = Role.Switch, onValueChange = vm::setDemoOnStart),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(stringResource(R.string.demo_on_start), modifier = Modifier.weight(1f))
        Switch(checked = state.demoOnStart, onCheckedChange = null)
    }
    OutlinedButton(onClick = vm::insertDemoData) { Text(stringResource(R.string.demo_insert_now)) }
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

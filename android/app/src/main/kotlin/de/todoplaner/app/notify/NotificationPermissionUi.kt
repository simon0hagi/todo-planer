package de.todoplaner.app.notify

import android.Manifest
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.ContextWrapper
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LifecycleResumeEffect
import de.todoplaner.app.R
import de.todoplaner.app.ui.theme.AppTheme

/*
 * Berechtigungen und Hinweise für Benachrichtigungen (Einstellungen, Editor). Die Erlaubnis zum
 * Anzeigen (POST_NOTIFICATIONS, ab Android 13) wird beim ersten Anlegen einer Erinnerung erfragt,
 * nicht beim App-Start; danach nur noch über die Hinweise.
 */

/** Zustand, wie ihn die Hinweise brauchen; wird bei jedem Fortsetzen der Seite neu gelesen. */
data class NotificationAccess(val notificationsEnabled: Boolean, val exactAlarmsAllowed: Boolean)

private fun readAccess(context: Context): NotificationAccess {
    val coordinator = ReminderCoordinator.of(context)
    return NotificationAccess(
        notificationsEnabled = coordinator?.notifier?.canPost() ?: true,
        exactAlarmsAllowed = coordinator?.canScheduleExact() ?: true,
    )
}

private fun needsRuntimePermission(context: Context): Boolean =
    Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
        ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED

private tailrec fun Context.findActivity(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivity()
    else -> null
}

private fun Context.startSafely(intent: Intent) {
    try {
        startActivity(intent)
    } catch (e: ActivityNotFoundException) {
        // Gerät ohne diese Systemseite: dann die App-Infos.
        try {
            startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
        } catch (ignored: ActivityNotFoundException) {
        }
    }
}

private fun openNotificationSettings(context: Context) = context.startSafely(
    Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName),
)

private fun openExactAlarmSettings(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
    context.startSafely(Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:${context.packageName}")))
}

/** Liest [NotificationAccess] und aktualisiert ihn bei jedem ON_RESUME (Rückkehr aus den Systemeinstellungen). */
@Composable
fun rememberNotificationAccess(): NotificationAccess {
    val context = LocalContext.current
    var access by remember { mutableStateOf(readAccess(context)) }
    LifecycleResumeEffect(context) {
        access = readAccess(context)
        // Geänderte Erlaubnis für exakte Alarme: Alarme mit der neuen Art setzen.
        ReminderCoordinator.of(context)?.requestReschedule()
        onPauseOrDispose { }
    }
    return access
}

/**
 * Liefert eine Aktion „Benachrichtigungen erlauben“: fragt per Systemdialog, solange Android das
 * zulässt, sonst öffnet sie die Benachrichtigungs-Einstellungen der App. [onResult] erhält danach,
 * ob Benachrichtigungen jetzt möglich sind (beim Sprung in die Einstellungen erst beim Fortsetzen).
 */
@Composable
fun rememberNotificationPermissionRequest(onResult: () -> Unit = {}): NotificationPermissionRequest {
    val context = LocalContext.current
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { onResult() }
    return remember(context, launcher) {
        NotificationPermissionRequest(
            askOnce = {
                val store = ReminderCoordinator.of(context)?.store
                if (needsRuntimePermission(context) && store != null && !store.permissionAsked()) {
                    store.setPermissionAsked()
                    launcher.launch(Manifest.permission.POST_NOTIFICATIONS)
                }
            },
            allow = {
                val store = ReminderCoordinator.of(context)?.store
                val activity = context.findActivity()
                val systemWillAsk = needsRuntimePermission(context) && (
                    store?.permissionAsked() == false ||
                        activity?.shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS) == true
                    )
                if (systemWillAsk) {
                    store?.setPermissionAsked()
                    launcher.launch(Manifest.permission.POST_NOTIFICATIONS)
                } else {
                    openNotificationSettings(context)
                }
            },
        )
    }
}

class NotificationPermissionRequest(
    /** Beim ersten Anlegen einer Erinnerung: höchstens einmal je Installation selbst nachfragen. */
    val askOnce: () -> Unit,
    /** Ausdrücklich erlauben (Hinweis-Schaltfläche). */
    val allow: () -> Unit,
)

/** Abschnitt „Benachrichtigungen“ in den Einstellungen: Zustand und Sprung in die Systemeinstellungen. */
@Composable
fun NotificationSettingsSection() {
    val context = LocalContext.current
    if (ReminderCoordinator.of(context) == null) return
    val access = rememberNotificationAccess()
    val request = rememberNotificationPermissionRequest()

    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(
            stringResource(R.string.settings_notifications),
            style = MaterialTheme.typography.titleMedium,
            modifier = Modifier.semantics { heading() },
        )
        if (access.notificationsEnabled) {
            Text(stringResource(R.string.settings_notify_ok), style = MaterialTheme.typography.bodyMedium)
        } else {
            Text(stringResource(R.string.settings_notify_off), style = MaterialTheme.typography.bodyMedium, color = AppTheme.colors.overdue)
            OutlinedButton(onClick = request.allow, modifier = Modifier.heightIn(min = 48.dp)) {
                Text(stringResource(R.string.settings_notify_allow))
            }
        }
        if (!access.exactAlarmsAllowed) {
            Text(stringResource(R.string.settings_exact_off), style = MaterialTheme.typography.bodyMedium, color = AppTheme.colors.overdue)
            OutlinedButton(onClick = { openExactAlarmSettings(context) }, modifier = Modifier.heightIn(min = 48.dp)) {
                Text(stringResource(R.string.settings_exact_allow))
            }
        }
        Text(stringResource(R.string.settings_battery_hint), style = MaterialTheme.typography.bodySmall, color = AppTheme.colors.muted)
    }
}

/** Hinweis im Editor unter den Erinnerungen, wenn Benachrichtigungen aus sind. */
@Composable
fun ReminderPermissionHint(request: NotificationPermissionRequest) {
    val access = rememberNotificationAccess()
    if (access.notificationsEnabled) return
    Column {
        Text(stringResource(R.string.reminder_notifications_off), style = MaterialTheme.typography.bodySmall, color = AppTheme.colors.muted)
        TextButton(onClick = request.allow, modifier = Modifier.heightIn(min = 48.dp)) {
            Text(stringResource(R.string.reminder_notifications_allow))
        }
    }
}

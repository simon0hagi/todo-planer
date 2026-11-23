package de.todoplaner.app

import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import de.todoplaner.app.data.ThemeMode
import de.todoplaner.app.notify.ReminderNotifier
import de.todoplaner.app.ui.AppRoot
import de.todoplaner.app.ui.StartScreen
import de.todoplaner.app.ui.theme.TodoTheme
import kotlinx.coroutines.flow.MutableStateFlow
import java.util.Locale

class MainActivity : ComponentActivity() {
    private val container: AppContainer get() = (application as TodoApp).container

    /** Aufgabe, die aus einer Benachrichtigung geöffnet werden soll; die Oberfläche leert es danach. */
    private val openTaskRequest = MutableStateFlow<String?>(null)

    /**
     * Die App ist durchgehend deutsch (strings.xml). Damit auch die Bausteine von Material 3
     * (Kalender, Uhrzeit: Monatsnamen, Ansagen, Woche ab Montag) dazu passen, läuft die
     * Oberfläche unabhängig von der Gerätesprache mit deutscher Sprachregion.
     */
    override fun attachBaseContext(newBase: Context) {
        val config = Configuration(newBase.resources.configuration)
        config.setLocale(Locale.GERMANY)
        super.attachBaseContext(newBase.createConfigurationContext(config))
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Nach dem Wiederherstellen (Drehen) nicht erneut öffnen.
        if (savedInstanceState == null) handleOpenTask(intent)
        enableEdgeToEdge()
        setContent {
            val mode by container.devicePrefs.themeMode.collectAsStateWithLifecycle()
            val dark = when (mode) {
                ThemeMode.SYSTEM -> isSystemInDarkTheme()
                ThemeMode.LIGHT -> false
                ThemeMode.DARK -> true
            }
            DisposableEffect(dark) {
                enableEdgeToEdge(
                    statusBarStyle = SystemBarStyle.auto(Color.TRANSPARENT, Color.TRANSPARENT) { dark },
                    navigationBarStyle = SystemBarStyle.auto(LIGHT_SCRIM, DARK_SCRIM) { dark },
                )
                onDispose { }
            }
            TodoTheme(darkTheme = dark) {
                val load by container.loadState.collectAsStateWithLifecycle()
                when (load) {
                    LoadState.READY -> AppRoot(container, openTaskRequest)
                    LoadState.LOADING -> StartScreen(failed = false)
                    LoadState.FAILED -> StartScreen(failed = true)
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleOpenTask(intent)
    }

    override fun onResume() {
        super.onResume()
        // „Heute“ nach Mitternacht oder Zeitzonenwechsel sofort richtig zeigen.
        container.clock.refresh()
        // Alarme prüfen (z. B. nach „Beenden erzwingen“ oder geänderter Erlaubnis).
        (application as TodoApp).reminders.requestReschedule()
    }

    /** Antippen einer Benachrichtigung: Aufgabe im Editor öffnen (die Oberfläche prüft, ob es sie gibt). */
    private fun handleOpenTask(intent: Intent?) {
        if (intent?.action != ReminderNotifier.ACTION_OPEN_TASK) return
        val taskId = intent.getStringExtra(ReminderNotifier.EXTRA_TASK_ID)
            ?.takeIf { it.isNotEmpty() && it.length <= MAX_TASK_ID_LENGTH } ?: return
        openTaskRequest.value = taskId
    }

    private companion object {
        const val MAX_TASK_ID_LENGTH = 200
        val LIGHT_SCRIM = Color.argb(0xe6, 0xFF, 0xFF, 0xFF)
        val DARK_SCRIM = Color.argb(0x80, 0x1b, 0x1b, 0x1b)
    }
}

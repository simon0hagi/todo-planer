package de.todoplaner.app

import android.content.Context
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
import de.todoplaner.app.ui.AppRoot
import de.todoplaner.app.ui.StartScreen
import de.todoplaner.app.ui.theme.TodoTheme
import java.util.Locale

class MainActivity : ComponentActivity() {
    private val container: AppContainer get() = (application as TodoApp).container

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
                    LoadState.READY -> AppRoot(container)
                    LoadState.LOADING -> StartScreen(failed = false)
                    LoadState.FAILED -> StartScreen(failed = true)
                }
            }
        }
    }

    override fun onResume() {
        super.onResume()
        // „Heute“ nach Mitternacht oder Zeitzonenwechsel sofort richtig zeigen.
        container.clock.refresh()
    }

    private companion object {
        val LIGHT_SCRIM = Color.argb(0xe6, 0xFF, 0xFF, 0xFF)
        val DARK_SCRIM = Color.argb(0x80, 0x1b, 0x1b, 0x1b)
    }
}

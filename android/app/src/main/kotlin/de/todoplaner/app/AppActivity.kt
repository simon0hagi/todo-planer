package de.todoplaner.app

import android.content.Context
import android.content.res.Configuration
import android.graphics.Color
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import de.todoplaner.app.data.ThemeMode
import de.todoplaner.app.ui.StartScreen
import de.todoplaner.app.ui.theme.TodoTheme
import java.util.Locale

/**
 * Gemeinsame Grundlage der Activities ([MainActivity], [ShareActivity]): deutsche Sprachregion,
 * Farbschema aus den Einstellungen, Ränder bis zum Bildschirmrand und ein ruhiger Startzustand,
 * bis die lokale Datenbank gelesen ist.
 */
abstract class AppActivity : ComponentActivity() {
    protected val container: AppContainer get() = (application as TodoApp).container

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

    /** [content] erscheint erst, wenn der Bestand geladen ist. */
    protected fun setAppContent(content: @Composable () -> Unit) {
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
                // Abdunklung hinter Dialogen nach dem App-Design, nicht nur nach dem System (AP22b).
                theme.applyStyle(dialogDimStyle(dark), true)
                onDispose { }
            }
            TodoTheme(darkTheme = dark) {
                val load by container.loadState.collectAsStateWithLifecycle()
                when (load) {
                    LoadState.READY -> content()
                    LoadState.LOADING -> StartScreen(failed = false)
                    LoadState.FAILED -> StartScreen(failed = true)
                }
            }
        }
    }

    companion object {
        /** Theme-Überlagerung mit der Abdunklung hinter Dialogen (hell 40 %, dunkel 60 %). */
        fun dialogDimStyle(dark: Boolean): Int =
            if (dark) R.style.ThemeOverlay_TodoPlaner_DimDark else R.style.ThemeOverlay_TodoPlaner_DimLight

        // Hintergrund aus der Farbtabelle (#FAFAF9 / #161615), leicht durchscheinend.
        private val LIGHT_SCRIM = Color.argb(0xe6, 0xFA, 0xFA, 0xF9)
        private val DARK_SCRIM = Color.argb(0x80, 0x16, 0x16, 0x15)
    }
}

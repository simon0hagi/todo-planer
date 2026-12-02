package de.todoplaner.app

import android.content.Context
import android.graphics.Color
import android.os.Bundle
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
import de.todoplaner.app.i18n.AppLocales
import de.todoplaner.app.i18n.LanguageChoice
import de.todoplaner.app.ui.StartScreen
import de.todoplaner.app.ui.theme.TodoTheme

/**
 * Gemeinsame Grundlage der Activities ([MainActivity], [ShareActivity]): UI language (AP31),
 * Farbschema aus den Einstellungen, Ränder bis zum Bildschirmrand und ein ruhiger Startzustand,
 * bis die lokale Datenbank gelesen ist.
 */
abstract class AppActivity : ComponentActivity() {
    /** Open for tests, which host screens in an activity with an in-memory container. */
    protected open val container: AppContainer get() = (application as TodoApp).container

    /**
     * UI language (AP31, W26): German or English as chosen in the settings or by the system. The
     * configuration locale is `de-DE` or `en-GB`, so resources, formats and the Material 3
     * components (calendar, time picker, announcements, week from Monday) all match.
     */
    override fun attachBaseContext(newBase: Context) {
        super.attachBaseContext(AppLocales.wrap(newBase))
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Android 13+: a language picked on the system's app language page shows in the settings row.
        AppLocales.mirrorSystemChoice(this, container.devicePrefs)
    }

    /** Applies a new language choice at once; open editors keep their input (saved state). */
    fun changeLanguage(choice: LanguageChoice) {
        if (choice == container.devicePrefs.language.value && choice == AppLocales.choice(this)) return
        val recreateHere = AppLocales.apply(this, container.devicePrefs, choice)
        (application as? TodoApp)?.onLanguageChanged()
        if (recreateHere) recreate()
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

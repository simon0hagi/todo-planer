package de.todoplaner.app.data

import android.content.Context
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

enum class ThemeMode { SYSTEM, LIGHT, DARK }

/** Einstellungen, die nur für dieses Gerät gelten (nicht synchronisiert). */
interface DevicePrefs {
    val themeMode: StateFlow<ThemeMode>
    fun setThemeMode(mode: ThemeMode)

    /** Beispieldaten beim Start anlegen (nur solange die Daten im Arbeitsspeicher liegen). */
    val demoOnStart: StateFlow<Boolean>
    fun setDemoOnStart(enabled: Boolean)
}

/** Ablage in SharedPreferences. Enthält bewusst weder Server-Adresse noch Schlüssel. */
class SharedPrefsDevicePrefs(context: Context) : DevicePrefs {
    private val prefs = context.getSharedPreferences("device_prefs", Context.MODE_PRIVATE)

    private val themeFlow = MutableStateFlow(
        prefs.getString(KEY_THEME, null)?.let { name -> ThemeMode.entries.firstOrNull { it.name == name } }
            ?: ThemeMode.SYSTEM,
    )
    override val themeMode: StateFlow<ThemeMode> = themeFlow.asStateFlow()

    override fun setThemeMode(mode: ThemeMode) {
        prefs.edit().putString(KEY_THEME, mode.name).apply()
        themeFlow.value = mode
    }

    private val demoFlow = MutableStateFlow(prefs.getBoolean(KEY_DEMO, false))
    override val demoOnStart: StateFlow<Boolean> = demoFlow.asStateFlow()

    override fun setDemoOnStart(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_DEMO, enabled).apply()
        demoFlow.value = enabled
    }

    private companion object {
        const val KEY_THEME = "theme_mode"
        const val KEY_DEMO = "demo_on_start"
    }
}

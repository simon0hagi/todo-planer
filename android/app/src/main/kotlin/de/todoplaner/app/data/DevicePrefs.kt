package de.todoplaner.app.data

import android.content.Context
import de.todoplaner.app.domain.planner.TraySort
import de.todoplaner.app.i18n.LanguageChoice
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

    /** Sortierung der Planer-Ablage (AP27, W7), je Gerät gemerkt. */
    val traySort: StateFlow<TraySort>
    fun setTraySort(sort: TraySort)

    /** Zugeklappte Gruppen der Planer-Ablage (AP28, W15): `inbox`, Projekt- bzw. Abschnitts-ids. */
    val trayCollapsed: StateFlow<Set<String>>
    fun setTrayCollapsed(keys: Set<String>)

    /** Liste/Board je Projekt am Handy (W23): Einträge `<projectId>=list|board`, siehe `PhoneViewMode.kt`. */
    val boardViewModePhone: StateFlow<Set<String>>
    fun setBoardViewModePhone(entries: Set<String>)

    /**
     * UI language of this device (AP31, W26), not synced. On Android 13+ the per-app locale of the
     * system is the source and this value mirrors it (see `AppLocales`).
     */
    val language: StateFlow<LanguageChoice>
    fun setLanguage(choice: LanguageChoice)
}

/** Ablage in SharedPreferences. Enthält bewusst weder Server-Adresse noch Schlüssel. */
class SharedPrefsDevicePrefs(context: Context) : DevicePrefs {
    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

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

    private val traySortFlow = MutableStateFlow(
        prefs.getString(KEY_TRAY_SORT, null)?.let { name -> TraySort.entries.firstOrNull { it.name == name } }
            ?: TraySort.DEADLINE,
    )
    override val traySort: StateFlow<TraySort> = traySortFlow.asStateFlow()

    override fun setTraySort(sort: TraySort) {
        prefs.edit().putString(KEY_TRAY_SORT, sort.name).apply()
        traySortFlow.value = sort
    }

    // getStringSet liefert eine Menge, die nicht verändert werden darf: deshalb kopieren.
    private val trayCollapsedFlow = MutableStateFlow(prefs.getStringSet(KEY_TRAY_COLLAPSED, null)?.toSet().orEmpty())
    override val trayCollapsed: StateFlow<Set<String>> = trayCollapsedFlow.asStateFlow()

    override fun setTrayCollapsed(keys: Set<String>) {
        val copy = keys.toSet()
        prefs.edit().putStringSet(KEY_TRAY_COLLAPSED, HashSet(copy)).apply()
        trayCollapsedFlow.value = copy
    }

    private val boardViewModePhoneFlow = MutableStateFlow(prefs.getStringSet(KEY_BOARD_VIEW_MODE_PHONE, null)?.toSet().orEmpty())
    override val boardViewModePhone: StateFlow<Set<String>> = boardViewModePhoneFlow.asStateFlow()

    override fun setBoardViewModePhone(entries: Set<String>) {
        val copy = entries.toSet()
        prefs.edit().putStringSet(KEY_BOARD_VIEW_MODE_PHONE, HashSet(copy)).apply()
        boardViewModePhoneFlow.value = copy
    }

    private val languageFlow = MutableStateFlow(readLanguage(prefs))
    override val language: StateFlow<LanguageChoice> = languageFlow.asStateFlow()

    override fun setLanguage(choice: LanguageChoice) {
        // commit(), not apply(): the activity is recreated right after and reads the value again.
        prefs.edit().putString(KEY_LANGUAGE, choice.name).commit()
        languageFlow.value = choice
    }

    companion object {
        private const val PREFS_NAME = "device_prefs"
        private const val KEY_LANGUAGE = "ui_language"

        private fun readLanguage(prefs: android.content.SharedPreferences): LanguageChoice =
            prefs.getString(KEY_LANGUAGE, null)?.let { name -> LanguageChoice.entries.firstOrNull { it.name == name } }
                ?: LanguageChoice.SYSTEM

        /**
         * Stored language without a container, e.g. in `attachBaseContext` or for notifications
         * from a receiver.
         */
        fun storedLanguage(context: Context): LanguageChoice =
            readLanguage(context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE))

        private const val KEY_BOARD_VIEW_MODE_PHONE = "board_view_mode_phone"
        private const val KEY_THEME = "theme_mode"
        private const val KEY_DEMO = "demo_on_start"
        private const val KEY_TRAY_SORT = "planner_tray_sort"
        private const val KEY_TRAY_COLLAPSED = "planner_tray_collapsed"
    }
}

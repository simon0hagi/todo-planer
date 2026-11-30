package de.todoplaner.app.i18n

import android.app.LocaleManager
import android.content.Context
import android.content.res.Configuration
import android.content.res.Resources
import android.os.Build
import android.os.LocaleList
import de.todoplaner.app.data.DevicePrefs
import de.todoplaner.app.data.SharedPrefsDevicePrefs

/**
 * UI language on Android (AP31, W26), without new dependencies:
 * - Android 13+: the platform [LocaleManager] holds the choice (`android:localeConfig` lists `en`
 *   and `de`), so the in-app row and the system's per-app language page show the same value.
 *   [DevicePrefs] mirrors it.
 * - Below 13: the choice lives in [DevicePrefs]; the activity applies it in `attachBaseContext`
 *   through a configuration context and is recreated after a change.
 *
 * In both cases the configuration locale is set to the resolved language (`de-DE` or `en-GB`), so
 * resources, the formatters and Material components (date and time pickers) agree.
 */
object AppLocales {
    /** Current choice of this device. */
    fun choice(context: Context): LanguageChoice =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            appLocaleTags(context)?.let(::choiceFromLocaleTags) ?: SharedPrefsDevicePrefs.storedLanguage(context)
        } else {
            SharedPrefsDevicePrefs.storedLanguage(context)
        }

    /** Preferred languages of the device, first one first. */
    fun systemTags(context: Context): List<String> {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            try {
                context.getSystemService(LocaleManager::class.java)?.systemLocales?.let { return it.toTags() }
            } catch (e: RuntimeException) {
                // Fall through to the system resources (e.g. no locale service in a test environment).
            }
        }
        return Resources.getSystem().configuration.locales.toTags()
    }

    /** Language the UI shows right now. */
    fun current(context: Context): AppLanguage = resolveLanguage(choice(context), systemTags(context))

    /** [base] with resources and locale of the current UI language. */
    fun wrap(base: Context): Context {
        val config = Configuration(base.resources.configuration)
        config.setLocales(LocaleList(current(base).locale))
        return base.createConfigurationContext(config)
    }

    /**
     * Stores [choice]. Returns `true` if the caller has to recreate the activity itself (below
     * Android 13); on 13+ the system recreates it after [LocaleManager.setApplicationLocales].
     */
    fun apply(context: Context, prefs: DevicePrefs, choice: LanguageChoice): Boolean {
        prefs.setLanguage(choice)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val manager = context.getSystemService(LocaleManager::class.java)
            if (manager != null) {
                val tags = choice.localeTags()
                manager.applicationLocales = if (tags.isEmpty()) LocaleList.getEmptyLocaleList() else LocaleList.forLanguageTags(tags)
                return false
            }
        }
        return true
    }

    /** Android 13+: takes over a choice made on the system's per-app language page. */
    fun mirrorSystemChoice(context: Context, prefs: DevicePrefs) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return
        val fromSystem = appLocaleTags(context)?.let(::choiceFromLocaleTags) ?: return
        if (prefs.language.value != fromSystem) prefs.setLanguage(fromSystem)
    }

    /** Per-app locales of Android 13+; `null` if the service is not available. */
    private fun appLocaleTags(context: Context): List<String>? =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            try {
                context.getSystemService(LocaleManager::class.java)?.applicationLocales?.toTags()
            } catch (e: RuntimeException) {
                null
            }
        } else {
            null
        }

    private fun LocaleList.toTags(): List<String> = (0 until size()).map { get(it).toLanguageTag() }
}

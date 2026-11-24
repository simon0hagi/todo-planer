package de.todoplaner.app

/**
 * Versionsangabe für die Einstellungen. Einzige Quelle ist `defaultConfig` in
 * `android/app/build.gradle.kts` (`versionName`, `versionCode`), hier über BuildConfig.
 */
data class AppVersion(val name: String, val code: Int) {
    companion object {
        val current = AppVersion(BuildConfig.VERSION_NAME, BuildConfig.VERSION_CODE)
    }
}

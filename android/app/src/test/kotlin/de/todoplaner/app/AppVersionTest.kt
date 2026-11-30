package de.todoplaner.app

import android.app.Application
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.io.File

/** Versionsanzeige in den Einstellungen (UI-LEITFADEN, Vorgaben für AP22). */
@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class)
class AppVersionTest {
    /** Unit-Tests laufen im Modulordner `android/app`. */
    private val gradle = File("build.gradle.kts").readText()

    private fun gradleValue(key: String): String =
        Regex("""\b$key\s*=\s*"?([^"\s]+)"?""").find(gradle)?.groupValues?.get(1)
            ?: error("$key fehlt in build.gradle.kts")

    @Test
    fun `version comes from defaultConfig in build gradle`() {
        assertEquals(gradleValue("versionName"), AppVersion.current.name)
        assertEquals(gradleValue("versionCode").toInt(), AppVersion.current.code)
        assertTrue(AppVersion.current.name.matches(Regex("""\d+\.\d+\.\d+""")))
    }

    /** OPERATIONS.md: versionCode = Major × 10000 + Minor × 100 + Patch (1.0.0 → 10000). */
    @Test
    fun `version code follows major minor patch`() {
        val (major, minor, patch) = AppVersion.current.name.split('.').map(String::toInt)
        assertTrue(minor < 100 && patch < 100)
        assertEquals(major * 10000 + minor * 100 + patch, AppVersion.current.code)
    }

    @Test
    fun `settings show version and build`() {
        val context = RuntimeEnvironment.getApplication()
        val version = AppVersion("0.1.0", 1)
        assertEquals("Version 0.1.0", context.getString(R.string.settings_version, version.name))
        assertEquals("Build 1", context.getString(R.string.settings_build, version.code))
        assertEquals(
            "Version ${gradleValue("versionName")}",
            context.getString(R.string.settings_version, AppVersion.current.name),
        )
    }
}

package de.todoplaner.app

import android.app.Application
import android.graphics.drawable.AdaptiveIconDrawable
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.io.File
import kotlin.math.hypot

/** App-Symbol (UI-LEITFADEN, Vorgaben für AP24, W4). Unit-Tests laufen im Ordner `android/app`. */
@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class)
class LauncherIconTest {
    private val res = File("src/main/res")
    private fun text(path: String) = File(res, path).readText()

    @Test
    fun `manifest names icon and round icon`() {
        val manifest = File("src/main/AndroidManifest.xml").readText()
        assertTrue(manifest.contains("""android:icon="@mipmap/ic_launcher""""))
        assertTrue(manifest.contains("""android:roundIcon="@mipmap/ic_launcher_round""""))
        val info = RuntimeEnvironment.getApplication().applicationInfo
        assertEquals(R.mipmap.ic_launcher, info.icon)
    }

    @Test
    fun `adaptive icon with background, foreground and monochrome`() {
        for (name in listOf("ic_launcher", "ic_launcher_round")) {
            val xml = text("mipmap-anydpi/$name.xml")
            assertTrue(xml.contains("<adaptive-icon"))
            assertTrue(xml.contains("""<background android:drawable="@color/launcher_background" />"""))
            assertTrue(xml.contains("""<foreground android:drawable="@drawable/ic_launcher_foreground" />"""))
            assertTrue(xml.contains("""<monochrome android:drawable="@drawable/ic_launcher_foreground" />"""))
        }
        assertTrue(text("values/colors.xml").contains("""<color name="launcher_background">#0F766E</color>"""))
        // Keine PNG-Fassungen (minSdk 26).
        val pngs = res.listFiles().orEmpty().filter { it.name.startsWith("mipmap") }
            .flatMap { it.listFiles().orEmpty().toList() }.filter { it.extension == "png" }
        assertEquals(emptyList<File>(), pngs)
    }

    @Test
    fun `icon loads as adaptive icon with monochrome layer`() {
        val context = RuntimeEnvironment.getApplication()
        for (id in listOf(R.mipmap.ic_launcher, R.mipmap.ic_launcher_round)) {
            val drawable = context.getDrawable(id)
            assertTrue(drawable is AdaptiveIconDrawable)
            drawable as AdaptiveIconDrawable
            assertNotNull(drawable.background)
            assertNotNull(drawable.foreground)
            assertNotNull(drawable.monochrome)
        }
    }

    /** Häkchen weiß, 108 dp, alle Punkte samt halber Strichbreite im Kreis der sicheren Zone (66 dp). */
    @Test
    fun `foreground check mark lies in the safe zone`() {
        val xml = text("drawable/ic_launcher_foreground.xml")
        assertTrue(xml.contains("""android:viewportWidth="108""""))
        assertTrue(xml.contains("""android:viewportHeight="108""""))
        assertTrue(xml.contains("""android:strokeColor="#FFFFFFFF""""))
        val path = Regex("""android:pathData="M([^"]+)"""").find(xml)!!.groupValues[1]
        val stroke = Regex("""android:strokeWidth="([\d.]+)"""").find(xml)!!.groupValues[1].toDouble()
        val parts = path.split('l')
        val (sx, sy) = parts[0].split(',').map(String::toDouble)
        var x = sx
        var y = sy
        val points = mutableListOf(x to y)
        for (step in parts.drop(1)) {
            val (dx, dy) = step.split(',').map(String::toDouble)
            x += dx
            y += dy
            points += x to y
        }
        assertEquals(3, points.size)
        for ((px, py) in points) {
            assertTrue("($px, $py)", hypot(px - 54, py - 54) + stroke / 2 <= 33.0)
        }
    }

    @Test
    fun `notification icon stays`() {
        assertTrue(File(res, "drawable/ic_notification.xml").exists())
    }
}

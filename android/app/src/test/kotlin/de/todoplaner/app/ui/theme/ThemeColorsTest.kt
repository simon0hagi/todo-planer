package de.todoplaner.app.ui.theme

import android.app.Application
import android.view.ContextThemeWrapper
import androidx.compose.material3.ColorScheme
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import de.todoplaner.app.AppActivity
import de.todoplaner.app.R
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.io.File

/**
 * Farbwerte der App gegen die Tabelle „Farben“ in docs/UI-LEITFADEN.md (AP22b): Rollen, nur
 * Tabellenfarben im Material-Farbschema, Abdunklung und nachgerechnete Kontraste (WCAG 2.1).
 */
@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class)
class ThemeColorsTest {
    /** Unit-Tests laufen im Modulordner `android/app`. */
    private val guide = File("../../docs/UI-LEITFADEN.md").readText()

    private data class Pair(val light: Color, val dark: Color)

    private fun hex(s: String) = Color(("FF" + s.removePrefix("#")).toLong(16))

    /** Zeilen `| Name | `#hex` | `#hex` |` aus dem Abschnitt „Farben“. */
    private val table: Map<String, Pair> by lazy {
        val start = guide.indexOf("\n## Farben")
        val end = guide.indexOf("\n## ", start + 1)
        val row = Regex("""^\|\s*(.+?)\s*\|\s*`(#[0-9A-Fa-f]{6})`\s*\|\s*`(#[0-9A-Fa-f]{6})`\s*\|$""")
        guide.substring(start, end).lines().mapNotNull { row.find(it.trim()) }
            .associate { m -> m.groupValues[1] to Pair(hex(m.groupValues[2]), hex(m.groupValues[3])) }
    }

    private fun role(name: String): Pair = table[name] ?: error("Rolle fehlt im Leitfaden: $name")

    private fun check(name: String, light: Color, dark: Color) {
        assertEquals("$name hell", role(name).light, light)
        assertEquals("$name dunkel", role(name).dark, dark)
    }

    @Test
    fun `roles match the table`() {
        check("Akzent", LightScheme.primary, DarkScheme.primary)
        check("Text auf Akzent", LightScheme.onPrimary, DarkScheme.onPrimary)
        check("Akzent", LightScheme.primaryContainer, DarkScheme.primaryContainer)
        check("Text auf Akzent", LightScheme.onPrimaryContainer, DarkScheme.onPrimaryContainer)
        check("Akzent", LightScheme.secondaryContainer, DarkScheme.secondaryContainer)
        check("Text auf Akzent", LightScheme.onSecondaryContainer, DarkScheme.onSecondaryContainer)
        check("Hintergrund", LightScheme.background, DarkScheme.background)
        check("Fläche (Karten, Leisten)", LightScheme.surface, DarkScheme.surface)
        check("Fläche (Karten, Leisten)", LightScheme.surfaceContainer, DarkScheme.surfaceContainer)
        check("Fläche erhöht (Dialoge)", LightScheme.surfaceContainerHigh, DarkScheme.surfaceContainerHigh)
        check("Fläche erhöht (Dialoge)", LightScheme.surfaceVariant, DarkScheme.surfaceVariant)
        check("Trennlinie", LightScheme.outlineVariant, DarkScheme.outlineVariant)
        check("Trennlinie", LightAppColors.divider, DarkAppColors.divider)
        check("Feldrand (Eingabefelder, Auswahl, Kontrollkästchen)", LightScheme.outline, DarkScheme.outline)
        check("Feldrand (Eingabefelder, Auswahl, Kontrollkästchen)", LightAppColors.fieldBorder, DarkAppColors.fieldBorder)
        check("Text", LightScheme.onSurface, DarkScheme.onSurface)
        check("Text", LightScheme.onBackground, DarkScheme.onBackground)
        check("Text gedämpft", LightScheme.onSurfaceVariant, DarkScheme.onSurfaceVariant)
        check("Text gedämpft", LightAppColors.muted, DarkAppColors.muted)
        check("Fehler / überfällig", LightScheme.error, DarkScheme.error)
        check("Fehler / überfällig", LightAppColors.overdue, DarkAppColors.overdue)
        for (p in 1..4) check("$p", LightAppColors.priority(p), DarkAppColors.priority(p))
        for (key in listOf("red", "orange", "yellow", "green", "teal", "blue", "violet", "pink", "gray")) {
            check("`$key`", LightAppColors.key(key), DarkAppColors.key(key))
        }
        assertEquals(LightAppColors.key("gray"), LightAppColors.key("unbekannt"))
    }

    /** Alle Farben des Material-Schemas (Getter `getXxx-…` liefern den gepackten Farbwert). */
    private fun schemeColors(scheme: ColorScheme): Map<String, Color> =
        ColorScheme::class.java.methods
            .filter { it.parameterCount == 0 && it.name.startsWith("get") && it.returnType == Long::class.javaPrimitiveType }
            .associate { it.name.substringBefore('-').removePrefix("get") to Color((it.invoke(scheme) as Long).toULong()) }

    @Test
    fun `material schemes use only table colors`() {
        val allowed = table.values.flatMap { listOf(it.light, it.dark) }.toSet() + Color.Black
        for ((name, scheme) in listOf("hell" to LightScheme, "dunkel" to DarkScheme)) {
            val colors = schemeColors(scheme)
            assertTrue("$name: zu wenige Farben gelesen (${colors.size})", colors.size >= 30)
            val foreign = colors.filterValues { it !in allowed }
            assertTrue("$name: Farben außerhalb der Tabelle: $foreign", foreign.isEmpty())
        }
    }

    @Test
    fun `dialog dim is 40 percent light and 60 percent dark`() {
        assertEquals(0.4f, LightAppColors.scrimAlpha)
        assertEquals(0.6f, DarkAppColors.scrimAlpha)
        assertEquals(Color.Black, LightScheme.scrim)
        assertEquals(Color.Black, DarkScheme.scrim)
        val context = RuntimeEnvironment.getApplication()
        for ((dark, alpha) in listOf(false to 0.4f, true to 0.6f)) {
            val themed = ContextThemeWrapper(context, R.style.Theme_TodoPlaner)
            themed.theme.applyStyle(AppActivity.dialogDimStyle(dark), true)
            val a = themed.obtainStyledAttributes(intArrayOf(android.R.attr.backgroundDimAmount))
            assertEquals("dunkel=$dark", alpha, a.getFloat(0, -1f), 0.001f)
            a.recycle()
        }
    }

    private fun contrast(a: Color, b: Color): Double {
        val (hi, lo) = listOf(a.luminance(), b.luminance()).sortedDescending()
        return (hi + 0.05) / (lo + 0.05)
    }

    @Test
    fun `contrasts meet the guide`() {
        for ((name, scheme, app) in listOf(Triple("hell", LightScheme, LightAppColors), Triple("dunkel", DarkScheme, DarkAppColors))) {
            val surfaces = listOf(scheme.background, scheme.surface, scheme.surfaceContainerHigh)
            for (s in surfaces) {
                assertTrue("$name Feldrand", contrast(scheme.outline, s) >= 3.0)
                assertTrue("$name Text", contrast(scheme.onSurface, s) >= 4.5)
                assertTrue("$name gedämpft", contrast(scheme.onSurfaceVariant, s) >= 4.5)
                assertTrue("$name Fehler", contrast(scheme.error, s) >= 4.5)
            }
            assertTrue("$name Text auf Akzent", contrast(scheme.onPrimary, scheme.primary) >= 4.5)
            for (p in 1..3) assertTrue("$name P$p als Symbol", contrast(app.priority(p), scheme.background) >= 3.0)
        }
    }
}

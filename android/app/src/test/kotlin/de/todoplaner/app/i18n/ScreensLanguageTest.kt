package de.todoplaner.app.i18n

import android.app.Application
import androidx.compose.runtime.Composable
import de.todoplaner.app.TestContainer
import de.todoplaner.app.project
import de.todoplaner.app.section
import de.todoplaner.app.task
import de.todoplaner.app.ui.editor.EditorScreen
import de.todoplaner.app.ui.nav.EditorRoute
import de.todoplaner.app.ui.planner.PlannerScreen
import de.todoplaner.app.ui.settings.SettingsScreen
import de.todoplaner.core.model.Freq
import de.todoplaner.core.model.Recurrence
import de.todoplaner.core.model.RecurrenceBasis
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.android.controller.ActivityController
import org.robolectric.annotation.Config
import java.time.LocalDate

/**
 * Screens rendered in English and German (AP31): navigation with Today, editor, planner with tray
 * and settings; switching the language in the settings changes the visible texts at once.
 * Screens other than the start screen are rendered directly (no navigation clicks).
 */
@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class)
class ScreensLanguageTest {
    private lateinit var container: TestContainer
    private var controller: ActivityController<ScreenTestActivity>? = null
    private val userData = setOf("Write report", "Call the bank", "Work", "Doing")

    @Before
    fun seed() {
        container = TestContainer()
        val today = LocalDate.of(2026, 11, 15)
        runBlocking {
            container.memory.write(
                listOf(
                    project("p1", name = "Work"),
                    section("Doing", "p1"),
                    task("t1", title = "Write report", projectId = "p1", sectionId = "Doing", deadline = today, priority = 1)
                        .copy(durationMin = 90, recurrence = Recurrence(Freq.WEEKLY, 1, weekdays = listOf(1, 3), basis = RecurrenceBasis.DEADLINE)),
                    task("t2", title = "Call the bank"),
                ),
            )
        }
        ScreenTestActivity.nextContainer = container
    }

    @After
    fun tearDown() {
        controller?.pause()?.stop()?.destroy()
        ScreenTestActivity.nextContainer = null
        ScreenTestActivity.nextScreen = null
    }

    private fun start(screen: (@Composable () -> Unit)? = null): ScreenTestActivity {
        ScreenTestActivity.nextScreen = screen
        val c = Robolectric.buildActivity(ScreenTestActivity::class.java).setup()
        controller = c
        Screen.settle(c.get())
        return c.get()
    }

    private fun recreate(): ScreenTestActivity {
        val c = controller!!.recreate()
        Screen.settle(c.get())
        return c.get()
    }

    private fun assertEnglish(texts: List<String>) =
        assertEquals("German texts on an English screen", emptyList<String>(), Screen.germanIn(texts, userData))

    private val settings: @Composable () -> Unit = { SettingsScreen(onBack = {}, onCompleted = {}, onTrash = {}) }

    @Test
    @Config(qualifiers = "en-rGB")
    fun `navigation and Today in English`() {
        val texts = Screen.texts(start())
        listOf("Today", "Projects", "Planner", "More", "New task").forEach { assertTrue("$it in $texts", it in texts) }
        assertTrue("row in $texts", texts.any { it.startsWith("Write report. Priority 1. Deadline Today. repeats.") })
        assertTrue("header in $texts", texts.any { it == "Today · Sun 15 Nov" })
        assertEnglish(texts)
    }

    @Test
    @Config(qualifiers = "en-rUS")
    fun `American English system shows English with British dates`() {
        val texts = Screen.texts(start())
        assertTrue("Today in $texts", "Today" in texts)
        // Day before month ("Sun 15 Nov"), not "Sun, Nov 15".
        assertTrue("British date in $texts", texts.any { it.contains("Sun 15 Nov") })
        assertEnglish(texts)
    }

    @Test
    @Config(qualifiers = "fr-rFR")
    fun `other system languages fall back to English`() {
        val texts = Screen.texts(start())
        assertTrue("Today in $texts", "Today" in texts)
        assertEnglish(texts)
    }

    @Test
    @Config(qualifiers = "en-rGB")
    fun `editor in English`() {
        val texts = Screen.texts(start { EditorScreen(route = EditorRoute(taskId = "t1"), onClose = {}) })
        assertTrue("repeat in $texts", texts.any { it.contains("Every week · Mon, Wed") })
        assertTrue("deadline in $texts", "Today" in texts)
        assertTrue("duration in $texts", texts.any { it.contains("1 h 30 min") })
        assertEnglish(texts)
    }

    @Test
    @Config(qualifiers = "en-rGB")
    fun `planner with tray in English`() {
        val texts = Screen.texts(start { PlannerScreen() })
        assertTrue("tray title in $texts", texts.any { it.startsWith("To schedule (") })
        assertTrue("day in $texts", "Sunday 15 November, Today" in texts || texts.any { it.startsWith("Sunday 15 November") })
        assertEnglish(texts)
    }

    @Test
    @Config(qualifiers = "en-rGB")
    fun `settings in English with the language row`() {
        val texts = Screen.texts(start(settings))
        listOf("Settings", "Language", "System", "Deutsch", "English", "Appearance", "Pair device").forEach { assertTrue("$it in $texts", it in texts) }
        assertEnglish(texts)
    }

    @Test
    @Config(qualifiers = "de-rDE")
    fun `German system shows German`() {
        val texts = Screen.texts(start())
        listOf("Heute", "Projekte", "Planer", "Mehr").forEach { assertTrue("$it in $texts", it in texts) }
        assertTrue("German date in $texts", texts.any { it.contains("So., 15. Nov.") })
    }

    @Test
    @Config(qualifiers = "de-rDE")
    fun `switching the language in settings changes the texts at once`() {
        var activity = start(settings)
        assertTrue("Sprache" in Screen.texts(activity))

        Screen.click(activity, "English")
        assertEquals(LanguageChoice.ENGLISH, container.devicePrefs.language.value)
        // Android 13+: the system recreates the activity after LocaleManager.setApplicationLocales.
        activity = recreate()
        val english = Screen.texts(activity)
        listOf("Language", "Settings", "Appearance").forEach { assertTrue("$it in $english", it in english) }
        assertEnglish(english)

        Screen.click(activity, "Deutsch")
        activity = recreate()
        assertTrue("Sprache" in Screen.texts(activity))

        // Back to "System": German system → German.
        Screen.click(activity, "System")
        activity = recreate()
        assertEquals(LanguageChoice.SYSTEM, container.devicePrefs.language.value)
        assertTrue("Sprache" in Screen.texts(activity))
    }
}

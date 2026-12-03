package de.todoplaner.app.i18n

import android.app.Application
import de.todoplaner.app.T0
import de.todoplaner.app.TestContainer
import de.todoplaner.app.project
import de.todoplaner.app.section
import de.todoplaner.app.task
import de.todoplaner.app.ui.planner.PlannerScreen
import de.todoplaner.core.model.TimeBlock
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.android.controller.ActivityController
import org.robolectric.annotation.Config
import java.time.Instant

/**
 * AP32 on the rendered planner (clock 2026-11-15 10:00 Berlin): the origin in the block's
 * description (W27), the circle to check off a block, its state in the description and the
 * menu entry in both states (W25), in English and German.
 */
@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class)
class PlannerAp32ScreenTest {
    private lateinit var container: TestContainer
    private var controller: ActivityController<ScreenTestActivity>? = null

    private fun block(id: String, taskId: String, start: String, end: String) =
        TimeBlock(id, T0, T0, taskId = taskId, startAt = Instant.parse(start), endAt = Instant.parse(end))

    /** [project]/[section] are user data: German names on the German screen. */
    private fun seed(project: String, section: String, other: String) {
        container = TestContainer()
        runBlocking {
            container.memory.write(
                listOf(
                    project("p1", name = project),
                    project("p2", name = other),
                    section(section, "p1"),
                    task("t1", title = "Write report", projectId = "p1", sectionId = section),
                    task("t2", title = "Call the bank"),
                    task("t3", title = "Quick call", projectId = "p1"),
                    // 11:00–12:00, 13:00–14:00 and a short 15:00–15:30 (local).
                    block("b1", "t1", "2026-11-15T10:00:00Z", "2026-11-15T11:00:00Z"),
                    block("b2", "t2", "2026-11-15T12:00:00Z", "2026-11-15T13:00:00Z"),
                    block("b3", "t3", "2026-11-15T14:00:00Z", "2026-11-15T14:30:00Z"),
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

    private fun start(): ScreenTestActivity {
        ScreenTestActivity.nextScreen = { PlannerScreen() }
        val c = Robolectric.buildActivity(ScreenTestActivity::class.java).setup()
        controller = c
        Screen.settle(c.get())
        return c.get()
    }

    /**
     * Renders again after a data change. In Robolectric only the first activity of a test JVM
     * recomposes in place (Compose's frame clock stays bound to it), so the tests recreate the
     * activity, like ScreensLanguageTest; the view model survives.
     */
    private fun refresh(): ScreenTestActivity {
        val c = controller!!.recreate()
        Screen.settle(c.get())
        return c.get()
    }

    private fun doneAt(id: String) = container.repository.snapshot.value.timeBlocks.single { it.id == id }.doneAt

    @Test
    @Config(qualifiers = "en-rGB")
    fun `English - origin in the description, circle checks off and reopens`() {
        seed("Work", "Planning", "Home")
        var activity = start()
        val texts = Screen.texts(activity)
        assertTrue(texts.toString(), texts.any { it.startsWith("Write report. Priority 4. Time block 11:00 to 12:00, in Work · Planning") })
        assertTrue(texts.toString(), texts.any { it.startsWith("Call the bank. Priority 4. Time block 13:00 to 14:00, in Inbox") })
        // The short block keeps the origin in its description, although the line is not visible.
        assertTrue(texts.toString(), texts.any { it.startsWith("Quick call. Priority 4. Time block 15:00 to 15:30, in Work") })

        // W25: the circle is a switch in tall blocks only.
        assertTrue("Check off block" in Screen.textsWithin(activity, "Write report."))
        assertFalse("Check off block" in Screen.textsWithin(activity, "Quick call."))
        assertEquals("Check off block", Screen.customActions(activity, "Write report.").first())

        Screen.clickWithin(activity, "Write report.", "Check off block")
        assertNotNull(doneAt("b1"))
        assertNull(container.repository.snapshot.value.tasks.single { it.id == "t1" }.completedAt)
        activity = refresh()
        val after = Screen.texts(activity)
        assertTrue(after.toString(), after.any { it.startsWith("Write report. Priority 4. Time block 11:00 to 12:00, in Work · Planning, checked off") })
        assertEquals("Reopen block", Screen.customActions(activity, "Write report.").first())

        Screen.clickWithin(activity, "Write report.", "Check off block")
        assertNull(doneAt("b1"))
        activity = refresh()
        assertEquals("Check off block", Screen.customActions(activity, "Write report.").first())
        assertEquals(emptyList<String>(), Screen.germanIn(Screen.texts(activity), setOf("Write report", "Call the bank", "Quick call", "Work", "Planning", "Home")))
    }

    @Test
    @Config(qualifiers = "en-rGB")
    fun `English - moving the task to another project updates the origin`() {
        seed("Work", "Planning", "Home")
        start()
        runBlocking {
            val t1 = container.repository.snapshot.value.tasks.single { it.id == "t1" }
            container.memory.write(listOf(t1.copy(projectId = "p2", sectionId = null)))
        }
        assertTrue(Screen.texts(refresh()).any { it.startsWith("Write report. Priority 4. Time block 11:00 to 12:00, in Home") })
    }

    @Test
    @Config(qualifiers = "de-rDE")
    fun `German - origin, checked off and menu entry`() {
        seed("Arbeit", "Planung", "Zuhause")
        var activity = start()
        val texts = Screen.texts(activity)
        assertTrue(texts.toString(), texts.any { it.startsWith("Write report. Priorität 4. Zeitblock 11:00 bis 12:00, in Arbeit · Planung") })
        assertTrue(texts.toString(), texts.any { it.startsWith("Call the bank. Priorität 4. Zeitblock 13:00 bis 14:00, im Eingang") })
        assertEquals("Block abhaken", Screen.customActions(activity, "Write report.").first())

        Screen.clickWithin(activity, "Write report.", "Block abhaken")
        assertNotNull(doneAt("b1"))
        activity = refresh()
        assertTrue(Screen.texts(activity).any { it.startsWith("Write report. Priorität 4. Zeitblock 11:00 bis 12:00, in Arbeit · Planung, abgehakt") })
        assertEquals("Block wieder öffnen", Screen.customActions(activity, "Write report.").first())
    }
}

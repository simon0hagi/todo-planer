@file:Suppress("DEPRECATION") // Robolectric: ScheduledAlarm.operation hat keinen Getter.

package de.todoplaner.app.notify

import android.Manifest
import android.app.AlarmManager
import android.app.Application
import android.app.NotificationManager
import de.todoplaner.app.FakeClock
import de.todoplaner.app.MainDispatcherRule
import de.todoplaner.app.R
import de.todoplaner.app.TestContainer
import de.todoplaner.app.project
import de.todoplaner.app.task
import de.todoplaner.core.model.Completion
import de.todoplaner.core.model.Freq
import de.todoplaner.core.model.Recurrence
import de.todoplaner.core.model.RecurrenceBasis
import de.todoplaner.core.model.Task
import de.todoplaner.core.repo.PairResult
import de.todoplaner.core.repo.Pairing
import de.todoplaner.core.repo.SyncControl
import de.todoplaner.core.repo.SyncState
import de.todoplaner.core.repo.SyncStatus
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowAlarmManager
import org.robolectric.shadows.ShadowNotificationManager
import java.time.Duration
import java.time.Instant
import java.time.LocalDate

private class RecordingSync : SyncControl {
    var requests = 0
    override val status = MutableStateFlow(SyncStatus(state = SyncState.UNPAIRED))
    override suspend fun pair(url: String, key: String) = PairResult.Ok
    override suspend fun unpair() = Unit
    override suspend fun pairing(): Pairing? = null
    override fun requestSync() { requests++ }
}

@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class)
class ReminderCoordinatorTest {
    @get:Rule val main = MainDispatcherRule()

    private val now: Instant = Instant.parse("2026-11-23T09:00:00Z")
    private lateinit var context: Application
    private lateinit var clock: FakeClock
    private lateinit var sync: RecordingSync
    private lateinit var container: TestContainer
    private lateinit var store: SharedPrefsNotifyStore
    private lateinit var notifier: ReminderNotifier
    private lateinit var shadowNm: ShadowNotificationManager
    private lateinit var shadowAm: ShadowAlarmManager

    @Before
    fun setUp() {
        context = RuntimeEnvironment.getApplication()
        shadowOf(context).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        ShadowAlarmManager.setCanScheduleExactAlarms(true)
        clock = FakeClock(now)
        sync = RecordingSync()
        container = TestContainer(clock = clock, sync = sync)
        store = SharedPrefsNotifyStore(context)
        notifier = ReminderNotifier(context)
        shadowNm = shadowOf(context.getSystemService(NotificationManager::class.java))
        shadowAm = shadowOf(context.getSystemService(AlarmManager::class.java))
    }

    private fun coordinator(scope: kotlinx.coroutines.CoroutineScope) =
        ReminderCoordinator(container, ReminderAlarms(context, store), notifier, store, scope)

    private fun alarmIds(): Set<String> = shadowAm.scheduledAlarms
        .mapNotNull { shadowOf(it.operation).savedIntent.getStringExtra(ReminderAlarms.EXTRA_ALARM_ID) }
        .toSet()

    private suspend fun seed(vararg records: de.todoplaner.core.model.Record) = container.memory.write(records.toList())

    @Test
    fun `faellige Erinnerung erscheint mit Titel, Text, Kanal und beiden Aktionen`() = runTest {
        val t = task("t1", title = "Steuer", projectId = "p1", deadline = LocalDate.of(2026, 11, 24))
        seed(project("p1", name = "Haushalt"), t, absoluteReminder("r1", "t1", now))
        coordinator(backgroundScope).onAlarm(AlarmKind.REMINDER, "r1", "t1", now)

        val n = shadowNm.allNotifications.single()
        assertEquals(ReminderNotifier.CHANNEL_ID, n.channelId)
        assertEquals("Steuer", n.extras.getCharSequence("android.title").toString())
        assertEquals("Deadline: Morgen", n.extras.getCharSequence("android.text").toString())
        assertEquals("Haushalt", n.extras.getCharSequence("android.subText").toString())
        assertEquals(listOf("Erledigt", "Später (1 h)"), n.actions.map { it.title.toString() })
        assertEquals("t1", n.extras.getString(ReminderNotifier.EXTRA_TASK_ID))
        assertNotNull(n.contentIntent)
        val channel = context.getSystemService(NotificationManager::class.java).getNotificationChannel(ReminderNotifier.CHANNEL_ID)
        assertEquals(NotificationManager.IMPORTANCE_HIGH, channel.importance)
        assertEquals(context.getString(R.string.notify_channel_name), channel.name.toString())
    }

    @Test
    fun `inzwischen erledigte Aufgabe zeigt nichts`() = runTest {
        seed(task("t1", completedAt = now.minusSeconds(60)), absoluteReminder("r1", "t1", now))
        coordinator(backgroundScope).onAlarm(AlarmKind.REMINDER, "r1", "t1", now)
        assertTrue(shadowNm.allNotifications.isEmpty())
    }

    @Test
    fun `verschobene Erinnerung zeigt nichts und hat einen neuen Alarm`() = runTest {
        seed(task("t1"), absoluteReminder("r1", "t1", now.plus(Duration.ofHours(2))))
        coordinator(backgroundScope).onAlarm(AlarmKind.REMINDER, "r1", "t1", now)
        assertTrue(shadowNm.allNotifications.isEmpty())
        assertEquals(setOf("r/r1"), store.scheduledIds())
    }

    @Test
    fun `ohne Erlaubnis wird nichts gezeigt`() = runTest {
        shadowNm.setNotificationsEnabled(false)
        seed(task("t1"), absoluteReminder("r1", "t1", now))
        coordinator(backgroundScope).onAlarm(AlarmKind.REMINDER, "r1", "t1", now)
        assertTrue(shadowNm.allNotifications.isEmpty())
        assertFalse(notifier.canPost())
    }

    @Test
    fun `Erledigt erledigt die Aufgabe, schliesst die Benachrichtigung und stoesst den Abgleich an`() = runTest {
        seed(task("t1"), task("sub", parentId = "t1"), absoluteReminder("r1", "t1", now))
        val c = coordinator(backgroundScope)
        c.onAlarm(AlarmKind.REMINDER, "r1", "t1", now)
        assertEquals(1, shadowNm.size())

        c.onDone("r1", "t1")
        val tasks = container.memory.snapshot.value.tasks.associateBy { it.id }
        assertEquals(now, tasks.getValue("t1").completedAt)
        assertEquals(now, tasks.getValue("sub").completedAt)
        assertEquals(0, shadowNm.size())
        assertEquals(1, sync.requests)
    }

    @Test
    fun `Erledigt bei Wiederholung verschiebt die Deadline und legt einen completion-Eintrag an`() = runTest {
        val t = Task(
            id = "t1", createdAt = now, updatedAt = now, title = "Gießen",
            deadlineDate = LocalDate.of(2026, 11, 23),
            recurrence = Recurrence(freq = Freq.DAILY, interval = 1, basis = RecurrenceBasis.DEADLINE),
        )
        seed(t, deadlineReminder("r1", "t1", 0))
        coordinator(backgroundScope).onDone("r1", "t1")
        val data = container.memory.snapshot.value
        val after = data.tasks.single()
        assertNull(after.completedAt)
        assertEquals(LocalDate.of(2026, 11, 24), after.deadlineDate)
        val c: Completion = data.completions.single()
        assertEquals(LocalDate.of(2026, 11, 23), c.deadlineDate)
        assertEquals(1, sync.requests)
    }

    @Test
    fun `Erledigt auf schon erledigter Aufgabe aendert nichts`() = runTest {
        seed(task("t1", completedAt = now.minusSeconds(5)))
        coordinator(backgroundScope).onDone("r1", "t1")
        assertEquals(0, sync.requests)
        assertEquals(now.minusSeconds(5), container.memory.snapshot.value.tasks.single().completedAt)
    }

    @Test
    fun `Spaeter setzt einen Alarm in 1 h und zeigt die Erinnerung dann erneut`() = runTest {
        seed(task("t1"), absoluteReminder("r1", "t1", now))
        val c = coordinator(backgroundScope)
        c.onAlarm(AlarmKind.REMINDER, "r1", "t1", now)
        c.onSnooze("r1", "t1")
        assertEquals(0, shadowNm.size())
        assertTrue("s/r1" in alarmIds())
        assertEquals(now.plus(Duration.ofHours(1)), store.snoozes().single().fireAt)

        clock.instant = now.plus(Duration.ofHours(1))
        c.onAlarm(AlarmKind.SNOOZE, "r1", "t1", clock.instant)
        assertEquals(1, shadowNm.size())
        assertTrue(store.snoozes().isEmpty())
    }

    @Test
    fun `Spaeter gilt nicht mehr, wenn die Aufgabe inzwischen erledigt wurde`() = runTest {
        seed(task("t1"), absoluteReminder("r1", "t1", now))
        val c = coordinator(backgroundScope)
        c.onSnooze("r1", "t1")
        clock.instant = now.plus(Duration.ofMinutes(10))
        container.memory.write(listOf(task("t1", completedAt = clock.instant)))
        clock.instant = now.plus(Duration.ofHours(1))
        c.onAlarm(AlarmKind.SNOOZE, "r1", "t1", clock.instant)
        assertTrue(shadowNm.allNotifications.isEmpty())
    }

    @Test
    fun `Datenaenderung plant entprellt neu und entfernt Benachrichtigungen erledigter Aufgaben`() = runTest {
        seed(task("t1"), task("t2"), absoluteReminder("r1", "t1", now), absoluteReminder("r2", "t2", now.plusSeconds(600)))
        val c = coordinator(backgroundScope)
        c.onAlarm(AlarmKind.REMINDER, "r1", "t1", now)
        c.start()
        runCurrent()
        advanceTimeBy(ReminderCoordinator.DEBOUNCE_MS + 10)
        assertEquals(setOf("r/r2"), store.scheduledIds())
        assertEquals(1, shadowNm.size())

        // Wie aus dem Abgleich: beide Aufgaben am Laptop erledigt.
        clock.instant = now.plusSeconds(30)
        container.memory.write(listOf(task("t1", completedAt = clock.instant), task("t2", completedAt = clock.instant)))
        advanceTimeBy(ReminderCoordinator.DEBOUNCE_MS / 2)
        assertEquals(setOf("r/r2"), store.scheduledIds()) // noch entprellt
        advanceTimeBy(ReminderCoordinator.DEBOUNCE_MS)
        assertEquals(emptySet<String>(), store.scheduledIds())
        assertFalse("r/r2" in alarmIds())
        assertEquals(0, shadowNm.size())
    }

    @Test
    fun `requestReschedule plant erneut`() = runTest {
        seed(task("t1"), absoluteReminder("r1", "t1", now.plusSeconds(600)))
        val c = coordinator(backgroundScope)
        c.start()
        advanceTimeBy(ReminderCoordinator.DEBOUNCE_MS + 10)
        store.setScheduledIds(emptySet())
        c.requestReschedule()
        advanceTimeBy(ReminderCoordinator.DEBOUNCE_MS + 10)
        assertEquals(setOf("r/r1"), store.scheduledIds())
    }
}

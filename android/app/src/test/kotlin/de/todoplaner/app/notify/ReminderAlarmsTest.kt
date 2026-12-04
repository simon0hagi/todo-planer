@file:Suppress("DEPRECATION") // Robolectric: ScheduledAlarm.operation hat keinen Getter.

package de.todoplaner.app.notify

import android.app.AlarmManager
import android.app.Application
import de.todoplaner.app.BERLIN
import de.todoplaner.app.task
import de.todoplaner.core.model.DataSnapshot
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowAlarmManager
import java.time.Duration
import java.time.Instant

@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class)
class ReminderAlarmsTest {
    private val now: Instant = Instant.parse("2026-11-23T09:00:00Z")
    private fun min(m: Long): Instant = now.plus(Duration.ofMinutes(m))

    private lateinit var context: Application
    private lateinit var shadow: ShadowAlarmManager
    private lateinit var store: SharedPrefsNotifyStore
    private lateinit var alarms: ReminderAlarms

    @Before
    fun setUp() {
        context = RuntimeEnvironment.getApplication()
        shadow = shadowOf(context.getSystemService(AlarmManager::class.java))
        ShadowAlarmManager.setCanScheduleExactAlarms(true)
        store = SharedPrefsNotifyStore(context)
        alarms = ReminderAlarms(context, store)
    }

    private fun scheduledReminderAlarms() =
        shadow.scheduledAlarms.filter { it.operation?.let { op -> shadowOf(op).savedIntent.action } == ReminderAlarms.ACTION_FIRE }

    private fun idOf(alarm: ShadowAlarmManager.ScheduledAlarm): String? =
        shadowOf(alarm.operation).savedIntent.getStringExtra(ReminderAlarms.EXTRA_ALARM_ID)

    private fun data(vararg reminderAt: Pair<String, Long>) = DataSnapshot(
        tasks = listOf(task("t1")),
        reminders = reminderAt.map { (id, m) -> absoluteReminder(id, "t1", min(m)) },
    )

    @Test
    fun `setzt exakte Alarme mit Schluessel, Aufgabe und Zeitpunkt`() {
        val result = alarms.reschedule(data("r1" to 10, "r2" to 20), now, BERLIN)
        assertTrue(result.exact)
        val scheduled = scheduledReminderAlarms()
        assertEquals(2, scheduled.size)
        val first = scheduled.single { idOf(it) == "r/r1" }
        assertEquals(min(10).toEpochMilli(), first.triggerAtTime)
        assertEquals(AlarmManager.RTC_WAKEUP, first.type)
        assertTrue(first.allowWhileIdle)
        val intent = shadowOf(first.operation).savedIntent
        assertEquals("r1", intent.getStringExtra(ReminderAlarms.EXTRA_KEY))
        assertEquals("t1", intent.getStringExtra(ReminderAlarms.EXTRA_TASK_ID))
        assertEquals(ReminderAlarmReceiver::class.java.name, intent.component?.className)
        assertEquals(requestCodeFor("r/r1"), shadowOf(first.operation).requestCode)
        assertEquals(setOf("r/r1", "r/r2"), store.scheduledIds())
    }

    @Test
    fun `bricht nicht mehr gueltige Alarme ab und ersetzt verschobene`() {
        alarms.reschedule(data("r1" to 10, "r2" to 20), now, BERLIN)
        val result = alarms.reschedule(data("r2" to 30), now, BERLIN)
        assertEquals(setOf("r/r1"), result.cancelled)
        val scheduled = scheduledReminderAlarms()
        assertEquals(listOf("r/r2"), scheduled.map(::idOf))
        assertEquals(min(30).toEpochMilli(), scheduled.single().triggerAtTime)
        assertEquals(setOf("r/r2"), store.scheduledIds())
    }

    @Test
    fun `erledigte Aufgabe verliert ihre Alarme`() {
        val open = data("r1" to 10)
        alarms.reschedule(open, now, BERLIN)
        alarms.reschedule(open.copy(tasks = listOf(task("t1", completedAt = now))), now, BERLIN)
        assertTrue(scheduledReminderAlarms().isEmpty())
        assertEquals(emptySet<String>(), store.scheduledIds())
    }

    @Test
    fun `checking off a block cancels its alarm, reopening sets it again (W25)`() {
        val b = block("b1", "t1", min(60), min(120))
        val open = DataSnapshot(tasks = listOf(task("t1")), reminders = listOf(blockReminder("r1", "t1", 10)), timeBlocks = listOf(b))
        alarms.reschedule(open, now, BERLIN)
        assertEquals(1, scheduledReminderAlarms().size)
        assertEquals(min(50).toEpochMilli(), scheduledReminderAlarms().single().triggerAtTime)

        val checkedOff = open.copy(timeBlocks = listOf(b.copy(doneAt = now)))
        val result = alarms.reschedule(checkedOff, now, BERLIN)
        assertEquals(1, result.cancelled.size)
        assertTrue(scheduledReminderAlarms().isEmpty())
        assertEquals(emptySet<String>(), store.scheduledIds())
        assertFalse(isReminderDue(checkedOff, "r1:b1", min(50), BERLIN))

        alarms.reschedule(open, now, BERLIN)
        assertEquals(min(50).toEpochMilli(), scheduledReminderAlarms().single().triggerAtTime)
    }

    @Test
    fun `ohne Erlaubnis fuer exakte Alarme wird ungenau geplant`() {
        ShadowAlarmManager.setCanScheduleExactAlarms(false)
        val result = alarms.reschedule(data("r1" to 10), now, BERLIN)
        assertFalse(result.exact)
        val alarm = scheduledReminderAlarms().single()
        assertEquals(min(10).toEpochMilli(), alarm.triggerAtTime)
        assertTrue(alarm.allowWhileIdle)
    }

    @Test
    fun `setzt den Alarm fuer die naechste Neuplanung`() {
        alarms.reschedule(DataSnapshot(), now, BERLIN)
        val refresh = shadow.scheduledAlarms.single {
            shadowOf(it.operation).savedIntent.action == ReminderAlarms.ACTION_REFRESH
        }
        assertEquals(now.plus(PlanLimits.REFRESH_INTERVAL).toEpochMilli(), refresh.triggerAtTime)
        assertEquals(AlarmManager.RTC, refresh.type)
        // Ein zweites Mal ersetzt ihn, statt einen weiteren anzulegen.
        alarms.reschedule(DataSnapshot(), now.plusSeconds(60), BERLIN)
        assertEquals(1, shadow.scheduledAlarms.count { shadowOf(it.operation).savedIntent.action == ReminderAlarms.ACTION_REFRESH })
    }

    @Test
    fun `hoechstens 60 Alarme`() {
        val many = (1..80).map { "r%02d".format(it) to it.toLong() }.toTypedArray()
        alarms.reschedule(data(*many), now, BERLIN)
        assertEquals(60, scheduledReminderAlarms().size)
    }

    @Test
    fun `Spaeter setzt einen eigenen Alarm in 1 h und ueberlebt die Neuplanung`() {
        val d = data("r1" to -5)
        val spec = alarms.snooze("r1", "t1", now)
        assertEquals("s/r1", spec.id)
        assertEquals(min(60), spec.fireAt)
        assertEquals(listOf("s/r1"), scheduledReminderAlarms().map(::idOf))

        // Neuplanung (z. B. nach Neustart) behält das „Später“.
        val result = alarms.reschedule(d, now.plusSeconds(30), BERLIN)
        assertEquals(listOf("s/r1"), result.planned.map { it.id })
        assertEquals(min(60).toEpochMilli(), scheduledReminderAlarms().single().triggerAtTime)

        // Aufgabe erledigt → „Später“ fällt weg, Alarm wird abgebrochen.
        alarms.reschedule(d.copy(tasks = listOf(task("t1", completedAt = now.plusSeconds(40)))), now.plusSeconds(50), BERLIN)
        assertTrue(scheduledReminderAlarms().isEmpty())
        assertTrue(store.snoozes().isEmpty())
    }

    @Test
    fun `ausgeloestes Spaeter wird aus der Ablage genommen`() {
        alarms.snooze("r1", "t1", now)
        assertNotNull(alarms.consumeSnooze("r1"))
        assertTrue(store.snoozes().isEmpty())
        assertEquals(null, alarms.consumeSnooze("r1"))
    }

    @Test
    fun `gleicher Request-Code verschiedener Schluessel ueberschreibt sich nicht`() {
        // Die Identität hängt an der Daten-Adresse; zwei Alarme bleiben zwei.
        alarms.reschedule(data("r1" to 10, "r2" to 10), now, BERLIN)
        assertEquals(setOf("r/r1", "r/r2"), scheduledReminderAlarms().map(::idOf).toSet())
        assertTrue(ReminderAlarms.alarmUri("r/r1") != ReminderAlarms.alarmUri("r/r2"))
    }
}

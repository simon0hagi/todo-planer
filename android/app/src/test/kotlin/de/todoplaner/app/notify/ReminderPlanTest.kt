package de.todoplaner.app.notify

import de.todoplaner.app.BERLIN
import de.todoplaner.app.task
import de.todoplaner.core.model.DataSnapshot
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime

class ReminderPlanTest {
    private val now: Instant = Instant.parse("2026-11-23T09:00:00Z")
    private fun min(m: Long): Instant = now.plus(Duration.ofMinutes(m))

    // --- Request-Codes und ids ---

    @Test
    fun `Request-Code ist stabil, nicht negativ und haengt an der id`() {
        val a = requestCodeFor("r/abc")
        assertEquals(a, requestCodeFor("r/abc"))
        assertTrue(a >= 0)
        assertNotEquals(a, requestCodeFor("s/abc"))
        assertNotEquals(a, requestCodeFor("r/abd"))
        // Fester Wert: ändert sich die Berechnung, verwaisen nach einem Update die alten Alarme.
        assertEquals(requestCodeFor("r/abc"), AlarmSpec(AlarmKind.REMINDER, "abc", "t", now).requestCode)
    }

    @Test
    fun `Request-Code bleibt ueber Versionen gleich`() {
        // FNV-1a 32 Bit, nur die unteren 31 Bit; fester Wert schützt vor versehentlicher Änderung.
        var h = 0x811C9DC5.toInt()
        for (c in "r/x") { h = h xor c.code; h *= 0x01000193 }
        assertEquals(h and 0x7FFFFFFF, requestCodeFor("r/x"))
        assertEquals(1_080_997_122, requestCodeFor("r/x"))
    }

    @Test
    fun `Alarm-id laesst sich zerlegen, auch mit Doppelpunkt im Schluessel`() {
        assertEquals(AlarmKind.REMINDER to "r1:b1", parseAlarmId(alarmId(AlarmKind.REMINDER, "r1:b1")))
        assertEquals(AlarmKind.SNOOZE to "r1", parseAlarmId("s/r1"))
        assertNull(parseAlarmId("x/r1"))
        assertNull(parseAlarmId("r/"))
        assertNull(parseAlarmId("r1"))
    }

    // --- planAlarms ---

    @Test
    fun `Plan enthaelt alle Arten aus computeNotifications, sortiert`() {
        val data = DataSnapshot(
            tasks = listOf(task("t1", deadline = LocalDate.of(2026, 11, 23)), task("t2")),
            reminders = listOf(
                absoluteReminder("ra", "t2", min(30)),
                deadlineReminder("rd", "t1", 60), // 09:00 Berlin = 08:00Z, minus 60 → 07:00Z = vorbei
                blockReminder("rb", "t2", 10),
            ),
            timeBlocks = listOf(block("b1", "t2", min(20), min(80))),
        )
        val plan = planAlarms(data, emptyList(), now, BERLIN)
        assertEquals(listOf("r/rb:b1", "r/ra"), plan.map { it.id })
        assertEquals(listOf(min(10), min(30)), plan.map { it.fireAt })
        assertEquals("t2", plan.first().taskId)
    }

    @Test
    fun `Plan nimmt hoechstens 60 Alarme, die fruehesten`() {
        val reminders = (1..75).map { absoluteReminder("r%03d".format(it), "t1", min(it.toLong())) }
        val data = DataSnapshot(tasks = listOf(task("t1")), reminders = reminders)
        val plan = planAlarms(data, emptyList(), now, BERLIN)
        assertEquals(60, plan.size)
        assertEquals("r/r001", plan.first().id)
        assertEquals("r/r060", plan.last().id)
    }

    @Test
    fun `Plan beachtet den Horizont von 30 Tagen`() {
        val data = DataSnapshot(
            tasks = listOf(task("t1")),
            reminders = listOf(
                absoluteReminder("in", "t1", now.plus(Duration.ofDays(30))),
                absoluteReminder("out", "t1", now.plus(Duration.ofDays(30)).plusSeconds(1)),
            ),
        )
        assertEquals(listOf("r/in"), planAlarms(data, emptyList(), now, BERLIN).map { it.id })
    }

    @Test
    fun `Erledigte und geloeschte Aufgaben sowie geloeschte Erinnerungen fehlen im Plan`() {
        val data = DataSnapshot(
            tasks = listOf(task("done", completedAt = now), task("gone").copy(deleted = true), task("open")),
            reminders = listOf(
                absoluteReminder("r1", "done", min(5)),
                absoluteReminder("r2", "gone", min(5)),
                absoluteReminder("r3", "open", min(5), deleted = true),
                absoluteReminder("r4", "open", min(5)),
            ),
        )
        assertEquals(listOf("r/r4"), planAlarms(data, emptyList(), now, BERLIN).map { it.id })
    }

    @Test
    fun `Spaeter steht neben der Erinnerung desselben Schluessels im Plan`() {
        val data = DataSnapshot(tasks = listOf(task("t1")), reminders = listOf(absoluteReminder("r1", "t1", min(120))))
        val snooze = Snooze("r1", "t1", min(50), now.minus(Duration.ofMinutes(10)))
        val plan = planAlarms(data, listOf(snooze), now, BERLIN)
        assertEquals(listOf("s/r1", "r/r1"), plan.map { it.id })
        assertEquals(AlarmKind.SNOOZE, plan.first().kind)
    }

    @Test
    fun `Spaeter in der Vergangenheit bleibt im Plan, zu altes faellt weg`() {
        val data = DataSnapshot(tasks = listOf(task("t1")), reminders = listOf(absoluteReminder("r1", "t1", now.minusSeconds(7200))))
        val missed = Snooze("r1", "t1", now.minus(Duration.ofMinutes(5)), now.minus(Duration.ofMinutes(65)))
        assertEquals(listOf("s/r1"), planAlarms(data, listOf(missed), now, BERLIN).map { it.id })
        val stale = missed.copy(fireAt = now.minus(Duration.ofHours(13)))
        assertTrue(planAlarms(data, listOf(stale), now, BERLIN).isEmpty())
    }

    @Test
    fun `alarmsToCancel liefert nur nicht mehr geplante ids`() {
        val plan = listOf(AlarmSpec(AlarmKind.REMINDER, "a", "t", now), AlarmSpec(AlarmKind.SNOOZE, "b", "t", now))
        assertEquals(setOf("r/c", "r/b"), alarmsToCancel(setOf("r/a", "s/b", "r/c", "r/b"), plan))
        assertEquals(emptySet<String>(), alarmsToCancel(emptySet(), plan))
    }

    // --- isSnoozeValid ---

    @Test
    fun `Spaeter gilt nicht mehr, wenn die Aufgabe erledigt oder geloescht ist`() {
        val snooze = Snooze("r1", "t1", min(60), now)
        val reminders = listOf(absoluteReminder("r1", "t1", now))
        assertTrue(isSnoozeValid(DataSnapshot(tasks = listOf(task("t1")), reminders = reminders), snooze, now))
        assertFalse(isSnoozeValid(DataSnapshot(tasks = listOf(task("t1", completedAt = min(1))), reminders = reminders), snooze, now))
        assertFalse(isSnoozeValid(DataSnapshot(tasks = listOf(task("t1").copy(deleted = true)), reminders = reminders), snooze, now))
        assertFalse(isSnoozeValid(DataSnapshot(tasks = emptyList(), reminders = reminders), snooze, now))
    }

    @Test
    fun `Spaeter gilt nicht mehr, wenn eine wiederkehrende Aufgabe seitdem erledigt wurde`() {
        val snooze = Snooze("r1", "t1", min(60), now)
        val base = DataSnapshot(tasks = listOf(task("t1")), reminders = listOf(absoluteReminder("r1", "t1", now)))
        assertFalse(isSnoozeValid(base.copy(completions = listOf(completion("c1", "t1", min(5)))), snooze, now))
        // Eine ältere Erledigung (vor „Später“) zählt nicht.
        assertTrue(isSnoozeValid(base.copy(completions = listOf(completion("c0", "t1", now.minusSeconds(60)))), snooze, now))
        // Eine gelöschte (Rückgängig) auch nicht.
        assertTrue(isSnoozeValid(base.copy(completions = listOf(completion("c1", "t1", min(5)).copy(deleted = true))), snooze, now))
    }

    @Test
    fun `Spaeter gilt nicht mehr, wenn die Erinnerung geloescht ist`() {
        val snooze = Snooze("r1:b1", "t1", min(60), now)
        val data = DataSnapshot(tasks = listOf(task("t1")), reminders = listOf(blockReminder("r1", "t1", 5)))
        assertTrue(isSnoozeValid(data, snooze, now))
        assertFalse(isSnoozeValid(data.copy(reminders = listOf(blockReminder("r1", "t1", 5).copy(deleted = true))), snooze, now))
        assertFalse(isSnoozeValid(data.copy(reminders = emptyList()), snooze, now))
    }

    // --- isReminderDue ---

    @Test
    fun `Erinnerung ist faellig, wenn sie beim Ausloesen noch gilt`() {
        val data = DataSnapshot(tasks = listOf(task("t1")), reminders = listOf(absoluteReminder("r1", "t1", now)))
        assertTrue(isReminderDue(data, "r1", now, BERLIN))
        assertTrue(isReminderDue(data, "r1", now.plusSeconds(90), BERLIN)) // etwas zu spät
        assertTrue(isReminderDue(data, "r1", now.minusSeconds(30), BERLIN)) // etwas zu früh
        assertFalse(isReminderDue(data, "r1", now.minusSeconds(120), BERLIN)) // verschoben
        assertTrue(isReminderDue(data, "r1", now.plus(Duration.ofHours(11)), BERLIN))
        assertFalse(isReminderDue(data, "r1", now.plus(Duration.ofHours(13)), BERLIN)) // verpasst
        assertFalse(isReminderDue(data, "rX", now, BERLIN))
    }

    @Test
    fun `Erinnerung ist nicht faellig, wenn die Aufgabe inzwischen erledigt ist`() {
        val reminders = listOf(absoluteReminder("r1", "t1", now))
        assertFalse(isReminderDue(DataSnapshot(tasks = listOf(task("t1", completedAt = now)), reminders = reminders), "r1", now, BERLIN))
        assertFalse(isReminderDue(DataSnapshot(tasks = listOf(task("t1").copy(deleted = true)), reminders = reminders), "r1", now, BERLIN))
        assertFalse(isReminderDue(DataSnapshot(tasks = listOf(task("t1")), reminders = listOf(absoluteReminder("r1", "t1", now, deleted = true))), "r1", now, BERLIN))
    }

    @Test
    fun `Deadline-Erinnerung nach Erledigen einer Wiederholung ist nicht mehr faellig`() {
        val fire = LocalDate.of(2026, 11, 23).atTime(LocalTime.of(10, 0)).atZone(BERLIN).toInstant()
        val t = task("t1", deadline = LocalDate.of(2026, 11, 23)).copy(deadlineTime = LocalTime.of(10, 30))
        val data = DataSnapshot(tasks = listOf(t), reminders = listOf(deadlineReminder("r1", "t1", 30)))
        assertTrue(isReminderDue(data, "r1", fire, BERLIN))
        val moved = data.copy(tasks = listOf(t.copy(deadlineDate = LocalDate.of(2026, 11, 24))))
        assertFalse(isReminderDue(moved, "r1", fire, BERLIN))
    }

    @Test
    fun `Block-Erinnerung ist nicht mehr faellig, wenn der Block geloescht oder verschoben ist`() {
        val data = DataSnapshot(
            tasks = listOf(task("t1")),
            reminders = listOf(blockReminder("r1", "t1", 15)),
            timeBlocks = listOf(block("b1", "t1", min(15), min(75))),
        )
        assertTrue(isReminderDue(data, "r1:b1", now, BERLIN))
        assertFalse(isReminderDue(data.copy(timeBlocks = listOf(block("b1", "t1", min(15), min(75), deleted = true))), "r1:b1", now, BERLIN))
        assertFalse(isReminderDue(data.copy(timeBlocks = listOf(block("b1", "t1", min(75), min(135)))), "r1:b1", now, BERLIN))
    }

    // --- obsoleteNotifications ---

    @Test
    fun `Sichtbare Benachrichtigungen erledigter oder geloeschter Aufgaben werden entfernt`() {
        val shown = listOf(
            ShownNotification("r1", "open", now),
            ShownNotification("r2", "done", now),
            ShownNotification("r3", "gone", now),
            ShownNotification("r4", "missing", now),
            ShownNotification("r5", "recurring", now),
        )
        val data = DataSnapshot(
            tasks = listOf(task("open"), task("done", completedAt = min(1)), task("gone").copy(deleted = true), task("recurring")),
            completions = listOf(completion("c1", "recurring", min(2))),
        )
        assertEquals(listOf("r2", "r3", "r4", "r5"), obsoleteNotifications(shown, data).map { it.tag })
    }
}

package de.todoplaner.app.notify

import android.app.Application
import org.robolectric.RuntimeEnvironment
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.time.Instant

@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class)
class NotifyStoreTest {
    private val now = Instant.parse("2026-11-23T09:00:00Z")

    @Test
    fun `Spaeter-Eintraege ueberstehen Kodieren und Dekodieren`() {
        val list = listOf(Snooze("r1:b1", "t1", now.plusSeconds(3600), now), Snooze("r2", "t2", now, now.minusSeconds(5)))
        assertEquals(list, decodeSnoozes(encodeSnoozes(list)))
    }

    @Test
    fun `Kaputter oder unplausibler Inhalt ergibt leere bzw gefilterte Liste`() {
        assertEquals(emptyList<Snooze>(), decodeSnoozes("kein json"))
        assertEquals(emptyList<Snooze>(), decodeSnoozes("""{"a":1}"""))
        val raw = """[{"key":"","taskId":"t","fireAt":1,"createdAt":1},{"key":"r","taskId":"t","fireAt":1,"createdAt":1,"neu":true}]"""
        assertEquals(listOf(Snooze("r", "t", Instant.ofEpochMilli(1), Instant.ofEpochMilli(1))), decodeSnoozes(raw))
    }

    @Test
    fun `withSnooze ersetzt ein aelteres Spaeter desselben Schluessels`() {
        val first = withSnooze(emptyList(), "r1", "t1", now)
        assertEquals(listOf(Snooze("r1", "t1", now.plusSeconds(3600), now)), first)
        val later = now.plusSeconds(600)
        val second = withSnooze(first + Snooze("r2", "t2", now, now), "r1", "t1", later)
        assertEquals(listOf("r2", "r1"), second.map { it.key })
        assertEquals(later.plusSeconds(3600), second.last().fireAt)
    }

    @Test
    fun `SharedPreferences-Ablage speichert und liest alles`() {
        val context = RuntimeEnvironment.getApplication()
        val store = SharedPrefsNotifyStore(context)
        assertEquals(emptySet<String>(), store.scheduledIds())
        assertEquals(emptyList<Snooze>(), store.snoozes())
        assertFalse(store.permissionAsked())

        store.setScheduledIds(setOf("r/a", "s/b"))
        store.setSnoozes(listOf(Snooze("b", "t", now, now)))
        store.setPermissionAsked()

        val again = SharedPrefsNotifyStore(context)
        assertEquals(setOf("r/a", "s/b"), again.scheduledIds())
        assertEquals(listOf(Snooze("b", "t", now, now)), again.snoozes())
        assertTrue(again.permissionAsked())
    }
}

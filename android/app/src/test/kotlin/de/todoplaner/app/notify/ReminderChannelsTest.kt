package de.todoplaner.app.notify

import android.app.NotificationManager
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Kanäle je Priorität (W18): Wahl, Anfangswerte, Zustandstexte, Hinweis. */
class ReminderChannelsTest {
    @Test
    fun `channel per priority, unknown or invalid falls back to P4`() {
        assertEquals("reminders_p1", ReminderChannels.forPriority(1))
        assertEquals("reminders_p2", ReminderChannels.forPriority(2))
        assertEquals("reminders_p3", ReminderChannels.forPriority(3))
        assertEquals("reminders_p4", ReminderChannels.forPriority(4))
        assertEquals("reminders_p4", ReminderChannels.forPriority(0))
        assertEquals("reminders_p4", ReminderChannels.forPriority(7))
        assertEquals("reminders_p4", ReminderChannels.forPriority(null))
    }

    @Test
    fun `initial importance - P1 and P2 with sound and pop-up, P3 and P4 silent`() {
        assertEquals(NotificationManager.IMPORTANCE_HIGH, ReminderChannels.initialImportance(ReminderChannels.P1))
        assertEquals(NotificationManager.IMPORTANCE_HIGH, ReminderChannels.initialImportance(ReminderChannels.P2))
        assertEquals(NotificationManager.IMPORTANCE_LOW, ReminderChannels.initialImportance(ReminderChannels.P3))
        assertEquals(NotificationManager.IMPORTANCE_LOW, ReminderChannels.initialImportance(ReminderChannels.P4))
        assertEquals(listOf(1, 2, 3, 4), ReminderChannels.ALL.map(ReminderChannels::priorityOf))
    }

    @Test
    fun `state per importance`() {
        val id = ReminderChannels.P1
        assertEquals(ChannelState.OFF, channelState(NotificationManager.IMPORTANCE_NONE, id))
        assertEquals(ChannelState.SILENT, channelState(NotificationManager.IMPORTANCE_MIN, id))
        assertEquals(ChannelState.SILENT, channelState(NotificationManager.IMPORTANCE_LOW, id))
        assertEquals(ChannelState.SOUND, channelState(NotificationManager.IMPORTANCE_DEFAULT, id))
        assertEquals(ChannelState.SOUND, channelState(NotificationManager.IMPORTANCE_HIGH, id))
        assertEquals(ChannelState.SOUND, channelState(NotificationManager.IMPORTANCE_MAX, id))
        // Noch nicht angelegt: Anfangswert.
        assertEquals(ChannelState.SOUND, channelState(null, ReminderChannels.P2))
        assertEquals(ChannelState.SILENT, channelState(null, ReminderChannels.P4))
    }

    @Test
    fun `state texts`() {
        assertEquals(de.todoplaner.app.R.string.settings_channel_sound, channelStateText(ChannelState.SOUND))
        assertEquals(de.todoplaner.app.R.string.settings_channel_silent, channelStateText(ChannelState.SILENT))
        assertEquals(de.todoplaner.app.R.string.settings_channel_off, channelStateText(ChannelState.OFF))
    }

    @Test
    fun `hint only without app permission or with all four channels off`() {
        val on = listOf(ChannelState.SOUND, ChannelState.SOUND, ChannelState.SILENT, ChannelState.SILENT)
        assertTrue(remindersPossible(true, on))
        assertTrue(remindersPossible(true, listOf(ChannelState.OFF, ChannelState.OFF, ChannelState.OFF, ChannelState.SILENT)))
        assertFalse(remindersPossible(true, List(4) { ChannelState.OFF }))
        assertFalse(remindersPossible(false, on))
    }
}

package de.todoplaner.app.i18n

import android.app.Application
import android.app.NotificationManager
import de.todoplaner.app.FakeDevicePrefs
import de.todoplaner.app.notify.ReminderChannels
import de.todoplaner.app.notify.ReminderNotifier
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/** Channel group and channel names follow the UI language; ids stay the same (AP31). */
@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class, qualifiers = "de-rDE")
class ChannelLanguageTest {
    private val context = RuntimeEnvironment.getApplication()
    private val manager = context.getSystemService(NotificationManager::class.java)

    private fun names() = ReminderChannels.ALL.map { manager.getNotificationChannel(it).name.toString() }
    private fun groupName() = manager.notificationChannelGroups.single { it.id == ReminderChannels.GROUP_ID }.name.toString()

    @Test
    fun `channels are renamed when the language changes`() {
        val notifier = ReminderNotifier(context)
        val prefs = FakeDevicePrefs()
        notifier.ensureChannels()
        assertEquals(listOf("Priorität 1", "Priorität 2", "Priorität 3", "Priorität 4"), names())
        assertEquals("Erinnerungen", groupName())

        AppLocales.apply(context, prefs, LanguageChoice.ENGLISH)
        notifier.ensureChannels()
        assertEquals(listOf("Priority 1", "Priority 2", "Priority 3", "Priority 4"), names())
        assertEquals("Reminders", groupName())
        assertEquals(ReminderChannels.ALL, manager.notificationChannels.map { it.id }.filter { it in ReminderChannels.ALL }.sorted())
        assertEquals("Task reminders, even when the app is closed", manager.getNotificationChannel(ReminderChannels.P1).description)

        AppLocales.apply(context, prefs, LanguageChoice.SYSTEM)
        notifier.ensureChannels()
        assertEquals("Priorität 1", names().first())
    }

    @Test
    @Config(qualifiers = "en-rGB")
    fun `explicit German wins over an English system`() {
        val prefs = FakeDevicePrefs()
        AppLocales.apply(context, prefs, LanguageChoice.GERMAN)
        assertEquals(AppLanguage.DE, AppLocales.current(context))
        assertEquals(LanguageChoice.GERMAN, AppLocales.choice(context))
        assertEquals("Heute", AppLocales.wrap(context).getString(de.todoplaner.app.R.string.nav_today))
    }
}

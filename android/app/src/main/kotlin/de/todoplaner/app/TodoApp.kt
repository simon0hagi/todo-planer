package de.todoplaner.app

import android.app.Application
import android.content.res.Configuration
import de.todoplaner.app.notify.ReminderAlarms
import de.todoplaner.app.notify.ReminderCoordinator
import de.todoplaner.app.notify.ReminderNotifier
import de.todoplaner.app.notify.SharedPrefsNotifyStore

/** Hält die Abhängigkeiten der App: Datenbank und Abgleich aus `:data`, einmal je Prozess. */
class TodoApp : Application() {
    lateinit var container: AppContainer
        private set

    /** Erinnerungen als Benachrichtigungen (AP10); plant beim Start und nach jeder Datenänderung. */
    lateinit var reminders: ReminderCoordinator
        private set

    override fun onCreate() {
        super.onCreate()
        container = createContainer()
        val store = SharedPrefsNotifyStore(this)
        reminders = ReminderCoordinator(container, ReminderAlarms(this, store), ReminderNotifier(this), store)
        reminders.start()
    }

    private fun createContainer(): AppContainer = DataAppContainer(this)

    /** System language or per-app language changed: rename the channels (ids stay the same). */
    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        onLanguageChanged()
    }

    /** Channel group and channel names follow the UI language (AP31). */
    fun onLanguageChanged() {
        if (::reminders.isInitialized) reminders.notifier.ensureChannels()
    }
}

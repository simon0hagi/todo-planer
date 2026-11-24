package de.todoplaner.app

import android.content.Intent
import android.os.Bundle
import de.todoplaner.app.notify.ReminderNotifier
import de.todoplaner.app.ui.AppRoot
import kotlinx.coroutines.flow.MutableStateFlow

class MainActivity : AppActivity() {
    /** Aufgabe, die aus einer Benachrichtigung geöffnet werden soll; die Oberfläche leert es danach. */
    private val openTaskRequest = MutableStateFlow<String?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Nach dem Wiederherstellen (Drehen) nicht erneut öffnen.
        if (savedInstanceState == null) handleOpenTask(intent)
        setAppContent { AppRoot(container, openTaskRequest) }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleOpenTask(intent)
    }

    override fun onResume() {
        super.onResume()
        // „Heute“ nach Mitternacht oder Zeitzonenwechsel sofort richtig zeigen.
        container.clock.refresh()
        // Alarme prüfen (z. B. nach „Beenden erzwingen“ oder geänderter Erlaubnis).
        (application as TodoApp).reminders.requestReschedule()
    }

    /** Antippen einer Benachrichtigung: Aufgabe im Editor öffnen (die Oberfläche prüft, ob es sie gibt). */
    private fun handleOpenTask(intent: Intent?) {
        if (intent?.action != ReminderNotifier.ACTION_OPEN_TASK) return
        val taskId = intent.getStringExtra(ReminderNotifier.EXTRA_TASK_ID)
            ?.takeIf { it.isNotEmpty() && it.length <= MAX_TASK_ID_LENGTH } ?: return
        openTaskRequest.value = taskId
    }

    private companion object {
        const val MAX_TASK_ID_LENGTH = 200
    }
}

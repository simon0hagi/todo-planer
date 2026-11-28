package de.todoplaner.app.notify

import android.content.BroadcastReceiver
import android.content.Context
import de.todoplaner.app.AppContainer
import de.todoplaner.app.LoadState
import de.todoplaner.app.TodoApp
import de.todoplaner.core.repo.SyncState
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.FlowPreview
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.debounce
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.merge
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeoutOrNull

/**
 * Hält Alarme und Benachrichtigungen mit dem Datenbestand in Einklang. Einmal je Prozess, angelegt
 * in [TodoApp.onCreate] – auch wenn der Prozess nur für einen Empfänger oder den
 * Hintergrund-Abgleich startet. Neu geplant wird
 * - bei jeder Änderung von [de.todoplaner.core.repo.Repository.snapshot] (entprellt), also auch
 *   nach dem Abgleich im Hintergrund, und beim Start, sobald der Bestand gelesen ist,
 * - auf Anstoß ([requestReschedule]: App im Vordergrund) und nach System-Ereignissen,
 * - nach jedem ausgelösten Alarm und jeder Aktion aus der Benachrichtigung.
 *
 * Vor dem Lesen der Datenbank (Ladezustand LOADING) wird nichts geplant: Der leere Anfangsbestand
 * würde sonst alle Alarme abbrechen.
 */
class ReminderCoordinator(
    private val container: AppContainer,
    private val alarms: ReminderAlarms,
    val notifier: ReminderNotifier,
    val store: NotifyStore,
    private val scope: CoroutineScope = CoroutineScope(SupervisorJob() + Dispatchers.Default),
) {
    private val mutex = Mutex()
    private val triggers = MutableSharedFlow<Unit>(extraBufferCapacity = 1, onBufferOverflow = BufferOverflow.DROP_OLDEST)

    @OptIn(FlowPreview::class)
    fun start() {
        notifier.ensureChannels()
        scope.launch {
            if (!awaitReady()) return@launch
            merge(container.repository.snapshot.map { }, triggers)
                .debounce(DEBOUNCE_MS)
                .collect { safely { rescheduleNow() } }
        }
    }

    /** Neuplanung anstoßen (entprellt, kehrt sofort zurück). */
    fun requestReschedule() {
        triggers.tryEmit(Unit)
    }

    /** Exakte Alarme erlaubt? (für die Hinweise in den Einstellungen) */
    fun canScheduleExact(): Boolean = alarms.canScheduleExact()

    /** `true`, sobald der Bestand gelesen ist; `false`, wenn das Lesen fehlschlug. */
    private suspend fun awaitReady(): Boolean =
        container.loadState.first { it != LoadState.LOADING } == LoadState.READY

    /** Sofort neu planen und Benachrichtigungen erledigter Aufgaben entfernen. */
    suspend fun rescheduleNow() {
        if (!awaitReady()) return
        mutex.withLock {
            val data = container.repository.snapshot.value
            alarms.reschedule(data, container.clock.now(), container.clock.zone())
            notifier.removeObsolete(data)
        }
    }

    /** Ein Alarm ist ausgelöst: prüfen, ob er noch gilt, dann zeigen. */
    suspend fun onAlarm(kind: AlarmKind, key: String, taskId: String, fireAt: java.time.Instant) {
        if (!awaitReady()) return
        val data = container.repository.snapshot.value
        val now = container.clock.now()
        val zone = container.clock.zone()
        val show = when (kind) {
            AlarmKind.REMINDER -> isReminderDue(data, key, now, zone)
            AlarmKind.SNOOZE -> alarms.consumeSnooze(key)?.let { isSnoozeValid(data, it, now) } ?: false
        }
        if (show) notifier.show(key, taskId, data, fireAt, now, zone)
        rescheduleNow()
    }

    /** Aktion „Erledigt“: Aufgabe erledigen, Benachrichtigung schließen, Abgleich anstoßen. */
    suspend fun onDone(key: String, taskId: String) {
        notifier.cancel(key)
        if (!awaitReady()) return
        val changed = container.taskActions.completeFromNotification(taskId)
        if (!changed) return
        container.syncControl.requestSync()
        rescheduleNow()
        awaitUpload()
    }

    /** Aktion „Später (1 h)“: nur lokal, gilt nicht mehr, wenn die Aufgabe inzwischen erledigt ist. */
    suspend fun onSnooze(key: String, taskId: String) {
        notifier.cancel(key)
        if (!awaitReady()) return
        val now = container.clock.now()
        val data = container.repository.snapshot.value
        if (isTaskSettledSince(data, taskId, now)) return
        mutex.withLock { alarms.snooze(key, taskId, now) }
    }

    /**
     * Wartet, bis die Änderung hochgeladen ist (oder nicht gekoppelt), höchstens [UPLOAD_WAIT_MS].
     * Ein Empfänger hält den Prozess nur so lange am Leben; scheitert der Upload, bleibt die Änderung
     * markiert und geht mit dem nächsten Abgleich (spätestens im Hintergrund nach etwa 15 min) hoch.
     */
    private suspend fun awaitUpload() {
        withTimeoutOrNull(UPLOAD_WAIT_MS) {
            container.syncControl.status.first { it.state == SyncState.UNPAIRED || (it.pendingCount == 0 && it.state != SyncState.SYNCING) }
        }
    }

    private suspend fun safely(block: suspend () -> Unit) {
        try {
            block()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            // Bewusst ohne Protokoll (Inhalte). Der nächste Anlass plant erneut.
        }
    }

    /**
     * Führt [block] in einem Empfänger aus und hält den Prozess bis zum Ende am Leben
     * (`goAsync`, höchstens [RECEIVER_TIMEOUT_MS], unter der Grenze des Systems von 10 s).
     */
    internal fun runInReceiver(receiver: BroadcastReceiver, block: suspend ReminderCoordinator.() -> Unit) {
        val pending = receiver.goAsync()
        scope.launch {
            try {
                withTimeoutOrNull(RECEIVER_TIMEOUT_MS) { safely { block() } }
            } finally {
                pending.finish()
            }
        }
    }

    companion object {
        const val DEBOUNCE_MS = 500L
        const val UPLOAD_WAIT_MS = 7_000L
        const val RECEIVER_TIMEOUT_MS = 9_000L

        /** Das Exemplar des Prozesses; `null` in Tests mit einer anderen Application. */
        fun of(context: Context): ReminderCoordinator? = (context.applicationContext as? TodoApp)?.reminders
    }
}

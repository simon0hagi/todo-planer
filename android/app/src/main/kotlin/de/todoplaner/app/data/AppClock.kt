package de.todoplaner.app.data

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime

/** Uhr und Zeitzone für die Oberfläche; in Tests austauschbar. */
interface AppClock {
    fun now(): Instant

    /** Zeitzone des Geräts (kann sich zur Laufzeit ändern). */
    fun zone(): ZoneId

    /** Heutiges Datum in [zone]; ändert sich nach Mitternacht. */
    val today: StateFlow<LocalDate>

    /** Datum neu bestimmen, z. B. wenn die App in den Vordergrund kommt. */
    fun refresh()
}

/**
 * Systemuhr. Prüft das Datum spätestens jede Minute und genau zu Mitternacht neu, weil
 * `delay` im Tiefschlaf des Geräts nicht weiterzählt; [refresh] beim Fortsetzen ergänzt das.
 */
class SystemAppClock(scope: CoroutineScope) : AppClock {
    private val todayFlow = MutableStateFlow(LocalDate.now(zone()))
    override val today: StateFlow<LocalDate> = todayFlow.asStateFlow()

    init {
        scope.launch {
            while (true) {
                val now = ZonedDateTime.now(zone())
                val midnight = now.toLocalDate().plusDays(1).atStartOfDay(zone())
                val untilMidnight = Duration.between(now, midnight).toMillis() + 50
                delay(untilMidnight.coerceIn(50, 60_000))
                refresh()
            }
        }
    }

    override fun now(): Instant = Instant.now()

    override fun zone(): ZoneId = ZoneId.systemDefault()

    override fun refresh() {
        val current = LocalDate.now(zone())
        if (todayFlow.value != current) todayFlow.value = current
    }
}

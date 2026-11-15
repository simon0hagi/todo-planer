package de.todoplaner.data.sync

import de.todoplaner.core.repo.SyncErrorCode
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Test

/** Auslöser und Wartezeiten aus docs/SYNC.md auf der Test-Uhr; der Abgleich selbst ist eine Attrappe. */
@OptIn(ExperimentalCoroutinesApi::class)
class SyncSchedulerTest {
    private class Runner(private val scope: TestScope) {
        val calls = ArrayList<Long>()
        var outcome: SyncOutcome = SyncOutcome.Success
        var durationMs = 0L
        var maxActive = 0
        private var active = 0

        suspend fun run(): SyncOutcome {
            calls += scope.currentTime
            active++
            maxActive = maxOf(maxActive, active)
            delay(durationMs)
            active--
            return outcome
        }
    }

    private fun schedulerTest(block: suspend TestScope.(SyncScheduler, Runner) -> Unit) = runTest {
        val runner = Runner(this)
        val scheduler = SyncScheduler(backgroundScope, SyncTiming()) { runner.run() }
        block(scheduler, runner)
    }

    private fun failed(code: SyncErrorCode) = SyncOutcome.Failed(code)

    @Test
    fun `requestNow gleicht sofort ab, genau einmal`() = schedulerTest { scheduler, runner ->
        scheduler.requestNow()
        runCurrent()
        assertEquals(listOf(0L), runner.calls)
        advanceTimeBy(3_600_000)
        assertEquals(listOf(0L), runner.calls)
    }

    @Test
    fun `lokale Aenderungen werden 2 s gesammelt`() = schedulerTest { scheduler, runner ->
        scheduler.onLocalChange()
        advanceTimeBy(500)
        scheduler.onLocalChange()
        advanceTimeBy(1_000)
        scheduler.onLocalChange()
        advanceTimeBy(499)
        assertEquals(emptyList<Long>(), runner.calls)
        advanceTimeBy(2)
        assertEquals("2 s nach der ersten Änderung", listOf(2_000L), runner.calls)
        advanceTimeBy(10_000)
        assertEquals(listOf(2_000L), runner.calls)
        // Die nächste Änderung beginnt eine neue Sammelzeit.
        scheduler.onLocalChange()
        advanceTimeBy(2_001)
        assertEquals(listOf(2_000L, 14_001L), runner.calls)
    }

    @Test
    fun `nach voruebergehenden Fehlern wachsen die Wartezeiten - 5 s, 15 s, 60 s, dann 5 min`() {
        for (code in listOf(SyncErrorCode.NETWORK, SyncErrorCode.BUSY, SyncErrorCode.SERVER)) {
            schedulerTest { scheduler, runner ->
                runner.outcome = failed(code)
                scheduler.requestNow()
                advanceTimeBy(700_000)
                assertEquals(code.name, listOf(0L, 5_000, 20_000, 80_000, 380_000, 680_000), runner.calls)
            }
        }
    }

    @Test
    fun `ein Erfolg setzt die Wartezeit zurueck`() = schedulerTest { scheduler, runner ->
        runner.outcome = failed(SyncErrorCode.NETWORK)
        scheduler.requestNow()
        advanceTimeBy(19_999) // Versuche bei 0 und 5 s; der nächste wäre bei 20 s
        assertEquals(listOf(0L, 5_000), runner.calls)
        runner.outcome = SyncOutcome.Success
        advanceTimeBy(2)
        assertEquals(listOf(0L, 5_000, 20_000), runner.calls)
        advanceTimeBy(3_600_000)
        assertEquals("nach Erfolg keine weiteren Versuche", 3, runner.calls.size)

        runner.outcome = failed(SyncErrorCode.NETWORK)
        val start = currentTime
        scheduler.requestNow()
        advanceTimeBy(5_001)
        assertEquals("wieder mit 5 s", listOf(start, start + 5_000), runner.calls.drop(3))
    }

    @Test
    fun `Fehler, die Wiederholen nicht behebt, werden nicht selbsttaetig wiederholt`() {
        val outcomes = listOf(
            failed(SyncErrorCode.AUTH), failed(SyncErrorCode.VERSION), failed(SyncErrorCode.BAD_REQUEST), SyncOutcome.Halted,
        )
        for (outcome in outcomes) {
            schedulerTest { scheduler, runner ->
                runner.outcome = outcome
                scheduler.onForeground() // auch der 30-s-Takt und „Netz wieder da“ ruhen dann
                advanceTimeBy(3_600_000)
                scheduler.onNetworkAvailable()
                advanceTimeBy(3_600_000)
                assertEquals(outcome.toString(), listOf(0L), runner.calls)

                // Ausdrücklicher Wunsch der Oberfläche und neue lokale Änderungen versuchen es je einmal.
                scheduler.requestNow()
                runCurrent()
                assertEquals(2, runner.calls.size)
                scheduler.onLocalChange()
                advanceTimeBy(3_600_000)
                assertEquals(3, runner.calls.size)
            }
        }
    }

    @Test
    fun `nicht gekoppelt - kein Wiederholen`() = schedulerTest { scheduler, runner ->
        runner.outcome = SyncOutcome.Unpaired
        scheduler.requestNow()
        advanceTimeBy(3_600_000)
        assertEquals(listOf(0L), runner.calls)
    }

    @Test
    fun `im Vordergrund sofort und dann alle 30 s, im Hintergrund nicht`() = schedulerTest { scheduler, runner ->
        advanceTimeBy(100_000)
        assertEquals(emptyList<Long>(), runner.calls)
        scheduler.onForeground()
        advanceTimeBy(95_000)
        assertEquals(listOf(100_000L, 130_000, 160_000, 190_000), runner.calls)
        scheduler.onBackground()
        advanceTimeBy(600_000)
        assertEquals(4, runner.calls.size)
        // Erneut in den Vordergrund: sofort, der Takt beginnt neu.
        scheduler.onForeground()
        scheduler.onForeground() // doppelte Meldung startet keinen zweiten Takt
        advanceTimeBy(30_001)
        assertEquals(listOf(795_000L, 825_000), runner.calls.drop(4))
    }

    @Test
    fun `waehrend der Wartezeit loesen Takt und lokale Aenderungen nichts aus, Netz-wieder-da schon`() =
        schedulerTest { scheduler, runner ->
            runner.outcome = failed(SyncErrorCode.NETWORK)
            scheduler.onForeground()
            advanceTimeBy(25_000) // Versuche bei 0, 5 s, 20 s; nächster bei 80 s
            assertEquals(listOf(0L, 5_000, 20_000), runner.calls)
            scheduler.onLocalChange()
            advanceTimeBy(40_000) // 30-s- und 60-s-Takt fallen in die Wartezeit
            assertEquals(listOf(0L, 5_000, 20_000), runner.calls)

            scheduler.onNetworkAvailable() // bei 65 s
            runCurrent()
            assertEquals(listOf(0L, 5_000, 20_000, 65_000), runner.calls)
            // Auch dieser Versuch scheitert: Die Wartezeit wächst weiter (4. Fehler → 5 min).
            advanceTimeBy(299_999)
            assertEquals(4, runner.calls.size)
            advanceTimeBy(2)
            assertEquals(365_000L, runner.calls.last())
        }

    @Test
    fun `nie zwei Abgleiche gleichzeitig - Ausloeser waehrend eines Laufs fuehren zu genau einem weiteren`() =
        schedulerTest { scheduler, runner ->
            runner.durationMs = 10_000
            scheduler.requestNow()
            advanceTimeBy(1_000)
            scheduler.requestNow()
            scheduler.onForeground()
            scheduler.onNetworkAvailable()
            advanceTimeBy(1_000)
            scheduler.requestNow()
            scheduler.onBackground()
            advanceTimeBy(100_000)
            assertEquals(listOf(0L, 10_000), runner.calls)
            assertEquals(1, runner.maxActive)
        }
}

package de.todoplaner.data.sync

import de.todoplaner.core.repo.Pairing
import de.todoplaner.core.repo.SyncErrorCode
import de.todoplaner.core.repo.SyncState
import de.todoplaner.data.EchoTransport
import de.todoplaner.data.T0
import de.todoplaner.data.TEST_KEY
import de.todoplaner.data.TestDevice
import de.todoplaner.data.task
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.cancel
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import java.util.concurrent.atomic.AtomicInteger

/** Ein Abgleich gegen gestellte Antworten: Fehler, Nebenläufigkeit, Änderungen währenddessen. */
@RunWith(RobolectricTestRunner::class)
class SyncEngineTest {
    private val scope = CoroutineScope(Dispatchers.Unconfined)
    private val devices = ArrayList<TestDevice>()

    @After
    fun tearDown() {
        scope.cancel()
        devices.forEach { it.db.close() }
    }

    private fun test(block: suspend () -> Unit) = runBlocking { withTimeout(60_000) { block() } }

    private suspend fun device(transport: SyncTransport): TestDevice {
        val d = TestDevice(transport, scope).also { devices += it }
        d.pairingStore.value = Pairing("https://server.test/exec", TEST_KEY)
        d.graph.load()
        return d
    }

    @Test
    fun `nie zwei Abgleiche gleichzeitig, egal wie viele angestossen werden`() = test {
        val echo = EchoTransport()
        val active = AtomicInteger()
        val maxActive = AtomicInteger()
        val d = device { url, body ->
            maxActive.accumulateAndGet(active.incrementAndGet(), ::maxOf)
            delay(20)
            echo.post(url, body).also { active.decrementAndGet() }
        }
        d.repository.write((1..5).map { task("t$it") })
        val outcomes = coroutineScope { (1..8).map { async(Dispatchers.Default) { d.graph.syncNow() } }.awaitAll() }
        assertTrue(outcomes.all { it == SyncOutcome.Success })
        assertEquals(1, maxActive.get())
        assertEquals(0, d.control.status.value.pendingCount)
    }

    @Test
    fun `Fehlerantworten aendern den lokalen Stand nicht und werden gemeldet`() = test {
        val cases = listOf(
            """{"ok":false,"error":"busy"}""" to SyncErrorCode.BUSY,
            """{"ok":false,"error":"server"}""" to SyncErrorCode.SERVER,
            """{"ok":false,"error":"version"}""" to SyncErrorCode.VERSION,
            """{"ok":false,"error":"bad_request"}""" to SyncErrorCode.BAD_REQUEST,
            """{"ok":false,"error":"etwas neues"}""" to SyncErrorCode.SERVER,
            // kein JSON: Fehlerseite, Anmeldeseite, leere Antwort
            "<html><body>Fehler</body></html>" to SyncErrorCode.NETWORK,
            "" to SyncErrorCode.NETWORK,
            // JSON mit unbrauchbarem Aufbau
            """{"ok":true,"epoch":"e1"}""" to SyncErrorCode.SERVER,
            "[1,2,3]" to SyncErrorCode.SERVER,
        )
        for ((answer, code) in cases) {
            val d = device { _, _ -> answer }
            d.repository.write(listOf(task("a")))
            val before = d.db.records().all()
            assertEquals(answer, SyncOutcome.Failed(code), d.graph.syncNow())
            assertEquals(before, d.db.records().all())
            assertEquals(0L, d.graph.store.meta().cursor)
            assertNull(d.graph.store.meta().epoch)
            val status = d.control.status.value
            assertEquals(SyncState.ERROR, status.state)
            assertEquals(code, status.lastError)
            assertEquals(1, status.pendingCount)
            assertNull(status.lastSyncAt)
        }
    }

    @Test
    fun `Transportfehler werden gemeldet, ein spaeterer Erfolg loescht den Fehler`() = test {
        val echo = EchoTransport()
        var failure: SyncErrorCode? = SyncErrorCode.NETWORK
        val d = device { url, body -> failure?.let { throw SyncTransportException(it) } ?: echo.post(url, body) }
        d.repository.write(listOf(task("a")))
        assertEquals(SyncOutcome.Failed(SyncErrorCode.NETWORK), d.graph.syncNow())
        failure = SyncErrorCode.SERVER
        assertEquals(SyncOutcome.Failed(SyncErrorCode.SERVER), d.graph.syncNow())
        assertEquals(SyncErrorCode.SERVER, d.control.status.value.lastError)
        failure = null
        assertEquals(SyncOutcome.Success, d.graph.syncNow())
        val status = d.control.status.value
        assertEquals(SyncState.IDLE, status.state)
        assertNull(status.lastError)
        assertEquals(d.clock.now, status.lastSyncAt)
    }

    @Test
    fun `nach auth wird nichts mehr gesendet - auch nach einem Neustart, bis neu gekoppelt ist`() = test {
        val echo = EchoTransport()
        var reject = true
        val calls = AtomicInteger()
        val transport = SyncTransport { url, body ->
            calls.incrementAndGet()
            if (reject) """{"ok":false,"error":"auth"}""" else echo.post(url, body)
        }
        val d = device(transport)
        d.repository.write(listOf(task("a")))
        assertEquals(SyncOutcome.Failed(SyncErrorCode.AUTH), d.graph.syncNow())
        assertEquals(1, calls.get())
        assertEquals(SyncOutcome.Halted, d.graph.syncNow())
        d.control.requestSync()
        assertEquals(1, calls.get())
        assertEquals(SyncState.ERROR, d.control.status.value.state)
        assertEquals(SyncErrorCode.AUTH, d.control.status.value.lastError)

        // Neustart der App: Der Halt ist gespeichert.
        val restarted = TestDevice(transport, scope, db = d.db, pairingStore = d.pairingStore)
        restarted.graph.load()
        assertEquals(SyncErrorCode.AUTH, restarted.control.status.value.lastError)
        assertEquals(SyncOutcome.Halted, restarted.graph.syncNow())
        assertEquals(1, calls.get())

        // Neue Kopplung (ping gelingt) hebt den Halt auf.
        reject = false
        restarted.control.pair("https://server.test/exec", "neuer-testschluessel")
        assertEquals(SyncOutcome.Success, restarted.graph.syncNow())
        assertEquals(0, restarted.control.status.value.pendingCount)
        assertNull(restarted.control.status.value.lastError)
    }

    @Test
    fun `Aenderung waehrend des Abgleichs bleibt dirty und geht in der naechsten Runde hinaus`() = test {
        val echo = EchoTransport()
        val d = device(echo)
        d.repository.write(listOf(task("a", "erste Fassung")))
        var first = true
        d.transport.beforeCall = {
            if (first) {
                first = false
                // Der Nutzer ändert denselben Datensatz, während die Anfrage unterwegs ist.
                d.clock.now = T0.plusSeconds(5)
                d.repository.write(listOf(task("a", "zweite Fassung")))
            }
        }
        assertEquals(SyncOutcome.Success, d.graph.syncNow())
        assertEquals(listOf(1, 1), d.transport.uploadCounts())
        assertEquals("zweite Fassung", d.repository.snapshot.value.tasks.single().title)
        assertFalse(d.db.records().all().single().dirty)
        assertEquals(0, d.control.status.value.pendingCount)
    }

    @Test
    fun `unbrauchbare Eintraege in changes werden uebergangen, der Rest wird angewendet`() = test {
        val answer = """{"ok":true,"epoch":"e1","cursor":3,"more":false,"changes":[
            42, null, {"id":5}, {"id":"x","type":"task","updatedAt":"gestern","deleted":false},
            {"id":"gut","type":"label","createdAt":"2026-01-01T00:00:00.000Z","updatedAt":"2026-01-01T00:00:00.000Z",
             "deleted":false,"name":"Arbeit","color":"blue"}]}"""
        val d = device { _, _ -> answer }
        assertEquals(SyncOutcome.Success, d.graph.syncNow())
        assertEquals(listOf("gut"), d.db.records().all().map { it.id })
        assertEquals("Arbeit", d.repository.snapshot.value.labels.single().name)
        assertEquals(3L, d.graph.store.meta().cursor)
    }

    @Test
    fun `Antwort wird verworfen, wenn sich der Stand seit dem Senden geaendert hat`() = test {
        val d = device(EchoTransport())
        d.graph.syncNow()
        val meta = d.graph.store.meta()
        val response = de.todoplaner.core.sync.SyncResponse("e1", 99, false, emptyList())
        assertNull(d.graph.store.applySync(emptyList(), response, T0, meta.cursor + 1, meta.epoch))
        assertNull(d.graph.store.applySync(emptyList(), response, T0, meta.cursor, "andere"))
        assertEquals(meta, d.graph.store.meta())
    }

    @Test
    fun `ohne Kopplung geschieht nichts`() = test {
        val calls = AtomicInteger()
        val d = TestDevice({ _, _ -> calls.incrementAndGet(); "" }, scope).also { devices += it }
        d.graph.load()
        d.repository.write(listOf(task("a")))
        assertEquals(SyncOutcome.Unpaired, d.graph.syncNow())
        assertEquals(0, calls.get())
        assertEquals(SyncState.UNPAIRED, d.control.status.value.state)
        assertEquals(1, d.control.status.value.pendingCount)
    }
}

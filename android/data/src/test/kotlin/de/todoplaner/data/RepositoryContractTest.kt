package de.todoplaner.data

import de.todoplaner.core.logic.formatInstant
import de.todoplaner.core.model.RecordRef
import de.todoplaner.core.repo.Pairing
import de.todoplaner.core.repo.SyncState
import de.todoplaner.core.sync.SyncResponse
import de.todoplaner.data.sync.SyncOutcome
import de.todoplaner.data.sync.SyncTiming
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.int
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/**
 * Vertrag von `Repository` (KDoc in core/repo/Repository.kt) gegen eine echte Room-Datenbank
 * (Robolectric, SQLite im Arbeitsspeicher).
 */
@RunWith(RobolectricTestRunner::class)
class RepositoryContractTest {
    private val scope = CoroutineScope(Dispatchers.Unconfined)
    private val server = EchoTransport()
    private val device = TestDevice(server, scope)

    @After
    fun tearDown() {
        scope.cancel()
        device.db.close()
    }

    private fun test(block: suspend () -> Unit) = runBlocking { withTimeout(60_000) { block() } }

    private suspend fun row(id: String) = device.db.records().all().single { it.id == id }

    private fun serverTask(id: String, updatedAt: String, extra: String = "") = parseJson(
        """{"type":"task","id":"$id","createdAt":"${formatInstant(T0)}","updatedAt":"$updatedAt","deleted":false,
           "title":"vom Server","description":"","priority":4,"projectId":null,"sectionId":null,"parentId":null,
           "labelIds":[],"deadlineDate":null,"deadlineTime":null,"durationMin":null,"recurrence":null,
           "completedAt":null,"sortOrder":0$extra}""",
    )

    @Test
    fun `write setzt updatedAt auf jetzt, markiert dirty und zeigt den Datensatz im snapshot`() = test {
        device.graph.load()
        device.clock.now = T0.plusSeconds(60)
        // Der vom Aufrufer mitgegebene Wert von updatedAt zählt nicht.
        device.repository.write(listOf(task("a", "Einkaufen").copy(updatedAt = T0.minusSeconds(999))))

        val stored = row("a")
        assertEquals(formatInstant(T0.plusSeconds(60)), stored.updatedAt)
        assertTrue(stored.dirty)
        assertEquals("task", stored.type)
        assertFalse(stored.deleted)
        assertEquals(stored.updatedAt, parseJson(stored.json).getValue("updatedAt").jsonPrimitive.content)

        val shown = device.repository.snapshot.value.tasks.single()
        assertEquals("Einkaufen", shown.title)
        assertEquals(T0.plusSeconds(60), shown.updatedAt)
        assertEquals(1, device.control.status.value.pendingCount)
    }

    @Test
    fun `updatedAt liegt mindestens 1 ms nach dem bisherigen Wert`() = test {
        device.graph.load()
        val t = T0.plusSeconds(60)
        device.clock.now = t
        device.repository.write(listOf(task("a")))
        // Uhr steht: +1 ms
        device.repository.write(listOf(task("a", "zweite Fassung")))
        assertEquals(formatInstant(t.plusMillis(1)), row("a").updatedAt)
        // Uhr geht zurück: wieder +1 ms auf den bisherigen Wert
        device.clock.now = t.minusSeconds(30)
        device.repository.write(listOf(task("a", "dritte Fassung")))
        assertEquals(formatInstant(t.plusMillis(2)), row("a").updatedAt)
        // Uhr geht normal weiter: jetzt
        device.clock.now = t.plusSeconds(5)
        device.repository.write(listOf(task("a", "vierte Fassung")))
        assertEquals(formatInstant(t.plusSeconds(5)), row("a").updatedAt)
        assertEquals(t.plusSeconds(5), device.repository.snapshot.value.tasks.single().updatedAt)
    }

    @Test
    fun `updatedAt liegt auch nach einer Serverfassung aus der Zukunft dahinter`() = test {
        device.graph.load()
        val future = T0.plusSeconds(120)
        device.graph.store.applySync(
            emptyList(),
            SyncResponse("e1", 1, false, listOf(serverTask("a", formatInstant(future)))),
            T0, 0, null,
        )
        device.clock.now = T0
        device.repository.write(listOf(device.repository.snapshot.value.tasks.single().copy(title = "lokal")))
        assertEquals(formatInstant(future.plusMillis(1)), row("a").updatedAt)
    }

    @Test
    fun `derselbe Datensatz zweimal in einem Aufruf bekommt zwei aufeinanderfolgende Zeiten`() = test {
        device.graph.load()
        device.repository.write(listOf(task("a", "eins"), task("a", "zwei")))
        assertEquals(formatInstant(T0.plusMillis(1)), row("a").updatedAt)
        assertEquals("zwei", device.repository.snapshot.value.tasks.single().title)
    }

    @Test
    fun `write ist atomar - ein unzulaessiger Datensatz verhindert alle`() = test {
        device.graph.load()
        device.repository.write(listOf(task("vorher")))
        val before = device.repository.snapshot.value

        val invalid = listOf(
            task("b", title = ""), // Schema: Titel 1–500 Zeichen
            task("x".repeat(65)), // der Server nimmt ids nur bis 64 Zeichen an
            task("c").copy(description = "😀".repeat(10_000)), // gültig nach Schema, aber über 32 KiB
        )
        for (bad in invalid) {
            assertThrows(IllegalArgumentException::class.java) {
                runBlocking { device.repository.write(listOf(task("a"), bad, task("z"))) }
            }
            assertEquals(listOf("vorher"), device.db.records().all().map { it.id })
            assertEquals(before, device.repository.snapshot.value)
            assertEquals(1, device.control.status.value.pendingCount)
        }
    }

    @Test
    fun `mehrere Datensaetze werden zusammen gespeichert und leere Liste tut nichts`() = test {
        device.graph.load()
        device.repository.write(emptyList())
        assertEquals(0, device.db.records().all().size)
        device.repository.write((1..50).map { task("t$it") })
        assertEquals(50, device.db.records().all().size)
        assertEquals(50, device.repository.snapshot.value.tasks.size)
        assertEquals(50, device.control.status.value.pendingCount)
    }

    @Test
    fun `unbekannte Felder ueberstehen den Rundlauf Server - lokal - Aenderung - Server`() = test {
        device.pairingStore.value = Pairing("http://server.test/", TEST_KEY)
        device.graph.load()
        // Server → lokal: Datensatz mit Feldern, die diese App nicht kennt (auch verschachtelt).
        val fromServer = parseJson(
            """{"type":"task","id":"a","createdAt":"${formatInstant(T0)}","updatedAt":"${formatInstant(T0)}","deleted":false,
               "title":"vom Server","description":"","priority":2,"projectId":null,"sectionId":null,"parentId":null,
               "labelIds":[],"deadlineDate":"2026-12-01","deadlineTime":null,"durationMin":null,
               "recurrence":{"freq":"weekly","interval":1,"weekdays":[1],"monthDay":null,"basis":"deadline","ausnahmen":["2026-12-24"]},
               "completedAt":null,"sortOrder":1024,"zukunft":7,"anhang":{"tief":[1,2,{"x":null}]}}""",
        )
        device.graph.store.applySync(emptyList(), SyncResponse("e1", 1, false, listOf(fromServer)), T0, 0, null)
        assertEquals(fromServer, device.rawRecords().getValue("a"))
        assertFalse(row("a").dirty)

        // lokal → Änderung über die Oberfläche (kennt nur die bekannten Felder)
        val shown = device.repository.snapshot.value.tasks.single()
        device.clock.now = T0.plusSeconds(10)
        device.repository.write(listOf(shown.copy(title = "geändert", priority = 1)))

        // → Server
        assertEquals(SyncOutcome.Success, device.graph.syncNow())
        val uploaded = server.requests.last().getValue("changes").jsonArray.single().jsonObject
        assertEquals("geändert", uploaded.getValue("title").jsonPrimitive.content)
        assertEquals(1, uploaded.getValue("priority").jsonPrimitive.int)
        assertEquals(7, uploaded.getValue("zukunft").jsonPrimitive.int)
        assertEquals(fromServer.getValue("anhang"), uploaded.getValue("anhang"))
        assertEquals(
            fromServer.getValue("recurrence").jsonObject.getValue("ausnahmen"),
            uploaded.getValue("recurrence").jsonObject.getValue("ausnahmen"),
        )
        assertEquals(formatInstant(T0.plusSeconds(10)), uploaded.getValue("updatedAt").jsonPrimitive.content)
        // nach der Bestätigung liegt dieselbe Fassung lokal, nicht mehr dirty
        assertEquals(uploaded, device.rawRecords().getValue("a"))
        assertFalse(row("a").dirty)
    }

    @Test
    fun `Grabstein ersetzt die Rohfassung samt unbekannter Felder und verschwindet aus dem snapshot (AP20)`() = test {
        device.graph.load()
        val fromServer = parseJson(
            """{"type":"task","id":"a","createdAt":"${formatInstant(T0)}","updatedAt":"${formatInstant(T0)}","deleted":true,
               "deletedWith":"a","title":"geheim","description":"","priority":2,"projectId":null,"sectionId":null,"parentId":null,
               "labelIds":[],"deadlineDate":null,"deadlineTime":null,"durationMin":null,"recurrence":null,
               "completedAt":null,"sortOrder":1024,"zukunft":7}""",
        )
        device.graph.store.applySync(emptyList(), SyncResponse("e1", 1, false, listOf(fromServer)), T0, 0, null)
        device.clock.now = T0.plusSeconds(60)
        device.repository.write(listOf(task("b", deleted = true), task("c")))
        assertEquals(setOf("a", "b", "c"), device.repository.snapshot.value.tasks.map { it.id }.toSet())

        device.clock.now = T0.plusSeconds(120)
        device.repository.writeTombstones(
            listOf(RecordRef("task", "a"), RecordRef("task", "b"), RecordRef("task", "unbekannt")),
        )
        assertEquals(
            parseJson(
                """{"type":"task","id":"a","createdAt":"${formatInstant(T0)}","updatedAt":"${formatInstant(T0.plusSeconds(120))}","deleted":true}""",
            ),
            device.rawRecords().getValue("a"),
        )
        assertEquals(setOf("type", "id", "createdAt", "updatedAt", "deleted"), device.rawRecords().getValue("b").keys)
        assertFalse("unbekannt" in device.rawRecords())
        assertTrue(row("a").dirty)
        assertTrue(row("a").deleted)
        assertEquals(listOf("c"), device.repository.snapshot.value.tasks.map { it.id })
        assertEquals(3, device.control.status.value.pendingCount)

        // Nicht Gelöschtes wird nie zum Grabstein; dann wird gar nichts geschrieben.
        assertThrows(IllegalArgumentException::class.java) {
            runBlocking { device.repository.writeTombstones(listOf(RecordRef("task", "c"))) }
        }
        assertEquals(listOf("c"), device.repository.snapshot.value.tasks.map { it.id })

        // Neustart: Grabsteine bleiben ungültig und unsichtbar.
        val again = TestDevice(server, scope, db = device.db)
        again.graph.load()
        assertEquals(listOf("c"), again.repository.snapshot.value.tasks.map { it.id })
    }

    @Test
    fun `ungueltige Datensaetze und unbekannte Arten werden gespeichert, aber nicht angezeigt`() = test {
        device.pairingStore.value = Pairing("http://server.test/", TEST_KEY)
        device.graph.load()
        val unknownType = parseJson(
            """{"type":"kommtNoch","id":"x","updatedAt":"${formatInstant(T0)}","deleted":false,"inhalt":{"tief":[1,2,3]}}""",
        )
        val invalidTask = parseJson(
            """{"type":"task","id":"kaputt","updatedAt":"${formatInstant(T0)}","deleted":false,"title":42}""",
        )
        val good = serverTask("gut", formatInstant(T0))
        device.graph.store.applySync(
            emptyList(),
            SyncResponse("e1", 3, false, listOf(unknownType, invalidTask, good)),
            T0, 0, null,
        )
        assertEquals(setOf("x", "kaputt", "gut"), device.rawRecords().keys)
        assertEquals(unknownType, device.rawRecords().getValue("x"))
        assertEquals(invalidTask, device.rawRecords().getValue("kaputt"))
        assertEquals(listOf("gut"), device.repository.snapshot.value.tasks.map { it.id })

        // Weiterreichen: Nach einem Serverwechsel (neue epoch) werden sie unverändert hochgeladen.
        server.epoch = "e2"
        assertEquals(SyncOutcome.Success, device.graph.syncNow())
        val uploaded = server.requests.last().getValue("changes").jsonArray.map { it.jsonObject }.associateBy {
            it.getValue("id").jsonPrimitive.content
        }
        assertEquals(unknownType, uploaded.getValue("x"))
        assertEquals(invalidTask, uploaded.getValue("kaputt"))
        assertEquals(listOf("gut"), device.repository.snapshot.value.tasks.map { it.id })
    }

    @Test
    fun `Bestand, Markierungen und Meta-Werte ueberstehen einen Neustart`() = test {
        device.pairingStore.value = Pairing("http://server.test/", TEST_KEY)
        device.graph.load()
        device.repository.write(listOf(task("a"), task("b")))
        assertEquals(SyncOutcome.Success, device.graph.syncNow())
        device.clock.advance(1000)
        device.repository.write(listOf(task("c"), task("a", deleted = true)))
        val meta = device.graph.store.meta()
        assertEquals("e1", meta.epoch)
        assertTrue(meta.cursor > 0)
        assertNotNull(meta.lastSyncAt)

        // „Neustart“: neue Objekte über derselben Datenbank und derselben Ablage
        val restarted = TestDevice(server, scope, db = device.db, pairingStore = device.pairingStore)
        assertEquals(0, restarted.repository.snapshot.value.tasks.size)
        assertEquals(SyncState.UNPAIRED, restarted.control.status.value.state)
        restarted.graph.load()
        assertEquals(device.repository.snapshot.value, restarted.repository.snapshot.value)
        assertEquals(setOf("a", "b", "c"), restarted.repository.snapshot.value.tasks.map { it.id }.toSet())
        assertTrue(restarted.repository.snapshot.value.tasks.single { it.id == "a" }.deleted)
        assertEquals(meta, restarted.graph.store.meta())
        val status = restarted.control.status.value
        assertEquals(SyncState.IDLE, status.state)
        assertEquals(2, status.pendingCount)
        assertEquals(meta.lastSyncAt, status.lastSyncAt)
    }

    @Test
    fun `write stoesst den Abgleich an`() = test {
        val quick = TestDevice(server, scope, timing = SyncTiming(changeDelayMs = 50))
        quick.pairingStore.value = Pairing("http://server.test/", TEST_KEY)
        quick.graph.load()
        quick.repository.write(listOf(task("a")))
        assertEquals(1, quick.control.status.value.pendingCount)
        val done = quick.control.status.first { it.pendingCount == 0 && it.state == SyncState.IDLE }
        assertNotNull(done.lastSyncAt)
        assertEquals("a", server.requests.last().getValue("changes").jsonArray.single().jsonObject.getValue("id").jsonPrimitive.content)
        quick.db.close()
    }

    @Test
    fun `die deviceId wird einmal erzeugt und bleibt`() = test {
        device.graph.load()
        val id = device.graph.store.meta().deviceId
        assertEquals(36, id.length)
        val restarted = TestDevice(server, scope, db = device.db)
        restarted.graph.load()
        assertEquals(id, restarted.graph.store.meta().deviceId)
    }

}

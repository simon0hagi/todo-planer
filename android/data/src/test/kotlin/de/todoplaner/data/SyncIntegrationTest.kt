package de.todoplaner.data

import de.todoplaner.core.logic.deleteCascade
import de.todoplaner.core.logic.deletionGroup
import de.todoplaner.core.logic.encodeRecord
import de.todoplaner.core.logic.formatInstant
import de.todoplaner.core.logic.restoreCascade
import de.todoplaner.core.model.Reminder
import de.todoplaner.core.model.ReminderKind
import de.todoplaner.core.repo.PairResult
import de.todoplaner.core.repo.Pairing
import de.todoplaner.core.repo.SyncErrorCode
import de.todoplaner.core.repo.SyncState
import de.todoplaner.core.sync.utf8Length
import de.todoplaner.data.sync.HttpSyncTransport
import de.todoplaner.data.sync.SyncOutcome
import de.todoplaner.data.sync.SyncTiming
import de.todoplaner.data.sync.UploadLimits
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import java.io.File
import java.net.ServerSocket
import java.nio.file.Files
import java.time.Instant
import java.time.temporal.ChronoUnit
import java.util.concurrent.CopyOnWriteArrayList

/**
 * Abgleich gegen den echten Testserver (`node server/dev/server.js` als Kindprozess) mit
 * simulierten Geräten: je Gerät eine eigene Room-Datenbank, eigene Uhr, eigene Schlüsselablage.
 * HTTP geht über den echten [HttpSyncTransport].
 */
@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
class SyncIntegrationTest {
    private val scope = CoroutineScope(Dispatchers.Unconfined)
    private val devices = ArrayList<TestDevice>()
    private lateinit var server: TestServer

    @Before
    fun startServer() {
        server = TestServer.start()
    }

    @After
    fun tearDown() {
        scope.cancel()
        server.stop()
        devices.forEach { it.db.close() }
    }

    private fun test(block: suspend () -> Unit) = runBlocking { withTimeout(120_000) { block() } }

    private fun newDevice(timing: SyncTiming = QUIET_TIMING, limits: UploadLimits = UploadLimits()): TestDevice =
        TestDevice(HttpSyncTransport(Dispatchers.IO, connectTimeoutMs = 2_000, readTimeoutMs = 20_000), scope, timing, limits)
            .also { devices += it }

    /** Wartet, bis der von `pair`/`requestSync` angestoßene Abgleich fertig ist. */
    private suspend fun TestDevice.settle() = control.status.first { it.state != SyncState.SYNCING }

    private suspend fun pairedDevice(timing: SyncTiming = QUIET_TIMING, limits: UploadLimits = UploadLimits()): TestDevice {
        val device = newDevice(timing, limits)
        device.graph.load()
        assertEquals(PairResult.Ok, device.control.pair(server.url, TEST_KEY))
        device.settle()
        return device
    }

    private suspend fun TestDevice.sync() = assertEquals(SyncOutcome.Success, graph.syncNow())

    private fun TestDevice.titles(): Map<String, String> = repository.snapshot.value.tasks.associate { it.id to it.title }

    // ------------------------------------------------------------------------------------------
    // Kopplung

    @Test
    fun `Kopplung prueft per ping, speichert und gleicht ab`() = test {
        val a = newDevice()
        a.graph.load()
        assertEquals(SyncState.UNPAIRED, a.control.status.value.state)
        assertNull(a.control.pairing())

        // Adresse und Schlüssel mit Leerraum, wie beim Einfügen aus der Zwischenablage
        assertEquals(PairResult.Ok, a.control.pair("  ${server.url} ", " $TEST_KEY\n"))
        assertEquals(Pairing(server.url, TEST_KEY), a.control.pairing())
        val status = a.settle()
        assertEquals(SyncState.IDLE, status.state)
        assertNotNull(status.lastSyncAt)
        assertNull(status.lastError)
        // Der Schlüssel steht nie in der Adresse.
        assertTrue(a.transport.urls.all { it == server.url })
    }

    @Test
    fun `Kopplung mit falschem Schluessel scheitert mit AUTH und speichert nichts`() = test {
        val a = newDevice()
        a.graph.load()
        assertEquals(PairResult.Failed(SyncErrorCode.AUTH), a.control.pair(server.url, OTHER_TEST_KEY))
        assertNull(a.control.pairing())
        assertEquals(SyncState.UNPAIRED, a.control.status.value.state)
        assertEquals(SyncOutcome.Unpaired, a.graph.syncNow())
        assertEquals("nur der ping ging hinaus", 1, a.transport.bodies.size)
    }

    @Test
    fun `Kopplung mit unbrauchbarer Adresse oder leerem Schluessel sendet nichts`() = test {
        val a = newDevice()
        a.graph.load()
        val unusable = listOf(
            "", "kein url", "ftp://example.test/x", "https://nutzer:pw@example.test/", "https:///pfad",
            "https://example.test/exec#teil",
            // unverschlüsselt nur zum lokalen Testserver
            "http://example.test/exec", "http://192.168.1.20:8787/",
        )
        for (url in unusable) {
            assertEquals(url, PairResult.Failed(SyncErrorCode.NETWORK), a.control.pair(url, TEST_KEY))
        }
        assertEquals(PairResult.Failed(SyncErrorCode.AUTH), a.control.pair(server.url, "   "))
        assertEquals(PairResult.Failed(SyncErrorCode.AUTH), a.control.pair(server.url, "k".repeat(513)))
        assertEquals(0, a.transport.bodies.size)
        assertNull(a.control.pairing())
    }

    @Test
    fun `Kopplung an nicht erreichbare Adresse scheitert mit NETWORK`() = test {
        val closedPort = ServerSocket(0).use { it.localPort }
        val a = newDevice()
        a.graph.load()
        assertEquals(PairResult.Failed(SyncErrorCode.NETWORK), a.control.pair("http://127.0.0.1:$closedPort/", TEST_KEY))
        assertNull(a.control.pairing())
    }

    @Test
    fun `scheitert die Ablage des Schluessels, gilt das Geraet nicht als gekoppelt`() = test {
        val a = newDevice()
        a.graph.load()
        a.pairingStore.failOnSave = true
        assertEquals(PairResult.Failed(SyncErrorCode.SERVER), a.control.pair(server.url, TEST_KEY))
        assertNull(a.control.pairing())
        assertEquals(SyncState.UNPAIRED, a.control.status.value.state)
    }

    @Test
    fun `unpair behaelt die lokalen Daten und haelt den Abgleich an`() = test {
        val a = pairedDevice()
        a.repository.write(listOf(task("a1")))
        a.sync()
        a.repository.write(listOf(task("a2")))

        a.control.unpair()
        assertNull(a.control.pairing())
        assertEquals(SyncState.UNPAIRED, a.control.status.value.state)
        assertEquals(setOf("a1", "a2"), a.titles().keys)
        assertEquals(1, a.control.status.value.pendingCount)
        val requests = a.transport.bodies.size
        assertEquals(SyncOutcome.Unpaired, a.graph.syncNow())
        assertEquals(requests, a.transport.bodies.size)

        // Erneut mit demselben Server gekoppelt: Es geht dort weiter, wo es aufgehört hat.
        val cursor = a.graph.store.meta().cursor
        assertEquals(PairResult.Ok, a.control.pair(server.url, TEST_KEY))
        a.settle()
        a.sync()
        assertEquals(0, a.control.status.value.pendingCount)
        assertTrue(a.graph.store.meta().cursor > cursor)
        val b = pairedDevice()
        b.sync()
        assertEquals(setOf("a1", "a2"), b.titles().keys)
    }

    // ------------------------------------------------------------------------------------------
    // Szenarien mit zwei Geräten

    @Test
    fun `Aenderung offline wird spaeter hochgeladen`() = test {
        val a = pairedDevice()
        val b = pairedDevice()

        a.transport.online = false
        a.repository.write(listOf(task("t1", "offline angelegt")))
        assertEquals(1, a.control.status.value.pendingCount)
        assertEquals(SyncOutcome.Failed(SyncErrorCode.NETWORK), a.graph.syncNow())
        var status = a.control.status.value
        assertEquals(SyncState.ERROR, status.state)
        assertEquals(SyncErrorCode.NETWORK, status.lastError)
        assertEquals(1, status.pendingCount)
        // Die Oberfläche zeigt die Änderung sofort, auch ohne Netz.
        assertEquals(mapOf("t1" to "offline angelegt"), a.titles())
        b.sync()
        assertEquals(emptyMap<String, String>(), b.titles())

        a.transport.online = true
        a.sync()
        status = a.control.status.value
        assertEquals(SyncState.IDLE, status.state)
        assertNull(status.lastError)
        assertEquals(0, status.pendingCount)

        b.sync()
        assertEquals(mapOf("t1" to "offline angelegt"), b.titles())
        assertEquals(a.rawRecords(), b.rawRecords())
    }

    private suspend fun conflictSetup(): Pair<TestDevice, TestDevice> {
        val a = pairedDevice()
        val b = pairedDevice()
        a.repository.write(listOf(task("t", "Ausgangsfassung")))
        a.sync()
        b.sync()
        assertEquals(mapOf("t" to "Ausgangsfassung"), b.titles())
        // Beide ändern denselben Datensatz, ohne voneinander zu wissen; B ändert später.
        a.clock.now = T0.plusSeconds(10)
        a.repository.write(listOf(a.repository.snapshot.value.tasks.single().copy(title = "von A (älter)")))
        b.clock.now = T0.plusSeconds(20)
        b.repository.write(listOf(b.repository.snapshot.value.tasks.single().copy(title = "von B (jünger)")))
        return a to b
    }

    private suspend fun assertBothEndWithYounger(a: TestDevice, b: TestDevice) {
        assertEquals(mapOf("t" to "von B (jünger)"), a.titles())
        assertEquals(mapOf("t" to "von B (jünger)"), b.titles())
        assertEquals(a.rawRecords(), b.rawRecords())
        assertEquals(0, a.control.status.value.pendingCount)
        assertEquals(0, b.control.status.value.pendingCount)
        assertFalse(a.db.records().all().single().dirty)
    }

    @Test
    fun `gleichzeitige Aenderung - aeltere wird zuerst hochgeladen, juengere gewinnt`() = test {
        val (a, b) = conflictSetup()
        a.sync()
        b.sync()
        a.sync()
        assertBothEndWithYounger(a, b)
    }

    @Test
    fun `gleichzeitige Aenderung - juengere liegt schon am Server, aelterer Upload wird abgelehnt`() = test {
        val (a, b) = conflictSetup()
        b.sync()
        // A lädt die ältere Fassung hoch, der Server lehnt ab und liefert den Gewinner mit.
        a.sync()
        assertBothEndWithYounger(a, b)
        b.sync()
        assertBothEndWithYounger(a, b)
    }

    @Test
    fun `Papierkorb - loeschen, wiederherstellen, endgueltig loeschen ueber zwei Geraete (AP20)`() = test {
        val a = pairedDevice()
        val b = pairedDevice()
        val reminder = Reminder(
            id = "r1", createdAt = T0, updatedAt = T0, taskId = "sub", kind = ReminderKind.ABSOLUTE,
            at = T0.plusSeconds(86_400),
        )
        a.repository.write(listOf(task("t1"), task("sub").copy(parentId = "t1"), task("allein"), reminder))
        a.sync()
        b.sync()
        fun TestDevice.stripped() = repository.snapshot.value.let { s -> (s.tasks + s.reminders) }
            .map { encodeRecord(it).filterKeys { k -> k != "updatedAt" } }
            .sortedBy { it.getValue("id").toString() }
        val before = a.stripped()

        a.clock.advance(1_000)
        a.repository.write(deleteCascade(a.repository.snapshot.value, "allein"))
        a.clock.advance(1_000)
        a.repository.write(deleteCascade(a.repository.snapshot.value, "t1"))
        a.sync()
        b.sync()
        assertEquals("t1", b.repository.snapshot.value.tasks.single { it.id == "sub" }.deletedWith)

        b.clock.advance(5_000)
        b.repository.write(restoreCascade(b.repository.snapshot.value, "t1"))
        b.sync()
        a.sync()
        val restored = a.stripped()
        assertEquals(before.filter { it["id"].toString() != "\"allein\"" }, restored.filter { it["id"].toString() != "\"allein\"" })
        assertEquals("allein", a.repository.snapshot.value.tasks.single { it.id == "allein" }.deletedWith)
        assertEquals(restored, b.stripped())

        a.clock.advance(1_000)
        a.repository.writeTombstones(deletionGroup(a.repository.snapshot.value, "allein"))
        assertNull(a.repository.snapshot.value.tasks.firstOrNull { it.id == "allein" })
        a.sync()
        b.sync()
        assertNull(b.repository.snapshot.value.tasks.firstOrNull { it.id == "allein" })
        val stone = b.rawRecords().getValue("allein")
        assertEquals(setOf("type", "id", "createdAt", "updatedAt", "deleted"), stone.keys)
        assertEquals(a.rawRecords(), b.rawRecords())
        assertEquals(0, b.control.status.value.pendingCount)
    }

    @Test
    fun `Loeschen kommt auf dem anderen Geraet an`() = test {
        val a = pairedDevice()
        val b = pairedDevice()
        a.repository.write(listOf(task("t1"), task("t2")))
        a.sync()
        b.sync()
        assertEquals(setOf("t1", "t2"), b.titles().keys)

        b.clock.advance(5_000)
        b.repository.write(listOf(b.repository.snapshot.value.tasks.single { it.id == "t1" }.copy(deleted = true)))
        b.sync()
        a.sync()

        val onA = a.repository.snapshot.value.tasks.associateBy { it.id }
        assertTrue("gelöscht = markiert, nicht entfernt", onA.getValue("t1").deleted)
        assertFalse(onA.getValue("t2").deleted)
        assertTrue(a.db.records().all().single { it.id == "t1" }.deleted)
        assertEquals(a.rawRecords(), b.rawRecords())
    }

    @Test
    fun `mehr als 500 Datensaetze - Upload in Teilen zu 200, Abholen in Seiten mit more`() = test {
        val a = pairedDevice()
        val b = pairedDevice()
        val total = 1203
        a.repository.write((1..total).map { task("t%04d".format(it), "Aufgabe $it") })
        assertEquals(total, a.control.status.value.pendingCount)

        val aBefore = a.transport.uploadCounts().size
        a.sync()
        val uploads = a.transport.uploadCounts().drop(aBefore)
        assertEquals(listOf(200, 200, 200, 200, 200, 200, 3), uploads)
        assertEquals(0, a.control.status.value.pendingCount)

        val bBefore = b.transport.uploadCounts().size
        b.sync()
        assertEquals("drei Seiten: 500 + 500 + 203", 3, b.transport.uploadCounts().size - bBefore)
        assertEquals(total, b.repository.snapshot.value.tasks.size)
        assertEquals(a.rawRecords(), b.rawRecords())
        assertEquals(a.graph.store.meta().cursor, b.graph.store.meta().cursor)
    }

    @Test
    fun `Upload bleibt unter dem Limit fuer den Rumpf`() = test {
        val maxBody = 20_000
        val a = pairedDevice(limits = UploadLimits(maxBodyBytes = maxBody))
        val b = pairedDevice()
        a.repository.write((1..40).map { task("t%02d".format(it)).copy(description = "ä".repeat(600)) })
        val before = a.transport.bodies.size
        a.sync()
        val bodies = a.transport.bodies.drop(before)
        assertTrue("mehrere Teile erwartet, waren ${bodies.size}", bodies.size > 2)
        assertTrue(bodies.all { utf8Length(it) < maxBody })
        b.sync()
        assertEquals(40, b.repository.snapshot.value.tasks.size)
        assertEquals(a.rawRecords(), b.rawRecords())
    }

    @Test
    fun `Server neu aufgesetzt - neue epoch, alles wird erneut hochgeladen`() = test {
        val a = pairedDevice()
        val b = pairedDevice()
        a.repository.write((1..5).map { task("a$it") })
        a.sync()
        b.sync()
        b.repository.write(listOf(task("b1"))) // noch nicht hochgeladen
        val oldEpoch = a.graph.store.meta().epoch
        assertTrue(a.graph.store.meta().cursor > 0)

        // Neuer, leerer Datenbestand unter derselben Adresse.
        val port = server.port
        server.stop()
        server = TestServer.restartOn(port)

        val c = pairedDevice()
        c.sync()
        assertEquals("der neue Server ist leer", 0, c.repository.snapshot.value.tasks.size)

        val before = a.transport.uploadCounts().size
        a.sync()
        assertEquals("erst die verworfene Antwort, dann alles erneut", listOf(0, 5), a.transport.uploadCounts().drop(before))
        assertNotEquals(oldEpoch, a.graph.store.meta().epoch)
        assertEquals(0, a.control.status.value.pendingCount)
        assertEquals(SyncState.IDLE, a.control.status.value.state)

        c.sync()
        assertEquals((1..5).map { "a$it" }.toSet(), c.titles().keys)

        b.sync()
        a.sync()
        c.sync()
        val all = (1..5).map { "a$it" }.toSet() + "b1"
        assertEquals(all, a.titles().keys)
        assertEquals(all, b.titles().keys)
        assertEquals(a.rawRecords(), b.rawRecords())
        assertEquals(a.rawRecords(), c.rawRecords())
    }

    @Test
    fun `Kopplung mit einem anderen Server setzt den Stand zurueck`() = test {
        val a = pairedDevice()
        a.repository.write(listOf(task("a1"), task("a2")))
        a.sync()
        assertEquals(0, a.control.status.value.pendingCount)

        val other = TestServer.start()
        try {
            assertEquals(PairResult.Ok, a.control.pair(other.url, TEST_KEY))
            assertEquals(Pairing(other.url, TEST_KEY), a.control.pairing())
            a.settle()
            a.sync()
            assertEquals(0, a.control.status.value.pendingCount)
            // Ein frisches Gerät am zweiten Server bekommt die Daten von A.
            val b = newDevice()
            b.graph.load()
            assertEquals(PairResult.Ok, b.control.pair(other.url, TEST_KEY))
            b.settle()
            b.sync()
            assertEquals(setOf("a1", "a2"), b.titles().keys)
        } finally {
            other.stop()
        }
    }

    // ------------------------------------------------------------------------------------------
    // Aufräumen (AP21, SYNC.md „Aufräumen“). Geräte mit falscher, 200 Tage zurückgestellter Uhr
    // schreiben Datensätze, die für den Server „alt“ sind. Aufgeräumt wird mit server/dev/purge.js
    // auf der Datendatei des gestoppten Servers, der danach mit derselben Datei neu startet.

    private val dataDirs = ArrayList<File>()

    @After
    fun removeDataDirs() {
        dataDirs.forEach { it.deleteRecursively() }
    }

    private fun dataFile(): File {
        val dir = Files.createTempDirectory("todo-purge-android-").toFile()
        dataDirs += dir
        return File(dir, "daten.json")
    }

    private fun purgeAndRestart(data: File, before: String): String {
        val port = server.port
        server.stop()
        val output = TestServer.purgeDataFile(data, before)
        server = TestServer.restartOn(port, data = data)
        return output
    }

    /** Nur die ids der Datendatei. */
    private fun storedIds(data: File): List<String> =
        parseJson(data.readText()).getValue("records").jsonArray.map { it.jsonObject.getValue("id").jsonPrimitive.content }.sorted()

    private fun TestDevice.syncBodies(): List<JsonObject> =
        transport.bodies.map(::parseJson).filter { it.getValue("action").jsonPrimitive.content == "sync" }

    private fun old(days: Long = 200): Instant = Instant.now().minus(days, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS)

    @Test
    fun `Aufraeumen - Geraet auf Stand raeumt lokal dasselbe auf, sofort und ohne Fehler`() = test {
        val data = dataFile()
        server.stop()
        server = TestServer.start(data = data)
        val a = pairedDevice()
        val long = old()
        a.clock.now = long // falsche Uhr
        a.repository.write(
            listOf(
                task("done").copy(createdAt = long, updatedAt = long, completedAt = long),
                task("del", deleted = true).copy(createdAt = long, updatedAt = long),
                task("open").copy(createdAt = long, updatedAt = long),
            ),
        )
        a.sync()
        val b = pairedDevice()
        b.sync()
        assertEquals(setOf("del", "done", "open"), b.titles().keys)

        val before = formatInstant(Instant.now().minus(100, ChronoUnit.DAYS).truncatedTo(ChronoUnit.MILLIS))
        val output = purgeAndRestart(data, before)
        assertTrue(output, output.contains("Zeilen vorher: 3, nachher: 1, entfernt: 2"))
        assertTrue(output, output.contains("purgedBefore: $before, purgedCursor: "))

        // B: purge, lokal aufräumen, sofort erneut abgleichen, alles in einem Anstoß.
        val sent = b.syncBodies().size
        b.sync()
        assertEquals(2, b.syncBodies().size - sent)
        assertEquals(setOf("open"), b.titles().keys)
        assertEquals(setOf("open"), b.rawRecords().keys)
        val status = b.control.status.value
        assertEquals(SyncState.IDLE, status.state)
        assertNull(status.lastError)
        assertEquals(0, status.pendingCount)
        assertEquals(Instant.parse(before), status.purgedBefore)
        assertEquals(before, b.syncBodies().last().getValue("purgedBefore").jsonPrimitive.content)

        a.sync()
        assertEquals(setOf("open"), a.rawRecords().keys)
        assertEquals(listOf("open"), storedIds(data))
    }

    @Test
    fun `Aufraeumen - laenger offline, Neuabgleich, eigene neuere Aenderung bleibt, Entferntes kommt nie zurueck`() = test {
        val data = dataFile()
        server.stop()
        server = TestServer.start(data = data)
        val a = pairedDevice()
        val b = pairedDevice()
        val long = old()
        a.clock.now = long
        a.repository.write(listOf(task("open").copy(createdAt = long, updatedAt = long), task("gone").copy(createdAt = long, updatedAt = long)))
        a.sync()
        b.sync()
        assertEquals(setOf("gone", "open"), b.titles().keys)

        // B geht offline. A löscht „gone“ und erledigt eine neue Aufgabe, beides „alt“.
        b.transport.online = false
        a.clock.advance(1_000)
        val gone = a.repository.snapshot.value.tasks.single { it.id == "gone" }
        a.repository.write(
            listOf(
                gone.copy(deleted = true, updatedAt = a.clock.now),
                task("done").copy(createdAt = a.clock.now, updatedAt = a.clock.now, completedAt = a.clock.now),
            ),
        )
        a.sync()

        // B offline: löscht „gone“ mit falscher (alter) Uhr, ändert „open“ mit richtiger Uhr.
        b.clock.now = long.plusSeconds(2)
        val goneOnB = b.repository.snapshot.value.tasks.single { it.id == "gone" }
        b.repository.write(listOf(goneOnB.copy(deleted = true, updatedAt = b.clock.now)))
        b.clock.now = Instant.now().truncatedTo(ChronoUnit.MILLIS)
        val openOnB = b.repository.snapshot.value.tasks.single { it.id == "open" }
        b.repository.write(listOf(openOnB.copy(title = "offline geändert", updatedAt = b.clock.now)))
        assertEquals(2, b.control.status.value.pendingCount)
        val cursorB = b.graph.store.meta().cursor

        val before = formatInstant(Instant.now().minus(100, ChronoUnit.DAYS).truncatedTo(ChronoUnit.MILLIS))
        val output = purgeAndRestart(data, before)
        assertTrue(output, output.contains("Zeilen vorher: 3, nachher: 1, entfernt: 2"))
        assertEquals(listOf("open"), storedIds(data))

        // B wieder online: cursor < purgedCursor, also Neuabgleich ab 0.
        b.transport.online = true
        val sent = b.syncBodies().size
        b.sync()
        val bodies = b.syncBodies().drop(sent)
        assertEquals(cursorB, bodies.first().getValue("cursor").jsonPrimitive.long)
        assertTrue(bodies.drop(1).any { it.getValue("cursor").jsonPrimitive.long == 0L })
        assertEquals(mapOf("open" to "offline geändert"), b.titles())
        assertEquals(setOf("open"), b.rawRecords().keys)
        val status = b.control.status.value
        assertEquals(SyncState.IDLE, status.state)
        assertNull(status.lastError)
        assertEquals(0, status.pendingCount)
        assertEquals(Instant.parse(before), status.purgedBefore)
        // Die alte Löschung ging nur in der einen Anfrage mit, die der Server mit purge abgewiesen
        // hat, ohne etwas zu speichern; danach nie wieder.
        assertEquals(1, b.syncBodies().count { it.getValue("changes").jsonArray.size == 2 })
        assertTrue(bodies.drop(1).none { body -> body.getValue("changes").jsonArray.any { it.jsonObject.getValue("id").jsonPrimitive.content == "gone" } })
        assertEquals(listOf("open"), storedIds(data))

        // A (cursor = purgedCursor) räumt lokal auf und bekommt die neue Fassung.
        a.sync()
        assertEquals(mapOf("open" to "offline geändert"), a.titles())
        assertEquals(setOf("open"), a.rawRecords().keys)
        assertEquals(Instant.parse(before), a.control.status.value.purgedBefore)

        // Ein neues Gerät bekommt nur, was übrig ist.
        val c = pairedDevice()
        c.sync()
        assertEquals(mapOf("open" to "offline geändert"), c.titles())
        assertEquals(listOf("open"), storedIds(data))
    }

    // ------------------------------------------------------------------------------------------
    // Fehler

    @Test
    fun `falscher Schluessel nach der Kopplung - ERROR AUTH, kein weiteres Senden bis zur neuen Kopplung`() = test {
        // Schnelle Zeiten und Vordergrund: Jede selbsttätige Wiederholung fiele sofort auf.
        val quick = SyncTiming(changeDelayMs = 20, foregroundPeriodMs = 40, backoffMs = listOf(20))
        val a = pairedDevice(timing = quick)
        a.repository.write(listOf(task("t1")))
        a.control.status.first { it.pendingCount == 0 && it.state == SyncState.IDLE }

        // Der Server bekommt einen neuen Schlüssel (derselbe Port).
        val port = server.port
        server.stop()
        server = TestServer.restartOn(port, OTHER_TEST_KEY)

        a.graph.scheduler.onForeground()
        a.repository.write(listOf(task("t2")))
        val failed = a.control.status.first { it.lastError == SyncErrorCode.AUTH && it.state == SyncState.ERROR }
        assertEquals(1, failed.pendingCount)

        val requests = a.transport.bodies.size
        delay(600) // 15 Takte von 40 ms
        a.repository.write(listOf(task("t3")))
        a.control.requestSync()
        delay(300)
        assertEquals("nach AUTH geht nichts mehr hinaus", requests, a.transport.bodies.size)
        assertEquals(SyncOutcome.Halted, a.graph.syncNow())
        assertEquals(SyncState.ERROR, a.control.status.value.state)
        // Die Kopplung selbst bleibt gespeichert, die Oberfläche verlangt eine neue.
        assertEquals(Pairing(server.url, TEST_KEY), a.control.pairing())

        // Neu gekoppelt mit dem richtigen Schlüssel: Es geht weiter, alles wird hochgeladen.
        assertEquals(PairResult.Ok, a.control.pair(server.url, OTHER_TEST_KEY))
        val ok = a.control.status.first { it.pendingCount == 0 && it.state == SyncState.IDLE }
        assertNull(ok.lastError)
        a.graph.scheduler.onBackground()

        val b = newDevice()
        b.graph.load()
        assertEquals(PairResult.Ok, b.control.pair(server.url, OTHER_TEST_KEY))
        b.settle()
        b.sync()
        assertEquals(setOf("t1", "t2", "t3"), b.titles().keys)
    }

    @Test
    fun `Server nicht erreichbar - Wartezeiten 5 s, 15 s, 60 s, dann 5 min, danach Erfolg`() = runTest {
        val port = ServerSocket(0).use { it.localPort } // dort hört niemand
        val attempts = CopyOnWriteArrayList<Long>()
        val sixFailed = CompletableDeferred<Unit>()

        // Planer mit den echten Wartezeiten auf der Test-Uhr; Datenbank und HTTP sind echt.
        val a = TestDevice(
            HttpSyncTransport(Dispatchers.IO, connectTimeoutMs = 1_000, readTimeoutMs = 20_000),
            backgroundScope,
            timing = SyncTiming(),
        ).also { devices += it }
        a.pairingStore.value = Pairing("http://127.0.0.1:$port/", TEST_KEY)
        a.graph.load()
        a.transport.beforeCall = {
            attempts += testScheduler.currentTime
            if (attempts.size == 6) sixFailed.complete(Unit)
        }
        a.repository.write(listOf(task("t1")))
        a.control.requestSync()

        sixFailed.await()
        assertEquals(listOf(0L, 5_000, 20_000, 80_000, 380_000, 680_000), attempts.toList().take(6))
        val failed = a.control.status.first { it.state == SyncState.ERROR }
        assertEquals(SyncErrorCode.NETWORK, failed.lastError)
        assertEquals(1, failed.pendingCount)
        assertNull(failed.lastSyncAt)

        // Der Server ist wieder da: „Netz wieder da“ gleicht sofort ab, ohne die Wartezeit abzusitzen.
        val revived = withContext(Dispatchers.IO) { TestServer.restartOn(port) }
        try {
            a.graph.scheduler.onNetworkAvailable()
            val ok = a.control.status.first { it.state == SyncState.IDLE && it.pendingCount == 0 }
            assertNull(ok.lastError)
            assertNotNull(ok.lastSyncAt)
        } finally {
            revived.stop()
        }
    }
}

package de.todoplaner.data.sync

import de.todoplaner.core.repo.SyncErrorCode
import de.todoplaner.core.sync.PingReply
import de.todoplaner.core.sync.SyncPurge
import de.todoplaner.core.sync.SyncReply
import de.todoplaner.core.sync.buildPingRequest
import de.todoplaner.core.sync.buildSyncRequest
import de.todoplaner.core.sync.parsePingReply
import de.todoplaner.core.sync.parseSyncReply
import de.todoplaner.core.sync.uploadBatchSize
import de.todoplaner.core.sync.utf8Length
import de.todoplaner.data.parseJson
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.int
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Anfragen bauen und Antworten prüfen (de.todoplaner.core.sync, docs/SYNC.md „Aufruf“). */
class SyncProtocolTest {
    @Test
    fun `Anfragen haben die Form aus SYNC-md, Sonderzeichen im Schluessel bleiben erhalten`() {
        val key = "schl\"üssel\\mit\nSonderzeichen"
        val ping = parseJson(buildPingRequest(key, "gerät-1"))
        assertEquals(setOf("v", "key", "action", "deviceId"), ping.keys)
        assertEquals(1, ping.getValue("v").jsonPrimitive.int)
        assertEquals(key, ping.getValue("key").jsonPrimitive.content)
        assertEquals("ping", ping.getValue("action").jsonPrimitive.content)

        val records = listOf("""{"id":"a","x":1}""", """{"id":"b","text":"ä"}""")
        val sync = parseJson(buildSyncRequest(key, "gerät-1", 42, records))
        assertEquals(setOf("v", "key", "action", "deviceId", "purgedBefore", "cursor", "changes"), sync.keys)
        // Noch kein Aufräumstand: immer mitgesendet, als null (SYNC.md „Aufräumen“).
        assertEquals(JsonNull, sync.getValue("purgedBefore"))
        assertEquals("sync", sync.getValue("action").jsonPrimitive.content)
        assertEquals(42, sync.getValue("cursor").jsonPrimitive.int)
        assertEquals("gerät-1", sync.getValue("deviceId").jsonPrimitive.content)
        assertEquals(records.map(::parseJson), sync.getValue("changes").jsonArray.map { it.jsonObject })
        assertEquals(0, parseJson(buildSyncRequest(key, "d", 0, emptyList())).getValue("changes").jsonArray.size)
    }

    @Test
    fun `gemerkter Aufraeumstand wird mitgesendet und beim Upload-Limit mitgezaehlt`() {
        val p = "2026-05-28T00:00:00.000Z"
        val sync = parseJson(buildSyncRequest("k", "d", 3, emptyList(), purgedBefore = p))
        assertEquals(p, sync.getValue("purgedBefore").jsonPrimitive.content)
        val records = List(10) { """{"id":"t%02d","text":"%s"}""".format(it, "x".repeat(100)) }
        val limit = utf8Length(buildSyncRequest("k", "d", 3, records.take(5))) + 1 // Rumpf muss darunter bleiben
        assertEquals(5, uploadBatchSize(records, "k", "d", 3, maxBodyBytes = limit))
        assertEquals(4, uploadBatchSize(records, "k", "d", 3, maxBodyBytes = limit, purgedBefore = p))
    }

    @Test
    fun `purge-Antwort ist ein Auftrag, unbrauchbare purge-Antwort ist Malformed`() {
        assertEquals(
            SyncReply.Purge(SyncPurge("e1", "2026-05-28T00:00:00.000Z", 17)),
            parseSyncReply("""{"ok":false,"error":"purge","epoch":"e1","purgedBefore":"2026-05-28T00:00:00.000Z","purgedCursor":17}"""),
        )
        val bad = listOf(
            """{"ok":false,"error":"purge"}""",
            """{"ok":false,"error":"purge","epoch":"","purgedBefore":"2026-05-28T00:00:00.000Z","purgedCursor":1}""",
            """{"ok":false,"error":"purge","epoch":"e","purgedBefore":"gestern","purgedCursor":1}""",
            """{"ok":false,"error":"purge","epoch":"e","purgedBefore":"2026-02-30T00:00:00.000Z","purgedCursor":1}""",
            """{"ok":false,"error":"purge","epoch":"e","purgedBefore":"2026-05-28T00:00:00Z","purgedCursor":1}""",
            """{"ok":false,"error":"purge","epoch":"e","purgedBefore":null,"purgedCursor":1}""",
            """{"ok":false,"error":"purge","epoch":"e","purgedBefore":"2026-05-28T00:00:00.000Z","purgedCursor":-1}""",
            """{"ok":false,"error":"purge","epoch":"e","purgedBefore":"2026-05-28T00:00:00.000Z"}""",
        )
        for (text in bad) assertEquals(text, SyncReply.Malformed, parseSyncReply(text))
    }

    @Test
    fun `utf8Length zaehlt Bytes wie die Kodierung`() {
        for (text in listOf("", "abc", "äöü", "€", "😀", "a€ä😀z")) {
            assertEquals(text, text.toByteArray(Charsets.UTF_8).size, utf8Length(text))
        }
    }

    @Test
    fun `Upload-Auswahl - hoechstens 200 Datensaetze`() {
        val small = List(450) { """{"id":"t$it"}""" }
        assertEquals(200, uploadBatchSize(small, "k", "d", 0))
        assertEquals(50, uploadBatchSize(small.take(50), "k", "d", 0))
        assertEquals(0, uploadBatchSize(emptyList(), "k", "d", 0))
    }

    @Test
    fun `Upload-Auswahl - Rumpf bleibt unter dem Limit, mindestens ein Datensatz`() {
        val records = List(100) { """{"id":"t%03d","text":"%s"}""".format(it, "ä".repeat(500)) }
        for (limit in listOf(1_500, 5_000, 20_000, 60_000)) {
            val count = uploadBatchSize(records, "schlüssel", "gerät", 7, maxBodyBytes = limit)
            assertTrue("Limit $limit: $count", count in 1..99)
            val body = buildSyncRequest("schlüssel", "gerät", 7, records.take(count))
            if (count > 1) assertTrue("Limit $limit", utf8Length(body) < limit)
            // Einer mehr passte nicht mehr.
            val more = buildSyncRequest("schlüssel", "gerät", 7, records.take(count + 1))
            assertTrue("Limit $limit", utf8Length(more) >= limit)
        }
        // Das echte Limit: 200 Datensätze zu je 32 KiB bleiben unter 8 MiB.
        val big = List(200) { "{\"id\":\"t$it\",\"text\":\"${"x".repeat(32_700)}\"}" }
        assertEquals(200, uploadBatchSize(big, "k", "d", 0))
    }

    private fun changesOf(text: String) = (parseSyncReply(text) as SyncReply.Ok).response.changes

    @Test
    fun `gueltige Antwort auf sync`() {
        val reply = parseSyncReply(
            """{"ok":true,"epoch":"e1","cursor":42,"more":true,"changes":[
                 {"id":"a","type":"task","updatedAt":"2026-11-15T10:00:00.000Z","deleted":false,"zukunft":7}]}""",
        ) as SyncReply.Ok
        assertEquals("e1", reply.response.epoch)
        assertEquals(42L, reply.response.cursor)
        assertTrue(reply.response.more)
        assertEquals(7, reply.response.changes.single().getValue("zukunft").jsonPrimitive.int)
    }

    @Test
    fun `Eintraege ohne gueltigen Umschlag werden uebergangen, der Rest bleibt`() {
        val good = """{"id":"gut","type":"kommtNoch","updatedAt":"2026-11-15T10:00:00.000Z","deleted":true}"""
        val bad = listOf(
            "42", "null", "\"text\"", "[]", "{}",
            """{"type":"task","updatedAt":"2026-11-15T10:00:00.000Z","deleted":false}""",
            """{"id":"","type":"task","updatedAt":"2026-11-15T10:00:00.000Z","deleted":false}""",
            """{"id":5,"type":"task","updatedAt":"2026-11-15T10:00:00.000Z","deleted":false}""",
            """{"id":"a","updatedAt":"2026-11-15T10:00:00.000Z","deleted":false}""",
            """{"id":"a","type":7,"updatedAt":"2026-11-15T10:00:00.000Z","deleted":false}""",
            """{"id":"a","type":"task","deleted":false}""",
            """{"id":"a","type":"task","updatedAt":"gestern","deleted":false}""",
            """{"id":"a","type":"task","updatedAt":"2026-11-15T10:00:00Z","deleted":false}""",
            """{"id":"a","type":"task","updatedAt":1731664800000,"deleted":false}""",
            """{"id":"a","type":"task","updatedAt":"2026-11-15T10:00:00.000Z"}""",
            """{"id":"a","type":"task","updatedAt":"2026-11-15T10:00:00.000Z","deleted":"false"}""",
            """{"id":"a","type":"task","updatedAt":"2026-11-15T10:00:00.000Z","deleted":null}""",
        )
        val changes = changesOf("""{"ok":true,"epoch":"e","cursor":1,"more":false,"changes":[${(bad + good).joinToString(",")}]}""")
        assertEquals(listOf("gut"), changes.map { it.getValue("id").jsonPrimitive.content })
    }

    @Test
    fun `Fehlerantworten werden auf die Fehlerarten abgebildet`() {
        val expected = mapOf(
            "auth" to SyncErrorCode.AUTH, "version" to SyncErrorCode.VERSION, "bad_request" to SyncErrorCode.BAD_REQUEST,
            "busy" to SyncErrorCode.BUSY, "server" to SyncErrorCode.SERVER, "gibt_es_nicht" to SyncErrorCode.SERVER,
        )
        for ((name, code) in expected) {
            assertEquals(SyncReply.Failed(code), parseSyncReply("""{"ok":false,"error":"$name"}"""))
            assertEquals(PingReply.Failed(code), parsePingReply("""{"ok":false,"error":"$name"}"""))
        }
        assertEquals(SyncReply.Failed(SyncErrorCode.SERVER), parseSyncReply("""{"ok":false}"""))
    }

    @Test
    fun `kein JSON ist NotJson, falscher Aufbau ist Malformed - nie eine Ausnahme`() {
        for (text in listOf("", "   ", "<!DOCTYPE html><html><body>Anmelden</body></html>", "{\"ok\":tr", "ok")) {
            assertEquals(text, SyncReply.NotJson, parseSyncReply(text))
            assertEquals(text, PingReply.NotJson, parsePingReply(text))
        }
        val malformed = listOf(
            "42", "[]", "null", "\"ok\"", "{}", """{"ok":"true"}""", """{"ok":1}""",
            """{"ok":true}""",
            """{"ok":true,"epoch":"","cursor":1,"more":false,"changes":[]}""",
            """{"ok":true,"epoch":7,"cursor":1,"more":false,"changes":[]}""",
            """{"ok":true,"epoch":"e","cursor":-1,"more":false,"changes":[]}""",
            """{"ok":true,"epoch":"e","cursor":"1","more":false,"changes":[]}""",
            """{"ok":true,"epoch":"e","cursor":1.5,"more":false,"changes":[]}""",
            """{"ok":true,"epoch":"e","cursor":1,"changes":[]}""",
            """{"ok":true,"epoch":"e","cursor":1,"more":"nein","changes":[]}""",
            """{"ok":true,"epoch":"e","cursor":1,"more":false}""",
            """{"ok":true,"epoch":"e","cursor":1,"more":false,"changes":{}}""",
        )
        for (text in malformed) assertEquals(text, SyncReply.Malformed, parseSyncReply(text))
        for (text in listOf("42", "{}", """{"ok":true}""", """{"ok":true,"epoch":""}""")) {
            assertEquals(text, PingReply.Malformed, parsePingReply(text))
        }
        assertEquals(PingReply.Ok("e9"), parsePingReply("""{"ok":true,"epoch":"e9","cursor":17}"""))
    }
}

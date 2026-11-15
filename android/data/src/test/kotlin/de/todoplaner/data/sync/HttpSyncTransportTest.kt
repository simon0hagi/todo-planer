package de.todoplaner.data.sync

import com.sun.net.httpserver.HttpExchange
import com.sun.net.httpserver.HttpServer
import de.todoplaner.core.repo.SyncErrorCode
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.util.concurrent.CopyOnWriteArrayList

/**
 * HTTP-Aufruf gegen kleine Test-Server im selben Prozess. Kern ist die Weiterleitung, wie Google
 * Apps Script sie macht: `POST` → `302` auf eine andere Adresse → dort per `GET` abholen.
 */
class HttpSyncTransportTest {
    private class Seen(val method: String, val path: String, val contentType: String?, val body: String)

    private class Server(handler: (HttpExchange, Seen) -> Unit) {
        val seen = CopyOnWriteArrayList<Seen>()
        private val http: HttpServer = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0).apply {
            createContext("/") { exchange ->
                val request = Seen(
                    exchange.requestMethod,
                    exchange.requestURI.toString(),
                    exchange.requestHeaders.getFirst("Content-Type"),
                    exchange.requestBody.readBytes().toString(Charsets.UTF_8),
                )
                seen += request
                exchange.use { handler(it, request) }
            }
            start()
        }
        val port: Int get() = http.address.port

        fun stop() = http.stop(0)
    }

    private val servers = ArrayList<Server>()

    private fun server(handler: (HttpExchange, Seen) -> Unit) = Server(handler).also { servers += it }

    @After
    fun stopServers() = servers.forEach { it.stop() }

    private fun HttpExchange.reply(status: Int, body: String = "", location: String? = null) {
        val bytes = body.toByteArray(Charsets.UTF_8)
        location?.let { responseHeaders.add("Location", it) }
        sendResponseHeaders(status, if (bytes.isEmpty()) -1 else bytes.size.toLong())
        if (bytes.isNotEmpty()) responseBody.write(bytes)
    }

    private val transport = HttpSyncTransport(Dispatchers.IO, connectTimeoutMs = 2_000, readTimeoutMs = 2_000)

    private fun post(url: String, body: String = REQUEST, via: HttpSyncTransport = transport): String =
        runBlocking { via.post(url, body) }

    private fun failure(url: String, via: HttpSyncTransport = transport): SyncTransportException = try {
        post(url, via = via)
        fail("Ausnahme erwartet")
        throw AssertionError()
    } catch (e: SyncTransportException) {
        e
    }

    /** Zweiter Rechner wie `script.googleusercontent.com`: liefert das Ergebnis nur auf `GET`. */
    private fun contentServer() = server { exchange, request ->
        if (request.method == "GET") exchange.reply(200, ANSWER) else exchange.reply(405, "Nur GET")
    }

    @Test
    fun `POST mit text-plain und UTF-8-Rumpf, Antwort als UTF-8`() {
        val a = server { exchange, _ -> exchange.reply(200, ANSWER) }
        assertEquals(ANSWER, post("http://127.0.0.1:${a.port}/exec"))
        val request = a.seen.single()
        assertEquals("POST", request.method)
        assertEquals("/exec", request.path)
        assertEquals("text/plain;charset=utf-8", request.contentType)
        assertEquals(REQUEST, request.body)
    }

    @Test
    fun `Weiterleitung wie Apps Script - POST, 302 auf anderen Rechner, dort GET ohne Rumpf`() {
        val content = contentServer()
        // Anderer Rechnername als beim ersten Aufruf (localhost statt 127.0.0.1).
        val script = server { exchange, _ ->
            exchange.reply(302, location = "http://localhost:${content.port}/macros/echo?user_content_key=abc123")
        }
        assertEquals(ANSWER, post("http://127.0.0.1:${script.port}/macros/s/ID/exec"))

        val first = script.seen.single()
        assertEquals("POST", first.method)
        assertEquals(REQUEST, first.body)

        val second = content.seen.single()
        assertEquals("GET", second.method)
        assertEquals("/macros/echo?user_content_key=abc123", second.path)
        assertEquals("kein Rumpf: der Schlüssel geht nicht an die zweite Adresse", "", second.body)
        assertNull(second.contentType)
        assertFalse(second.path.contains(SECRET))
    }

    @Test
    fun `301 und 303 werden ebenfalls per GET abgeholt, auch ueber mehrere Spruenge und relativ`() {
        for (status in listOf(301, 303)) {
            val content = contentServer()
            val middle = server { exchange, request ->
                if (request.path == "/ziel") exchange.reply(200, ANSWER) else exchange.reply(302, location = "/ziel")
            }
            val script = server { exchange, _ -> exchange.reply(status, location = "http://127.0.0.1:${middle.port}/start") }
            assertEquals(ANSWER, post("http://127.0.0.1:${script.port}/exec"))
            assertEquals(listOf("GET /start", "GET /ziel"), middle.seen.map { "${it.method} ${it.path}" })
            assertTrue(middle.seen.all { it.body.isEmpty() })
            assertEquals(0, content.seen.size)
        }
    }

    @Test
    fun `307 und 308 werden abgelehnt - der Rumpf mit dem Schluessel geht an keinen anderen Rechner`() {
        for (status in listOf(307, 308)) {
            val content = contentServer()
            val script = server { exchange, _ -> exchange.reply(status, location = "http://127.0.0.1:${content.port}/x") }
            assertEquals(SyncErrorCode.SERVER, failure("http://127.0.0.1:${script.port}/exec").code)
            assertEquals(0, content.seen.size)
            assertEquals(1, script.seen.size)
        }
    }

    @Test
    fun `Weiterleitung im Kreis endet nach wenigen Spruengen`() {
        val loop = server { exchange, _ -> exchange.reply(302, location = "/nochmal") }
        assertEquals(SyncErrorCode.SERVER, failure("http://127.0.0.1:${loop.port}/exec").code)
        assertEquals(HttpSyncTransport.MAX_REDIRECTS + 1, loop.seen.size)
        assertEquals("POST", loop.seen.first().method)
        assertTrue(loop.seen.drop(1).all { it.method == "GET" && it.body.isEmpty() })
    }

    @Test
    fun `Weiterleitung ohne Ziel oder auf ein anderes Protokoll ist ein Fehler`() {
        val noLocation = server { exchange, _ -> exchange.reply(302) }
        assertEquals(SyncErrorCode.SERVER, failure("http://127.0.0.1:${noLocation.port}/exec").code)
        val otherScheme = server { exchange, _ -> exchange.reply(302, location = "ftp://127.0.0.1/x") }
        assertEquals(SyncErrorCode.SERVER, failure("http://127.0.0.1:${otherScheme.port}/exec").code)
    }

    @Test
    fun `HTTP-Fehler - 4xx zaehlt als NETWORK, 5xx als SERVER`() {
        for ((status, expected) in listOf(
            400 to SyncErrorCode.NETWORK, 403 to SyncErrorCode.NETWORK, 404 to SyncErrorCode.NETWORK,
            500 to SyncErrorCode.SERVER, 503 to SyncErrorCode.SERVER,
        )) {
            val a = server { exchange, _ -> exchange.reply(status, "Fehlerseite") }
            assertEquals("HTTP $status", expected, failure("http://127.0.0.1:${a.port}/exec").code)
        }
    }

    @Test
    fun `nicht erreichbar, unbrauchbare Adresse und Zeitlimit sind NETWORK`() {
        val closedPort = ServerSocket(0).use { it.localPort }
        assertEquals(SyncErrorCode.NETWORK, failure("http://127.0.0.1:$closedPort/exec").code)
        assertEquals(SyncErrorCode.NETWORK, failure("das ist keine Adresse").code)
        assertEquals(SyncErrorCode.NETWORK, failure("file:///etc/hosts").code)

        val slow = server { exchange, _ ->
            Thread.sleep(1_500)
            exchange.reply(200, ANSWER)
        }
        val impatient = HttpSyncTransport(Dispatchers.IO, connectTimeoutMs = 2_000, readTimeoutMs = 200)
        assertEquals(SyncErrorCode.NETWORK, failure("http://127.0.0.1:${slow.port}/exec", impatient).code)
    }

    @Test
    fun `zu grosse Antwort wird nicht angenommen`() {
        val a = server { exchange, _ -> exchange.reply(200, "x".repeat(5_000)) }
        val small = HttpSyncTransport(Dispatchers.IO, maxResponseBytes = 1_000)
        assertEquals(SyncErrorCode.SERVER, failure("http://127.0.0.1:${a.port}/exec", small).code)
    }

    @Test
    fun `Ausnahmen nennen weder Adresse noch Rumpf`() {
        val closedPort = ServerSocket(0).use { it.localPort }
        val errorServer = server { exchange, _ -> exchange.reply(500) }
        val failures = listOf(
            failure("http://127.0.0.1:$closedPort/geheimer-pfad"),
            failure("http://127.0.0.1:${errorServer.port}/geheimer-pfad"),
            failure("http://rechner.invalid/geheimer-pfad"),
        )
        for (e in failures) {
            val text = e.toString() + e.stackTraceToString()
            assertNull(e.cause)
            assertFalse(text, text.contains("geheimer-pfad"))
            assertFalse(text, text.contains("127.0.0.1"))
            assertFalse(text, text.contains("rechner.invalid"))
            assertFalse(text, text.contains(SECRET))
        }
    }

    private companion object {
        const val SECRET = "testschluessel-nur-fuer-diesen-test"
        const val REQUEST = """{"v":1,"key":"$SECRET","action":"ping","deviceId":"gerät-ä"}"""
        const val ANSWER = """{"ok":true,"epoch":"e1","cursor":0,"gruß":"äöü €"}"""
    }
}

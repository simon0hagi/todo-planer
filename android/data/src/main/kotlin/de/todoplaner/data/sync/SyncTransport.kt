package de.todoplaner.data.sync

import de.todoplaner.core.repo.SyncErrorCode
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL

/** Ein Aufruf des Servers: Rumpf hin, Rumpf der Antwort zurück. */
fun interface SyncTransport {
    /** Wirft [SyncTransportException]; andere Ausnahmen kommen nicht heraus. */
    suspend fun post(url: String, body: String): String
}

/**
 * Der Aufruf ist gescheitert. [code] ist `NETWORK` (nicht erreichbar, Zeitlimit, Adresse
 * unbrauchbar, HTTP 4xx) oder `SERVER` (HTTP 5xx, unbrauchbare Weiterleitung, Antwort zu groß).
 * Enthält bewusst keine Ursache und keinen
 * Text der Laufzeit: Deren Meldungen nennen Adresse oder Rechnernamen.
 */
class SyncTransportException(val code: SyncErrorCode) : Exception("sync request failed: $code")

/**
 * HTTP über `HttpURLConnection` (siehe Begründung im Bericht zu AP6: keine zusätzliche
 * Abhängigkeit, ein einziger einfacher Aufruf, Weiterleitungen ohnehin von Hand).
 *
 * Weiterleitung: Google Apps Script beantwortet den `POST` mit `302` auf eine Adresse eines
 * anderen Rechners (`script.googleusercontent.com`), die per `GET` abzuholen ist. Das wird hier
 * ausdrücklich so umgesetzt, statt sich auf das Verhalten der Laufzeit zu verlassen:
 * - `301`/`302`/`303` → `GET` auf `Location`, ohne Rumpf. Der Schlüssel steht nur im Rumpf des
 *   ersten Aufrufs und wandert so nie an die zweite Adresse.
 * - `307`/`308` (Rumpf erneut senden) werden abgelehnt: Der Schlüssel ginge sonst an einen Rechner,
 *   den der Nutzer nicht eingegeben hat.
 * - von `https` nie zurück auf `http`; höchstens [maxRedirects] Sprünge.
 */
class HttpSyncTransport(
    private val io: CoroutineDispatcher,
    private val connectTimeoutMs: Int = CONNECT_TIMEOUT_MS,
    private val readTimeoutMs: Int = READ_TIMEOUT_MS,
    private val maxRedirects: Int = MAX_REDIRECTS,
    private val maxResponseBytes: Int = MAX_RESPONSE_BYTES,
) : SyncTransport {

    override suspend fun post(url: String, body: String): String = withContext(io) {
        try {
            execute(url, body.toByteArray(Charsets.UTF_8))
        } catch (e: SyncTransportException) {
            throw e
        } catch (e: IOException) {
            throw SyncTransportException(SyncErrorCode.NETWORK)
        } catch (e: RuntimeException) {
            // z. B. SecurityException (Klartext-HTTP verboten) oder unbrauchbare Adresse
            throw SyncTransportException(SyncErrorCode.NETWORK)
        }
    }

    private fun execute(url: String, body: ByteArray): String {
        var current = URL(url)
        if (!isHttp(current)) throw SyncTransportException(SyncErrorCode.NETWORK)
        var post = true
        repeat(maxRedirects + 1) {
            val connection = current.openConnection() as? HttpURLConnection
                ?: throw SyncTransportException(SyncErrorCode.NETWORK)
            try {
                connection.instanceFollowRedirects = false
                connection.connectTimeout = connectTimeoutMs
                connection.readTimeout = readTimeoutMs
                connection.useCaches = false
                connection.setRequestProperty("Accept", "application/json")
                if (post) {
                    connection.requestMethod = "POST"
                    connection.doOutput = true
                    connection.setRequestProperty("Content-Type", "text/plain;charset=utf-8")
                    connection.setFixedLengthStreamingMode(body.size)
                    connection.outputStream.use { it.write(body) }
                } else {
                    connection.requestMethod = "GET"
                }
                when (connection.responseCode) {
                    HttpURLConnection.HTTP_OK -> return readBody(connection.inputStream)
                    HttpURLConnection.HTTP_MOVED_PERM,
                    HttpURLConnection.HTTP_MOVED_TEMP,
                    HttpURLConnection.HTTP_SEE_OTHER,
                    -> {
                        val location = connection.getHeaderField("Location")
                            ?: throw SyncTransportException(SyncErrorCode.SERVER)
                        val next = URL(current, location)
                        if (!isHttp(next) || (current.protocol == "https" && next.protocol != "https")) {
                            throw SyncTransportException(SyncErrorCode.SERVER)
                        }
                        current = next
                        post = false
                    }
                    // 4xx: unter dieser Adresse gibt es den Dienst nicht (falsche Adresse).
                    in 400..499 -> throw SyncTransportException(SyncErrorCode.NETWORK)
                    // 5xx, 307/308 und alles Übrige
                    else -> throw SyncTransportException(SyncErrorCode.SERVER)
                }
            } finally {
                connection.disconnect()
            }
        }
        throw SyncTransportException(SyncErrorCode.SERVER)
    }

    private fun isHttp(url: URL) = (url.protocol == "http" || url.protocol == "https") && url.host.isNotEmpty()

    private fun readBody(stream: InputStream): String = stream.use { input ->
        val out = ByteArrayOutputStream()
        val buffer = ByteArray(16 * 1024)
        while (true) {
            val n = input.read(buffer)
            if (n < 0) break
            if (out.size() + n > maxResponseBytes) throw SyncTransportException(SyncErrorCode.SERVER)
            out.write(buffer, 0, n)
        }
        out.toString(Charsets.UTF_8.name())
    }

    companion object {
        /** Verbindungsaufbau. */
        const val CONNECT_TIMEOUT_MS = 15_000

        /**
         * Warten auf Daten. Apps Script braucht für einen Abgleich mit geöffneter Tabelle einige
         * Sekunden und wartet zusätzlich auf seine Sperre; eine Minute lässt dafür Luft, ohne
         * einen hängenden Aufruf ewig stehen zu lassen.
         */
        const val READ_TIMEOUT_MS = 60_000

        const val MAX_REDIRECTS = 5

        /**
         * Größte angenommene Antwort. Der Server liefert höchstens 500 Datensätze zu je 32 KiB
         * plus bis zu 200 Gewinner, also rund 22 MiB.
         */
        const val MAX_RESPONSE_BYTES = 32 * 1024 * 1024
    }
}

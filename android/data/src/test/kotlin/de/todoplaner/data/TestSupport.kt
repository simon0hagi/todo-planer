package de.todoplaner.data

import androidx.room.Room
import de.todoplaner.core.model.Task
import de.todoplaner.core.repo.Pairing
import de.todoplaner.core.repo.SyncErrorCode
import de.todoplaner.data.db.AppDatabase
import de.todoplaner.data.secret.PairingStore
import de.todoplaner.data.sync.SyncTiming
import de.todoplaner.data.sync.SyncTransport
import de.todoplaner.data.sync.SyncTransportException
import de.todoplaner.data.sync.UploadLimits
import kotlinx.coroutines.CoroutineScope
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import kotlinx.serialization.json.put
import org.robolectric.RuntimeEnvironment
import java.io.File
import java.time.Instant
import java.time.temporal.ChronoUnit
import java.util.concurrent.CompletableFuture
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.TimeUnit

/** Nur ein Testwert, kein echter Schlüssel. */
internal const val TEST_KEY = "ap6-testschluessel-kein-geheimnis"
internal const val OTHER_TEST_KEY = "ap6-anderer-testschluessel"

/** Fester Bezugszeitpunkt in der Vergangenheit (der Server korrigiert Zeiten aus der Zukunft). */
internal val T0: Instant = Instant.now().minus(1, ChronoUnit.HOURS).truncatedTo(ChronoUnit.SECONDS)

internal fun task(id: String, title: String = id, deleted: Boolean = false): Task =
    Task(id = id, createdAt = T0, updatedAt = T0, deleted = deleted, title = title)

internal fun parseJson(text: String): JsonObject = Json.parseToJsonElement(text).jsonObject

/** Uhr eines simulierten Geräts. */
internal class MutableClock(var now: Instant = T0) {
    fun read(): Instant = now

    fun advance(ms: Long) {
        now = now.plusMillis(ms)
    }
}

/** Ablage im Arbeitsspeicher (Attrappe für die Keystore-Ablage). */
internal class MemoryPairingStore(var value: Pairing? = null) : PairingStore {
    var failOnSave = false

    override suspend fun load(): Pairing? = value

    override suspend fun save(pairing: Pairing) {
        if (failOnSave) throw de.todoplaner.data.secret.PairingStorageException()
        value = pairing
    }

    override suspend fun clear() {
        value = null
    }
}

/** Zeiten, bei denen der Planer von selbst praktisch nichts auslöst (Tests rufen `syncNow`). */
internal val QUIET_TIMING = SyncTiming(
    changeDelayMs = 3_600_000,
    foregroundPeriodMs = 3_600_000,
    backoffMs = listOf(3_600_000),
)

/** Zählt Aufrufe, merkt sich die Rümpfe und kann „offline“ geschaltet werden. */
internal class RecordingTransport(private val delegate: SyncTransport) : SyncTransport {
    @Volatile
    var online = true
    val bodies = CopyOnWriteArrayList<String>()
    val urls = CopyOnWriteArrayList<String>()

    /** Läuft vor jedem Aufruf, der wirklich hinausgeht (z. B. um währenddessen lokal zu ändern). */
    @Volatile
    var beforeCall: suspend () -> Unit = {}

    override suspend fun post(url: String, body: String): String {
        if (!online) throw SyncTransportException(SyncErrorCode.NETWORK)
        bodies += body
        urls += url
        beforeCall()
        return delegate.post(url, body)
    }

    /** Anzahl hochgeladener Datensätze je `sync`-Aufruf. */
    fun uploadCounts(): List<Int> = bodies.map(::parseJson)
        .filter { it.getValue("action").jsonPrimitive.content == "sync" }
        .map { it.getValue("changes").jsonArray.size }
}

/**
 * Kleinster denkbarer Server im Arbeitsspeicher: nimmt alles an und liefert es in derselben
 * Antwort zurück. Für Tests, die keinen echten Server brauchen.
 */
internal class EchoTransport(var epoch: String = "e1") : SyncTransport {
    private var highWater = 0L
    val requests = CopyOnWriteArrayList<JsonObject>()

    override suspend fun post(url: String, body: String): String {
        val request = parseJson(body)
        requests += request
        if (request.getValue("action").jsonPrimitive.content == "ping") {
            return buildJsonObject {
                put("ok", true)
                put("epoch", epoch)
                put("cursor", highWater)
            }.toString()
        }
        val changes = request.getValue("changes").jsonArray
        highWater = maxOf(highWater, request.getValue("cursor").jsonPrimitive.long) + changes.size
        return buildJsonObject {
            put("ok", true)
            put("epoch", epoch)
            put("cursor", highWater)
            put("changes", buildJsonArray { changes.forEach { add(it) } })
            put("more", false)
        }.toString()
    }
}

/** Ein simuliertes Gerät: eigene Datenbank (Room im Arbeitsspeicher), eigene Ablage, eigene Uhr. */
internal class TestDevice(
    transport: SyncTransport,
    scope: CoroutineScope,
    timing: SyncTiming = QUIET_TIMING,
    limits: UploadLimits = UploadLimits(),
    val db: AppDatabase = newDatabase(),
    val pairingStore: MemoryPairingStore = MemoryPairingStore(),
) {
    val clock = MutableClock()
    val transport = RecordingTransport(transport)
    val graph = DataGraph(db, pairingStore, this.transport, scope, clock::read, timing, limits)
    val repository get() = graph.repository
    val control get() = graph.syncControl

    /** Rohfassungen aller gespeicherten Datensätze nach `id`. */
    suspend fun rawRecords(): Map<String, JsonObject> = db.records().all().associate { it.id to parseJson(it.json) }

    companion object {
        fun newDatabase(): AppDatabase =
            Room.inMemoryDatabaseBuilder(RuntimeEnvironment.getApplication(), AppDatabase::class.java).build()
    }
}

/**
 * Der echte Testserver (`server/dev/server.js`) als Kindprozess auf einem freien Port von
 * 127.0.0.1. Der Schlüssel geht nur über die Umgebungsvariable hinein.
 */
internal class TestServer private constructor(private val process: Process, val port: Int) {
    val url: String get() = "http://127.0.0.1:$port/"

    fun stop() {
        process.destroy()
        if (!process.waitFor(5, TimeUnit.SECONDS)) process.destroyForcibly()
        process.waitFor(5, TimeUnit.SECONDS)
    }

    companion object {
        private val ADDRESS = Regex("""http://127\.0\.0\.1:(\d+)/""")

        /**
         * [port] 0 = freier Port. Ohne [data] (`--data`) beginnt jeder Start leer und mit neuer
         * `epoch`; mit [data] liest und schreibt der Server diese Datei.
         */
        fun start(key: String = TEST_KEY, port: Int = 0, data: File? = null): TestServer {
            val script = File(serverDir(), "dev/server.js")
            check(script.isFile) { "Testserver nicht gefunden: $script" }
            val args = mutableListOf("node", script.absolutePath, "--port", port.toString())
            if (data != null) args += listOf("--data", data.absolutePath)
            val builder = ProcessBuilder(args)
                .redirectErrorStream(true)
            builder.environment()["TODO_DEV_KEY"] = key
            val process = builder.start()
            val found = CompletableFuture<Int>()
            Thread {
                // Ausgabe laufend abholen, damit der Kindprozess nie an einem vollen Puffer hängt.
                process.inputStream.bufferedReader().useLines { lines ->
                    for (line in lines) ADDRESS.find(line)?.let { found.complete(it.groupValues[1].toInt()) }
                }
                found.completeExceptionally(IllegalStateException("Testserver beendet, bevor er lief"))
            }.apply { isDaemon = true }.start()
            return try {
                TestServer(process, found.get(30, TimeUnit.SECONDS))
            } catch (e: Exception) {
                process.destroyForcibly()
                throw IllegalStateException("Testserver konnte nicht gestartet werden (node im PATH?)", e)
            }
        }

        private fun serverDir(): String = System.getProperty("serverDir") ?: error("Systemeigenschaft serverDir fehlt")

        /**
         * Aufräumlauf auf der Datendatei eines **gestoppten** Testservers (`server/dev/purge.js`,
         * AP21) mit der Grenze [before]. Liefert die Ausgabe (Zeilenzahlen, Aufräumstand).
         */
        fun purgeDataFile(data: File, before: String): String {
            val script = File(serverDir(), "dev/purge.js")
            check(script.isFile) { "Aufräumwerkzeug nicht gefunden: $script" }
            val process = ProcessBuilder("node", script.absolutePath, "--data", data.absolutePath, "--before", before)
                .redirectErrorStream(true)
                .start()
            val output = process.inputStream.bufferedReader().readText()
            check(process.waitFor(30, TimeUnit.SECONDS)) { "Aufräumwerkzeug hängt" }
            check(process.exitValue() == 0) { "Aufräumwerkzeug fehlgeschlagen: $output" }
            return output
        }

        /** Neustart auf demselben Port; wartet kurz, bis das Betriebssystem ihn freigibt. */
        fun restartOn(port: Int, key: String = TEST_KEY, data: File? = null): TestServer {
            var last: Exception? = null
            repeat(20) {
                try {
                    return start(key, port, data)
                } catch (e: IllegalStateException) {
                    last = e
                    Thread.sleep(250)
                }
            }
            throw IllegalStateException("Port $port wurde nicht frei", last)
        }
    }
}

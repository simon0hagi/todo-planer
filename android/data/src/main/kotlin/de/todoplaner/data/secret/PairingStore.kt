package de.todoplaner.data.secret

import de.todoplaner.core.repo.Pairing
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.io.File
import java.io.IOException
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.security.GeneralSecurityException

/** Ablage von Server-Adresse und Sync-Schlüssel. */
interface PairingStore {
    /** `null`, wenn nicht gekoppelt oder die Ablage nicht (mehr) lesbar ist. */
    suspend fun load(): Pairing?

    /** Wirft [PairingStorageException], wenn nicht gespeichert werden konnte. */
    suspend fun save(pairing: Pairing)

    suspend fun clear()
}

/** Speichern der Kopplung fehlgeschlagen. Enthält bewusst weder Ursache noch Inhalt. */
class PairingStorageException : Exception("pairing could not be stored")

/**
 * Adresse und Schlüssel als ein mit [cipher] verschlüsseltes JSON in [file]. Unverschlüsselt
 * liegen sie nur im Arbeitsspeicher. Ist die Datei nicht mehr zu entschlüsseln (Keystore-Schlüssel
 * verloren, z. B. nach Wiederherstellung auf einem anderen Gerät), gilt das Gerät als nicht
 * gekoppelt und die Datei wird entfernt. Bei einem vorübergehenden Lesefehler bleibt sie liegen.
 */
class EncryptedPairingStore(
    private val file: File,
    private val cipher: SecretCipher,
    private val io: CoroutineDispatcher,
) : PairingStore {
    private val mutex = Mutex()
    private var cached: Pairing? = null
    private var cacheValid = false

    override suspend fun load(): Pairing? = mutex.withLock {
        if (!cacheValid) {
            try {
                cached = withContext(io) { read() }
                cacheValid = true
            } catch (e: IOException) {
                // Vorübergehend nicht lesbar: beim nächsten Mal erneut versuchen.
                return@withLock null
            } catch (e: RuntimeException) {
                // Der Keystore meldet vorübergehende Fehler als ProviderException o. Ä.
                return@withLock null
            }
        }
        cached
    }

    override suspend fun save(pairing: Pairing) = mutex.withLock {
        withContext(io) {
            try {
                val plain = buildJsonObject {
                    put("url", pairing.url)
                    put("key", pairing.key)
                }.toString().toByteArray(Charsets.UTF_8)
                val blob = cipher.encrypt(plain)
                file.parentFile?.mkdirs()
                val tmp = File(file.path + ".tmp")
                tmp.writeBytes(blob)
                Files.move(tmp.toPath(), file.toPath(), StandardCopyOption.REPLACE_EXISTING)
            } catch (e: GeneralSecurityException) {
                throw PairingStorageException()
            } catch (e: IOException) {
                throw PairingStorageException()
            } catch (e: RuntimeException) {
                // Der Keystore meldet manche Fehler als ProviderException/IllegalStateException.
                throw PairingStorageException()
            }
        }
        cached = pairing
        cacheValid = true
    }

    override suspend fun clear() = mutex.withLock {
        withContext(io) {
            file.delete()
            File(file.path + ".tmp").delete()
        }
        cached = null
        cacheValid = true
    }

    private fun read(): Pairing? {
        if (!file.isFile) return null
        val pairing = try {
            parse(cipher.decrypt(file.readBytes()))
        } catch (e: GeneralSecurityException) {
            // Verfälscht oder Schlüssel dauerhaft ungültig: nicht wiederherstellbar.
            null
        }
        if (pairing == null) file.delete()
        return pairing
    }

    private fun parse(plain: ByteArray): Pairing? {
        val obj = try {
            Json.parseToJsonElement(String(plain, Charsets.UTF_8)) as? JsonObject
        } catch (e: SerializationException) {
            null
        } ?: return null
        val url = (obj["url"] as? JsonPrimitive)?.takeIf { it.isString }?.content
        val key = (obj["key"] as? JsonPrimitive)?.takeIf { it.isString }?.content
        return if (url.isNullOrEmpty() || key.isNullOrEmpty()) null else Pairing(url, key)
    }
}

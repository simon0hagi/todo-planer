package de.todoplaner.data.secret

import de.todoplaner.core.repo.Pairing
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.security.GeneralSecurityException
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey

/**
 * Logik der Schlüsselablage mit einem AES-Schlüssel im Arbeitsspeicher. Der Android-Keystore
 * selbst ([AndroidKeystoreKey]) ist auf der JVM nicht prüfbar.
 */
class PairingStoreTest {
    @get:Rule
    val folder = TemporaryFolder()

    private fun newKey(): SecretKey = KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()

    private val key = newKey()
    private val cipher = AesGcmCipher { key }
    private val pairing = Pairing("https://script.example.test/macros/s/ID/exec", "testschluessel-äöü-0123456789")

    private fun file() = File(folder.root, "ablage/pairing.bin")

    private fun store(c: SecretCipher = cipher) = EncryptedPairingStore(file(), c, Dispatchers.IO)

    private fun containsBytes(haystack: ByteArray, needle: ByteArray): Boolean =
        (0..haystack.size - needle.size).any { i -> needle.indices.all { haystack[i + it] == needle[it] } }

    @Test
    fun `AES-GCM - Rundlauf, jedes Mal anderes Chiffrat`() {
        val plain = "geheim äöü".toByteArray()
        val first = cipher.encrypt(plain)
        val second = cipher.encrypt(plain)
        assertFalse("zufälliger IV je Aufruf", first.contentEquals(second))
        assertArrayEquals(plain, cipher.decrypt(first))
        assertArrayEquals(plain, cipher.decrypt(second))
        assertFalse(containsBytes(first, plain))
    }

    @Test
    fun `AES-GCM - verfaelscht, gekuerzt, fremdes Format oder falscher Schluessel wird abgelehnt`() {
        val blob = cipher.encrypt("geheim".toByteArray())
        for (i in blob.indices) {
            val tampered = blob.copyOf().also { it[i] = (it[i].toInt() xor 1).toByte() }
            assertThrows("Byte $i", GeneralSecurityException::class.java) { cipher.decrypt(tampered) }
        }
        assertThrows(GeneralSecurityException::class.java) { cipher.decrypt(blob.copyOf(blob.size - 1)) }
        assertThrows(GeneralSecurityException::class.java) { cipher.decrypt(ByteArray(0)) }
        assertThrows(GeneralSecurityException::class.java) { cipher.decrypt(byteArrayOf(1, 12)) }
        val other = newKey()
        assertThrows(GeneralSecurityException::class.java) { AesGcmCipher { other }.decrypt(blob) }
    }

    @Test
    fun `ohne Datei nicht gekoppelt`() = runBlocking {
        assertNull(store().load())
        assertFalse(file().exists())
    }

    @Test
    fun `speichern und nach Neustart lesen`() = runBlocking {
        val first = store()
        first.save(pairing)
        assertEquals(pairing, first.load())
        assertEquals("neues Objekt = Neustart der App", pairing, store().load())
    }

    @Test
    fun `in der Datei stehen weder Adresse noch Schluessel im Klartext`() = runBlocking {
        store().save(pairing)
        val bytes = file().readBytes()
        assertFalse(containsBytes(bytes, pairing.key.toByteArray()))
        assertFalse(containsBytes(bytes, pairing.url.toByteArray()))
        assertFalse(containsBytes(bytes, "script.example".toByteArray()))
        assertFalse(containsBytes(bytes, "\"key\"".toByteArray()))
        // nichts sonst im Ordner (keine Zwischendatei mit Klartext)
        assertEquals(listOf("pairing.bin"), file().parentFile!!.list()!!.toList())
    }

    @Test
    fun `neue Kopplung ersetzt die alte`() = runBlocking {
        val s = store()
        s.save(pairing)
        val other = Pairing("https://anders.example.test/exec", "anderer-testschluessel")
        s.save(other)
        assertEquals(other, s.load())
        assertEquals(other, store().load())
    }

    @Test
    fun `clear vergisst alles`() = runBlocking {
        val s = store()
        s.save(pairing)
        s.clear()
        assertNull(s.load())
        assertFalse(file().exists())
        assertNull(store().load())
    }

    @Test
    fun `Schluessel im Keystore verloren - gilt als nicht gekoppelt, Datei wird entfernt`() = runBlocking {
        store().save(pairing)
        val otherKey = newKey()
        val afterRestore = store(AesGcmCipher { otherKey })
        assertNull(afterRestore.load())
        assertFalse(file().exists())
    }

    @Test
    fun `beschaedigte Datei - gilt als nicht gekoppelt`() = runBlocking {
        store().save(pairing)
        file().writeBytes(byteArrayOf(1, 2, 3))
        assertNull(store().load())
        assertFalse(file().exists())
    }

    @Test
    fun `voruebergehender Keystore-Fehler beim Lesen loescht die Ablage nicht`() = runBlocking {
        store().save(pairing)
        var broken = true
        val flaky = object : SecretCipher {
            override fun encrypt(plain: ByteArray) = cipher.encrypt(plain)
            override fun decrypt(blob: ByteArray): ByteArray {
                if (broken) throw IllegalStateException("keystore busy")
                return cipher.decrypt(blob)
            }
        }
        val s = store(flaky)
        assertNull(s.load())
        assertTrue(file().exists())
        broken = false
        assertEquals(pairing, s.load())
    }

    @Test
    fun `Fehler beim Verschluesseln - Ausnahme ohne Inhalt, nichts gespeichert`() {
        val failing = object : SecretCipher {
            override fun encrypt(plain: ByteArray): ByteArray = throw GeneralSecurityException(String(plain))
            override fun decrypt(blob: ByteArray): ByteArray = throw GeneralSecurityException("x")
        }
        val s = store(failing)
        val e = assertThrows(PairingStorageException::class.java) { runBlocking { s.save(pairing) } }
        // stackTraceToString enthält auch alle Ursachen.
        val text = e.toString() + e.stackTraceToString()
        assertFalse(text.contains(pairing.key))
        assertFalse(text.contains("script.example"))
        assertFalse(file().exists())
        assertNull(runBlocking { s.load() })
    }
}

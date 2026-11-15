package de.todoplaner.data.secret

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.security.GeneralSecurityException
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Ver- und Entschlüsselung kleiner Geheimnisse. Fehler kommen als [GeneralSecurityException]. */
interface SecretCipher {
    fun encrypt(plain: ByteArray): ByteArray

    fun decrypt(blob: ByteArray): ByteArray
}

/**
 * AES-256-GCM mit einem Schlüssel aus [keyProvider]. Im Betrieb liefert [AndroidKeystoreKey] den
 * Schlüssel (er verlässt den Keystore nie); in JVM-Tests ein Schlüssel im Arbeitsspeicher.
 *
 * Format: `[Version 1][Länge IV][IV][Chiffrat + 128-Bit-Prüfwert]`. Den IV erzeugt die
 * Verschlüsselung bei jedem Aufruf selbst neu (der Android-Keystore verlangt das so).
 */
class AesGcmCipher(private val keyProvider: () -> SecretKey) : SecretCipher {
    override fun encrypt(plain: ByteArray): ByteArray {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, keyProvider())
        cipher.updateAAD(AAD)
        val iv = cipher.iv ?: throw GeneralSecurityException("cipher did not provide an IV")
        if (iv.size !in 1..255) throw GeneralSecurityException("unexpected IV length")
        val encrypted = cipher.doFinal(plain)
        return byteArrayOf(FORMAT_VERSION, iv.size.toByte()) + iv + encrypted
    }

    override fun decrypt(blob: ByteArray): ByteArray {
        if (blob.size < 2 || blob[0] != FORMAT_VERSION) throw GeneralSecurityException("unknown format")
        val ivLength = blob[1].toInt() and 0xFF
        if (ivLength == 0 || blob.size < 2 + ivLength + TAG_BITS / 8) throw GeneralSecurityException("truncated data")
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, keyProvider(), GCMParameterSpec(TAG_BITS, blob, 2, ivLength))
        cipher.updateAAD(AAD)
        return cipher.doFinal(blob, 2 + ivLength, blob.size - 2 - ivLength)
    }

    private companion object {
        const val TRANSFORMATION = "AES/GCM/NoPadding"
        const val FORMAT_VERSION: Byte = 1
        const val TAG_BITS = 128

        /** Bindet das Chiffrat an seinen Zweck. */
        val AAD = "todoplaner.pairing.v1".toByteArray(Charsets.US_ASCII)
    }
}

/**
 * AES-256-Schlüssel im Android-Keystore, nur für GCM, ohne Nutzerbestätigung (der Abgleich läuft
 * auch im Hintergrund). Wird beim ersten Zugriff erzeugt. Auf der JVM nicht prüfbar.
 */
object AndroidKeystoreKey {
    private const val PROVIDER = "AndroidKeyStore"
    const val DEFAULT_ALIAS = "todoplaner.pairing.v1"

    fun provider(alias: String = DEFAULT_ALIAS): () -> SecretKey = { getOrCreate(alias) }

    @Synchronized
    private fun getOrCreate(alias: String): SecretKey {
        val keyStore = KeyStore.getInstance(PROVIDER).apply { load(null) }
        (keyStore.getKey(alias, null) as? SecretKey)?.let { return it }
        val spec = KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build()
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, PROVIDER).run {
            init(spec)
            generateKey()
        }
    }
}

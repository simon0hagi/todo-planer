package de.todoplaner.app.domain

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ValidationTest {
    @Test
    fun `names are trimmed and counted in code points`() {
        assertEquals(FieldError.REQUIRED, validateName("   ", 120))
        assertNull(validateName("  Haushalt ", 120))
        assertNull(validateName("\uD83D\uDE00".repeat(60), Limits.LABEL_NAME))
        assertEquals(FieldError.TOO_LONG, validateName("a".repeat(61), Limits.LABEL_NAME))
    }

    @Test
    fun `description allows 10000 code points`() {
        assertNull(validateDescription("a".repeat(10_000)))
        assertEquals(FieldError.TOO_LONG, validateDescription("a".repeat(10_001)))
    }

    @Test
    fun `integer input`() {
        assertEquals(IntInput.Ok(null), parseIntInput(" ", Limits.DURATION, optional = true))
        assertEquals(IntInput.Error(FieldError.REQUIRED), parseIntInput("", Limits.DURATION, optional = false))
        assertEquals(IntInput.Ok(45), parseIntInput(" 45 ", Limits.DURATION, optional = true))
        assertEquals(IntInput.Error(FieldError.OUT_OF_RANGE), parseIntInput("4", Limits.DURATION, optional = true))
        assertEquals(IntInput.Error(FieldError.NOT_A_NUMBER), parseIntInput("1,5", Limits.DURATION, optional = true))
    }

    @Test
    fun `server address must be https except for the development machine`() {
        assertNull(validateServerUrl("https://script.google.com/macros/s/abc/exec"))
        assertNull(validateServerUrl("  https://example.org/sync\n"))
        assertNull(validateServerUrl("http://10.0.2.2:8794/"))
        assertNull(validateServerUrl("http://localhost:8787/"))
        assertNull(validateServerUrl("http://127.0.0.1:8787/"))
        assertNull(validateServerUrl("http://[::1]:8787/"))
        assertEquals(FieldError.INSECURE_URL, validateServerUrl("http://example.org/"))
        assertEquals(FieldError.INSECURE_URL, validateServerUrl("http://10.0.2.3/"))
        assertEquals(FieldError.INVALID_URL, validateServerUrl("ftp://example.org/"))
        assertEquals(FieldError.INVALID_URL, validateServerUrl("example.org"))
        assertEquals(FieldError.INVALID_URL, validateServerUrl("https://user:secret@example.org/"))
        assertEquals(FieldError.INVALID_URL, validateServerUrl("https://example.org/#part"))
        assertEquals(FieldError.REQUIRED, validateServerUrl("  "))
    }

    @Test
    fun `sync key has 1 to 512 characters after trimming`() {
        assertEquals(FieldError.REQUIRED, validateSyncKey(" \n"))
        assertNull(validateSyncKey(" abc\n"))
        assertNull(validateSyncKey("k".repeat(512)))
        assertEquals(FieldError.TOO_LONG, validateSyncKey("k".repeat(513)))
    }

    @Test
    fun `pairing QR code`() {
        val pairing = parsePairingQr("""{ "url": " https://example.org/sync ", "key": "abc\n", "extra": 1 }""")
        assertEquals("https://example.org/sync", pairing?.url)
        assertEquals("abc", pairing?.key)
        assertNull(parsePairingQr(null))
        assertNull(parsePairingQr("https://example.org"))
        assertNull(parsePairingQr("""["url","key"]"""))
        assertNull(parsePairingQr("""{ "url": "http://example.org/", "key": "abc" }"""))
        assertNull(parsePairingQr("""{ "url": "https://example.org/", "key": 5 }"""))
        assertNull(parsePairingQr("""{ "url": "https://example.org/" }"""))
    }

    @Test
    fun `size warning starts 512 bytes below 32 KiB and saving is blocked above 32 KiB`() {
        assertEquals(SizeLevel.OK, sizeLevel(32 * 1024 - 513))
        assertEquals(SizeLevel.WARN, sizeLevel(32 * 1024 - 512))
        assertEquals(SizeLevel.WARN, sizeLevel(32 * 1024))
        assertEquals(SizeLevel.TOO_LARGE, sizeLevel(32 * 1024 + 1))
    }
}

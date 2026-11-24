package de.todoplaner.app

import android.app.Application
import android.content.Intent
import android.net.Uri
import android.text.SpannedString
import de.todoplaner.app.domain.SharePrefill
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** Was [ShareActivity] aus einem (fremden) Intent liest. */
@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class)
class ShareIntentTest {
    private fun send(type: String? = "text/plain", action: String = Intent.ACTION_SEND) =
        Intent(action).apply { if (type != null) setType(type) }

    @Test
    fun `chrome style share - subject and url`() {
        val intent = send().putExtra(Intent.EXTRA_TEXT, "https://example.com/").putExtra(Intent.EXTRA_SUBJECT, "Example Domain")
        assertEquals(SharePrefill("Example Domain", "https://example.com/"), ShareActivity.readShare(intent))
    }

    @Test
    fun `spanned extra text is accepted`() {
        val intent = send().putExtra(Intent.EXTRA_TEXT, SpannedString("Zeile 1\nZeile 2"))
        assertEquals(SharePrefill("Zeile 1", "Zeile 2"), ShareActivity.readShare(intent))
    }

    @Test
    fun `mime type with parameters and upper case`() {
        val intent = send("Text/Plain; charset=utf-8").putExtra(Intent.EXTRA_TEXT, "Hallo")
        assertEquals(SharePrefill("Hallo", ""), ShareActivity.readShare(intent))
    }

    @Test
    fun `other actions and types are ignored`() {
        assertNull(ShareActivity.readShare(null))
        assertNull(ShareActivity.readShare(send(action = Intent.ACTION_SEND_MULTIPLE).putExtra(Intent.EXTRA_TEXT, "x")))
        assertNull(ShareActivity.readShare(send(action = Intent.ACTION_VIEW).putExtra(Intent.EXTRA_TEXT, "x")))
        assertNull(ShareActivity.readShare(send("image/png").putExtra(Intent.EXTRA_TEXT, "x")))
        assertNull(ShareActivity.readShare(send(type = null).putExtra(Intent.EXTRA_TEXT, "x")))
    }

    @Test
    fun `extras of the wrong type and streams are not read`() {
        val intent = send()
            .putExtra(Intent.EXTRA_TEXT, 42)
            .putExtra(Intent.EXTRA_STREAM, Uri.parse("content://fremd/datei"))
        assertNull(ShareActivity.readShare(intent))
        val withSubject = send().putExtra(Intent.EXTRA_TEXT, arrayOf("a")).putExtra(Intent.EXTRA_SUBJECT, "Betreff")
        assertEquals(SharePrefill("Betreff", ""), ShareActivity.readShare(withSubject))
    }

    @Test
    fun `empty text gives nothing`() {
        assertNull(ShareActivity.readShare(send().putExtra(Intent.EXTRA_TEXT, "  \n ")))
        assertNull(ShareActivity.readShare(send()))
    }
}

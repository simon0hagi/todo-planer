package de.todoplaner.app.domain

import android.app.Application
import android.graphics.Typeface
import android.text.SpannableString
import android.text.Spanned
import android.text.SpannedString
import android.text.style.StyleSpan
import android.text.style.URLSpan
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

// Robolectric nur für SpannedString; die übrigen Fälle sind reine Logik.
@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class)
class ShareParsingTest {
    private fun parse(text: CharSequence?, subject: CharSequence? = null) = ShareParsing.parse(text, subject)
    private fun cp(s: String) = s.codePointCount(0, s.length)

    @Test
    fun `subject plus url - subject is title, url in description`() {
        assertEquals(
            SharePrefill("Example Domain", "https://example.com/"),
            parse("https://example.com/", "Example Domain"),
        )
    }

    @Test
    fun `subject repeated as first line is not duplicated`() {
        assertEquals(
            SharePrefill("Rezept Linsensuppe", "https://koch.example/linsen"),
            parse("Rezept Linsensuppe\nhttps://koch.example/linsen", "Rezept Linsensuppe"),
        )
    }

    @Test
    fun `subject plus text keeps the whole text in the description`() {
        assertEquals(
            SharePrefill("Artikel", "Lesenswert: https://a.example/x und mehr"),
            parse("Lesenswert: https://a.example/x und mehr", "Artikel"),
        )
    }

    @Test
    fun `only url without subject becomes the title`() {
        assertEquals(SharePrefill("https://example.com/a?b=1", ""), parse("  https://example.com/a?b=1 \n"))
    }

    @Test
    fun `subject equal to the url is not repeated in the description`() {
        assertEquals(SharePrefill("https://example.com", ""), parse("https://example.com", "https://example.com"))
    }

    @Test
    fun `url in the first line also goes into the description`() {
        assertEquals(
            SharePrefill("Schau mal https://example.com/seite.", "https://example.com/seite"),
            parse("Schau mal https://example.com/seite."),
        )
    }

    @Test
    fun `url already in the rest is not added twice`() {
        assertEquals(
            SharePrefill("Termin beim Amt", "Unterlagen: https://amt.example/liste\nPass mitnehmen"),
            parse("Termin beim Amt\nUnterlagen: https://amt.example/liste\nPass mitnehmen"),
        )
    }

    @Test
    fun `multi-line text - first non-empty line is the title, rest is the description`() {
        assertEquals(
            SharePrefill("Einkaufen", "Milch\n\tBrot\n\nEier"),
            parse("\n\n   \n  Einkaufen  \nMilch\n\tBrot\n\nEier\n\n"),
        )
    }

    @Test
    fun `windows and old mac line breaks count as line breaks`() {
        assertEquals(SharePrefill("Eins", "Zwei\nDrei"), parse("Eins\r\nZwei\rDrei"))
    }

    @Test
    fun `control characters are removed except newline and tab`() {
        val result = parse("Ti\u0000tel\u0007\u001B[31m\nZei\u0085le\tmit Tab\u007F\u0008", "")!!
        assertEquals("Titel[31m", result.title)
        assertEquals("Zeile\tmit Tab", result.description)
    }

    @Test
    fun `bidi controls are removed, zero width joiner in emoji is kept`() {
        val family = "👩‍👧"
        val result = parse("Rechnung‮fdp.exe‬ $family\nA⁦B⁩C‪D", "")!!
        assertEquals("Rechnungfdp.exe $family", result.title)
        assertEquals("ABCD", result.description)
    }

    @Test
    fun `subject is made single-line`() {
        assertEquals("Zwei Zeilen im Betreff", parse("x", "Zwei\nZeilen\t im \u0001Betreff")!!.title)
    }

    @Test
    fun `lone surrogates are dropped, pairs kept`() {
        assertEquals(SharePrefill("a😀b", ""), parse("a😀\uD800b\uDC00"))
    }

    @Test
    fun `title is cut to 500 code points without breaking emoji, full line kept in description`() {
        val emoji = "😀"
        val line = emoji.repeat(600)
        val result = parse(line)!!
        assertEquals(500, cp(result.title))
        assertEquals(emoji.repeat(500), result.title)
        assertEquals(line, result.description)
    }

    @Test
    fun `description is cut to 10000 code points`() {
        val emoji = "🎉"
        val result = parse("Titel\n" + emoji.repeat(10_050))!!
        assertEquals("Titel", result.title)
        assertEquals(10_000, cp(result.description))
        assertTrue(result.description.endsWith(emoji))
    }

    @Test
    fun `huge input is bounded`() {
        val result = parse("T\n" + "a".repeat(2_000_000))!!
        assertEquals(10_000, cp(result.description))
    }

    @Test
    fun `empty or whitespace only gives null`() {
        assertNull(parse(null))
        assertNull(parse(""))
        assertNull(parse(" \n\t \r\n "))
        assertNull(parse("\u0000\u0001\u0007"))
        assertNull(parse("   ", "  \n "))
    }

    @Test
    fun `subject alone is enough`() {
        assertEquals(SharePrefill("Nur Betreff", ""), parse(null, "Nur Betreff"))
    }

    @Test
    fun `trailing punctuation and unbalanced brackets are not part of the url`() {
        assertEquals(
            SharePrefill("Siehe https://de.wikipedia.org/wiki/Kiel_(Stadt).", "https://de.wikipedia.org/wiki/Kiel_(Stadt)"),
            parse("Siehe https://de.wikipedia.org/wiki/Kiel_(Stadt)."),
        )
        assertEquals(SharePrefill("Siehe (https://a.example/b).", "https://a.example/b"), parse("Siehe (https://a.example/b)."))
    }

    @Test
    fun `only http and https count as links`() {
        assertEquals(SharePrefill("javascript:alert(1)", ""), parse("javascript:alert(1)"))
        assertEquals(SharePrefill("Mail an ftp://x.example", ""), parse("Mail an ftp://x.example"))
    }

    @Test
    fun `spanned text is read as plain text`() {
        val spannable = SpannableString("Fett und Link\nhttps://example.com/x")
        spannable.setSpan(StyleSpan(Typeface.BOLD), 0, 4, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        spannable.setSpan(URLSpan("javascript:evil()"), 9, 13, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        val spanned = SpannedString(spannable)
        assertEquals(SharePrefill("Fett und Link", "https://example.com/x"), parse(spanned))
        assertEquals(SharePrefill("Betreff", "Fett und Link\nhttps://example.com/x"), parse(spanned, SpannedString("Betreff")))
    }
}

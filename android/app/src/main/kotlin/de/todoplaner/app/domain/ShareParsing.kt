package de.todoplaner.app.domain

/*
 * „Teilen an“ (AP18): Text aus einer anderen App in Titel und Beschreibung einer neuen Aufgabe
 * zerlegen. Die Eingaben kommen von einer exportierten Activity und sind nicht vertrauenswürdig:
 * Steuerzeichen raus, Längen nach DATENMODELL.md (Codepunkte), nichts wird hier gespeichert.
 */

/** Vorbelegung der Schnelleingabe aus geteiltem Text. [title] ist nie leer. */
data class SharePrefill(val title: String, val description: String)

object ShareParsing {
    /**
     * Mehr wird gar nicht erst angesehen. Großzügig über Titel + Beschreibung (10 500 Codepunkte,
     * also höchstens 21 000 UTF-16-Einheiten), damit nach dem Säubern nichts Gültiges fehlt.
     */
    internal const val MAX_INPUT_CHARS = 50_000

    private val URL = Regex("""https?://[^\s<>"]+""", RegexOption.IGNORE_CASE)

    /** Satzzeichen, die am Ende eines Links meist zum Satz gehören, nicht zum Link. */
    private const val TRAILING_PUNCTUATION = ".,;:!?'\"»«“”‘’"

    /**
     * Zerlegt [text] (`EXTRA_TEXT`) und [subject] (`EXTRA_SUBJECT`); `null`, wenn nichts
     * Übernehmbares bleibt („Nichts zum Übernehmen“).
     *
     * - Titel = Betreff, sonst die erste nicht-leere Zeile; ist der Text nur ein Link, der Link.
     * - Steht ein Link im Text und ist er nicht der ganze Titel, steht er in der Beschreibung.
     * - Der übrige Text kommt in die Beschreibung (auch der Rest einer zu langen ersten Zeile).
     */
    fun parse(text: CharSequence?, subject: CharSequence?): SharePrefill? {
        val body = clean(text).trim()
        val subjectLine = singleLine(clean(subject))
        val url = URL.find(body)?.value?.let(::trimUrl)

        var title: String
        var rest: String
        if (subjectLine.isNotEmpty()) {
            title = subjectLine
            // Manche Apps wiederholen den Betreff als erste Zeile des Textes.
            val (first, after) = splitFirstLine(body)
            rest = if (singleLine(first) == subjectLine) after else body
        } else if (body.isEmpty()) {
            return null
        } else if (url != null && body == url) {
            title = url
            rest = ""
        } else {
            val (first, after) = splitFirstLine(body)
            title = singleLine(first)
            rest = after
        }

        val cutTitle = takeCodePoints(title, Limits.TASK_TITLE).trim()
        if (cutTitle.length < title.length) {
            // Nichts geht verloren: der volle Titeltext steht vorne in der Beschreibung.
            rest = joinParagraphs(title, rest)
            title = cutTitle
        }
        if (url != null && title != url && !rest.contains(url)) rest = joinParagraphs(url, rest)

        val description = takeCodePoints(rest.trim(), Limits.TASK_DESCRIPTION).trimEnd()
        if (title.isEmpty()) return null
        return SharePrefill(title, description)
    }

    /**
     * Nur Zeichen behalten, die in einen Aufgabentext gehören: Zeilenumbrüche vereinheitlicht,
     * Steuerzeichen (Unicode Cc) außer `\n` und `\t` entfernt, ebenso Bidi-Steuerzeichen
     * (U+202A–202E, U+2066–2069) und einzelne Surrogate. Andere Formatzeichen (z. B. ZWJ in Emoji)
     * bleiben.
     */
    internal fun clean(input: CharSequence?): String {
        if (input == null) return ""
        val raw = input.toString().let { if (it.length > MAX_INPUT_CHARS) it.substring(0, MAX_INPUT_CHARS) else it }
        val out = StringBuilder(raw.length)
        var i = 0
        while (i < raw.length) {
            val c = raw[i]
            when {
                c == '\r' -> {
                    out.append('\n')
                    if (i + 1 < raw.length && raw[i + 1] == '\n') i++
                }
                c == ' ' || c == ' ' -> out.append('\n')
                c == '\n' || c == '\t' -> out.append(c)
                Character.isISOControl(c) -> Unit
                // Bidi-Einbettung/-Überschreibung/-Isolierung (U+202A–202E, U+2066–2069): können die
                // Anzeige verfälschen (z. B. Link-Text rückwärts), haben in Aufgaben keinen Nutzen.
                c in '‪'..'‮' || c in '⁦'..'⁩' -> Unit
                Character.isHighSurrogate(c) -> {
                    if (i + 1 < raw.length && Character.isLowSurrogate(raw[i + 1])) {
                        out.append(c).append(raw[i + 1])
                        i++
                    }
                }
                Character.isLowSurrogate(c) -> Unit
                else -> out.append(c)
            }
            i++
        }
        return out.toString()
    }

    /** Eine Zeile: Umbrüche und Tabs werden zu Leerzeichen, mehrfacher Leerraum zu einem. */
    internal fun singleLine(text: String): String = text.trim().replace(Regex("""\s+"""), " ")

    /** Die ersten [max] Codepunkte (Surrogatpaare bleiben ganz). */
    internal fun takeCodePoints(text: String, max: Int): String {
        if (text.codePointCount(0, text.length) <= max) return text
        return text.substring(0, text.offsetByCodePoints(0, max))
    }

    /** Erste nicht-leere Zeile und der Rest danach (beides getrimmt); [text] ist schon getrimmt. */
    private fun splitFirstLine(text: String): Pair<String, String> {
        val end = text.indexOf('\n')
        return if (end < 0) text to "" else text.substring(0, end).trim() to text.substring(end + 1).trim()
    }

    private fun joinParagraphs(first: String, second: String): String =
        if (second.isBlank()) first else first + "\n\n" + second

    /** Satzzeichen am Ende abschneiden; eine schließende Klammer nur, wenn sie offen blieb. */
    private fun trimUrl(url: String): String {
        var end = url.length
        while (end > 0) {
            val c = url[end - 1]
            val drop = when (c) {
                in TRAILING_PUNCTUATION -> true
                ')' -> url.count(0, end, '(') < url.count(0, end, ')')
                ']' -> url.count(0, end, '[') < url.count(0, end, ']')
                else -> false
            }
            if (!drop) break
            end--
        }
        return url.substring(0, end)
    }

    private fun String.count(from: Int, to: Int, c: Char): Int {
        var n = 0
        for (i in from until to) if (this[i] == c) n++
        return n
    }
}

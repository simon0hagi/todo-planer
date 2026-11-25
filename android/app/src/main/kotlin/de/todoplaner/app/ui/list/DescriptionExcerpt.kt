package de.todoplaner.app.ui.list

/*
 * Beschreibungsauszug unter dem Titel (W13, UI-LEITFADEN „Vorgaben für AP27“), wie die Website
 * (web/src/features/tasks/excerpt.ts). Reine Funktionen.
 *
 * - Höchstens die ersten 200 Zeichen (Unicode-Zeichen) der Beschreibung.
 * - Gewöhnlicher Text: Zeilenumbrüche und mehrfache Leerzeichen werden zu einem Leerzeichen.
 * - Aufzählungszeilen (nach Leerraum `- `, `* `, `• ` oder `1. `) stehen auf einer eigenen Zeile;
 *   Text davor (bzw. dazwischen) bildet eine Zeile für sich. Leere Zeilen fallen weg.
 * - Gezeigt werden höchstens drei (Listen) bzw. vier (Board) Zeilen mit Aufzählung, sonst eine
 *   Textzeile; gibt es mehr (oder wurde nach 200 Zeichen abgeschnitten), endet die letzte gezeigte
 *   Zeile mit „…“.
 */

const val EXCERPT_MAX_CHARS = 200

enum class ExcerptPlace(val listLines: Int) { LIST(3), BOARD(4) }

/** [lines] zum Anzeigen (die letzte ggf. mit „…“); [list] = mindestens eine Aufzählungszeile. */
data class Excerpt(val lines: List<String>, val list: Boolean)

/** Zerlegung ohne Höhenbegrenzung. */
data class ExcerptSplit(val lines: List<String>, val list: Boolean, val cut: Boolean)

private val BULLET = Regex("""^(?:[-*•]\s|\d+\.\s)""")
private val SPACES = Regex("""\s+""")
private val TRAILING = Regex("""[\s.…]+$""")

fun splitExcerpt(description: String): ExcerptSplit {
    val codePoints = description.codePointCount(0, description.length)
    val cut = codePoints > EXCERPT_MAX_CHARS
    val head = if (cut) description.substring(0, description.offsetByCodePoints(0, EXCERPT_MAX_CHARS)) else description
    val lines = mutableListOf<String>()
    val paragraph = mutableListOf<String>()
    var list = false
    fun flush() {
        val text = paragraph.joinToString(" ").replace(SPACES, " ").trim()
        if (text.isNotEmpty()) lines += text
        paragraph.clear()
    }
    for (raw in head.split("\r\n", "\r", "\n")) {
        val line = raw.trim()
        if (line.isEmpty()) continue
        if (BULLET.containsMatchIn(line)) {
            flush()
            list = true
            lines += line
        } else {
            paragraph += line
        }
    }
    flush()
    return ExcerptSplit(lines, list, cut)
}

/** Auszug für [place]; `null`, wenn die Beschreibung nichts Sichtbares enthält. */
fun descriptionExcerpt(description: String, place: ExcerptPlace): Excerpt? {
    val split = splitExcerpt(description)
    if (split.lines.isEmpty()) return null
    val max = if (split.list) place.listLines else 1
    val shown = split.lines.take(max).toMutableList()
    if (split.lines.size > max || split.cut) {
        shown[shown.lastIndex] = shown.last().replace(TRAILING, "") + "…"
    }
    return Excerpt(shown, split.list)
}

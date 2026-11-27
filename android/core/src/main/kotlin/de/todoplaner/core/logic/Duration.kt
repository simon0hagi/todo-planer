package de.todoplaner.core.logic

import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.model.Task
import java.time.Duration
import kotlin.math.roundToInt

/*
 * Dauer: Eingabe in Stunden, Summe der Unteraufgaben, Restzeit im Planer – LOGIK.md Abschnitt 18 (W16).
 */

/** Ergebnis von [parseDuration]. */
sealed interface ParsedDuration {
    /** Leerer Text: keine Dauer. */
    data object Empty : ParsedDuration

    /** Keine erlaubte Form oder außerhalb von 5–1440 min. */
    data object Invalid : ParsedDuration

    data class Minutes(val value: Int) : ParsedDuration
}

/** Bereich von `durationMin` (DATENMODELL). */
const val DURATION_MIN = 5
const val DURATION_MAX = 1440

private val MINUTES = Regex("""^(\d{1,4})\s*(?:min|m)?$""")
private val HOURS = Regex("""^(\d{1,2})(?:[.,](\d{1,2}))?\s*(?:h|std)$""")
private val HOURS_MINUTES = Regex("""^(\d{1,2})\s*(?:h|std)\s*(\d{1,2})\s*(?:min|m)?$""")
private val CLOCK = Regex("""^(\d{1,2})\s*:\s*(\d{2})$""")

/** Minuten aus dem Text ohne Bereichsprüfung; `null` = keine erlaubte Form. */
private fun parseForm(text: String): Int? {
    MINUTES.matchEntire(text)?.let { return it.groupValues[1].toInt() }
    HOURS.matchEntire(text)?.let { m ->
        val hours = m.groupValues[1].toInt()
        val frac = m.groupValues[2]
        if (frac.isEmpty()) return hours * 60
        val den = if (frac.length == 1) 10.0 else 100.0
        // Gerundet auf ganze Minuten; bei höchstens 2 Nachkommastellen gibt es keinen Gleichstand.
        return hours * 60 + (frac.toInt() * 60 / den).roundToInt()
    }
    (HOURS_MINUTES.matchEntire(text) ?: CLOCK.matchEntire(text))?.let { m ->
        val minutes = m.groupValues[2].toInt()
        return if (minutes <= 59) m.groupValues[1].toInt() * 60 + minutes else null
    }
    return null
}

/**
 * Minuten aus dem Dauer-Feld ohne Bereichsprüfung; `null` = keine erlaubte Form (auch leer). Für
 * die Fehlermeldung: „nicht erkannt“ gegenüber „außerhalb von 5 min bis 24 h“.
 */
fun parseDurationForm(text: String): Int? = parseForm(text.trim().lowercase())

/**
 * Liest das Dauer-Feld des Editors: `90`, `45 min`, `1,5 h`, `2std`, `1h30`, `1 h 30 min`, `1:30`.
 * Leer → [ParsedDuration.Empty]; keine erlaubte Form oder außerhalb von 5–1440 min → [ParsedDuration.Invalid].
 */
fun parseDuration(text: String): ParsedDuration {
    val t = text.trim().lowercase()
    if (t.isEmpty()) return ParsedDuration.Empty
    val minutes = parseForm(t) ?: return ParsedDuration.Invalid
    return if (minutes in DURATION_MIN..DURATION_MAX) ParsedDuration.Minutes(minutes) else ParsedDuration.Invalid
}

/** `45 min`, `2 h`, `1 h 30 min`, auch über 24 h (`26 h 15 min`). Für [min] ≥ 1. */
fun formatDuration(min: Int): String {
    val h = min / 60
    val m = min % 60
    if (h == 0) return "$m min"
    return if (m == 0) "$h h" else "$h h $m min"
}

private fun openSubtasks(data: DataSnapshot, id: String): List<Task> =
    data.tasks.filter { it.parentId == id && !it.deleted && it.completedAt == null }

private fun effectiveOf(task: Task, data: DataSnapshot): Int? {
    task.durationMin?.let { return it }
    if (task.parentId != null) return null
    val durations = openSubtasks(data, task.id).mapNotNull { it.durationMin }
    return if (durations.isEmpty()) null else durations.sum()
}

private fun taskOf(data: DataSnapshot, id: String): Task? =
    data.tasks.firstOrNull { it.id == id }?.takeIf { !it.deleted }

/**
 * Wirksame Dauer: eigenes `durationMin`, sonst (bei einer Hauptaufgabe) die Summe der offenen,
 * nicht gelöschten Unteraufgaben mit Dauer. Unbekannt/gelöscht oder ohne Dauer → `null`.
 */
fun effectiveDuration(data: DataSnapshot, id: String): Int? = taskOf(data, id)?.let { effectiveOf(it, data) }

/**
 * Restzeit im Planer: wirksame Dauer minus die Längen der zugehörigen nicht gelöschten Blöcke
 * (auch vergangener), nicht unter 0. Zugehörig sind die Blöcke der Aufgabe und bei einer
 * Hauptaufgabe die ihrer Unteraufgaben: mit eigener Dauer aller nicht gelöschten, mit Summe nur
 * der offenen. Ohne wirksame Dauer → `null`.
 */
fun remainingDuration(data: DataSnapshot, id: String): Int? {
    val task = taskOf(data, id) ?: return null
    val effective = effectiveOf(task, data) ?: return null
    val owners = mutableSetOf(task.id)
    if (task.parentId == null) {
        val subtasks = if (task.durationMin != null) {
            data.tasks.filter { it.parentId == task.id && !it.deleted }
        } else {
            openSubtasks(data, task.id)
        }
        subtasks.forEach { owners += it.id }
    }
    var plannedMs = 0L
    for (b in data.timeBlocks) {
        if (b.deleted || b.taskId !in owners) continue
        val length = Duration.between(b.startAt, b.endAt).toMillis()
        if (length > 0) plannedMs += length
    }
    return maxOf(0, effective - (plannedMs / 60_000).toInt())
}

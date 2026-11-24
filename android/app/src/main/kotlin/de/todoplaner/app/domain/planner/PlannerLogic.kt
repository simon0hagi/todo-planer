package de.todoplaner.app.domain.planner

import de.todoplaner.core.logic.inboxView
import de.todoplaner.core.logic.isStarted
import de.todoplaner.core.logic.todayView
import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.model.Task
import de.todoplaner.core.model.TimeBlock
import java.time.DayOfWeek
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.temporal.TemporalAdjusters
import kotlin.math.roundToInt

/*
 * Reine Logik des Planers (keine Uhr, kein Compose): Tage, Raster, Segmente, Spalten.
 *
 * Regel für Zeitzonen und Sommerzeit ("Wanduhr-Raster"):
 * - Das Raster zeigt jeden Tag als 24 Stunden lokaler Uhrzeit (0:00–24:00), auch die Tage mit
 *   23 oder 25 echten Stunden. Die Lage eines Zeitpunkts im Raster ist seine lokale Uhrzeit.
 * - Raster → Zeitpunkt (Ablegen, Verschieben, Dialog): `LocalDateTime.atZone(zone)`. Gibt es die
 *   Uhrzeit nicht (Frühjahr, 02:00–03:00), gilt die um die Lücke spätere Zeit (02:15 → 03:15).
 *   Gibt es sie doppelt (Herbst), gilt die erste. Das entspricht LOGIK.md, Abschnitt 3.
 * - Verschieben erhält die echte Dauer (`endAt - startAt`). Ein neuer Block bekommt die Dauer
 *   in echten Minuten ab seinem Beginn.
 * - Die gezeichnete Höhe ist die Differenz der lokalen Uhrzeiten. Am 23-h-Tag wirkt ein Block
 *   über die Lücke also 1 h länger, am 25-h-Tag 1 h kürzer, als er dauert. Läge das lokale Ende
 *   dadurch nicht nach dem lokalen Beginn (nur in der doppelten Stunde möglich), wird die echte
 *   Dauer gezeichnet.
 * - Ein Block über Mitternacht erscheint an jedem Tag, den er berührt: am Starttag bis 24:00,
 *   am Folgetag ab 0:00. Endet er genau um 0:00, erscheint er am Folgetag nicht.
 */

const val SNAP_MIN = 15
const val MINUTES_PER_DAY = 1440
const val MIN_BLOCK_MIN = 15
const val MAX_BLOCK_MIN = 1440

enum class PlannerMode(val dayCount: Int) { DAY(1), THREE_DAYS(3), WEEK(7) }

/** Rundet auf das nächste Vielfache von [step] (halbe Schritte nach oben). */
fun snapMinutes(minutes: Int, step: Int = SNAP_MIN): Int =
    Math.floorDiv(minutes * 2 + step, step * 2) * step

/** Wie [snapMinutes], aber für Pixelrechnung mit Kommazahlen. */
fun snapMinutes(minutes: Float, step: Int = SNAP_MIN): Int = (minutes / step).roundToInt() * step

/** Lokale Uhrzeit von [instant] als Minute des Tages (0–1439). */
fun minuteOfDay(instant: Instant, zone: ZoneId): Int {
    val time = instant.atZone(zone).toLocalTime()
    return time.hour * 60 + time.minute
}

/**
 * Zeitpunkt zu Tag und Minute im Raster ([minute] 0–1440; 1440 = 0:00 des Folgetags).
 * Lücke → spätere Zeit, doppelte Stunde → erste (siehe Kopf der Datei).
 */
fun resolveLocal(date: LocalDate, minute: Int, zone: ZoneId): Instant =
    date.atStartOfDay().plusMinutes(minute.toLong()).atZone(zone).toInstant()

/**
 * Ende eines Blocks, wenn sein unterer Rand auf [minute] am Tag [date] gezogen wird. Liegt das
 * so bestimmte Ende nicht nach [start] (doppelte Stunde), gilt das zweite Vorkommen der Uhrzeit;
 * das Ergebnis liegt immer [MIN_BLOCK_MIN] bis [MAX_BLOCK_MIN] Minuten nach [start].
 */
fun resolveEnd(start: Instant, date: LocalDate, minute: Int, zone: ZoneId): Instant {
    val local: LocalDateTime = date.atStartOfDay().plusMinutes(minute.toLong())
    var end = local.atZone(zone).toInstant()
    if (!end.isAfter(start)) end = local.atZone(zone).withLaterOffsetAtOverlap().toInstant()
    val min = start.plus(Duration.ofMinutes(MIN_BLOCK_MIN.toLong()))
    val max = start.plus(Duration.ofMinutes(MAX_BLOCK_MIN.toLong()))
    return when {
        end.isBefore(min) -> min
        end.isAfter(max) -> max
        else -> end
    }
}

/** Erster Tag der Woche von [date]; [weekStart] 1 = Montag, 7 = Sonntag. */
fun weekStartOf(date: LocalDate, weekStart: Int): LocalDate {
    val first = if (weekStart == 7) DayOfWeek.SUNDAY else DayOfWeek.MONDAY
    return date.with(TemporalAdjusters.previousOrSame(first))
}

/** Angezeigte Tage: Tag = [anchor]; 3 Tage = ab [anchor]; Woche = die Woche, in der [anchor] liegt. */
fun visibleDays(anchor: LocalDate, mode: PlannerMode, weekStart: Int): List<LocalDate> {
    val first = if (mode == PlannerMode.WEEK) weekStartOf(anchor, weekStart) else anchor
    return List(mode.dayCount) { first.plusDays(it.toLong()) }
}

/** Anker nach „vor“ ([direction] = 1) bzw. „zurück“ (−1): um so viele Tage, wie angezeigt werden. */
fun shiftAnchor(anchor: LocalDate, mode: PlannerMode, direction: Int): LocalDate =
    anchor.plusDays(mode.dayCount.toLong() * direction)

/** Der Teil eines Blocks, der an einem Tag liegt. Minuten sind lokale Uhrzeit (0–1440). */
data class BlockSegment(
    val block: TimeBlock,
    val dayIndex: Int,
    val startMin: Int,
    val endMin: Int,
    /** Der Block beginnt an diesem Tag (sonst Fortsetzung vom Vortag). */
    val startsHere: Boolean,
    /** Der Block endet an diesem Tag (sonst geht er über Mitternacht weiter). */
    val endsHere: Boolean,
    val column: Int = 0,
    val columnCount: Int = 1,
)

/**
 * Segmente aller nicht gelöschten [blocks] an den [days], mit Spalten für Überlappungen.
 * Sortiert nach Tag, Beginn, id.
 */
fun daySegments(blocks: List<TimeBlock>, days: List<LocalDate>, zone: ZoneId): List<BlockSegment> {
    val result = ArrayList<BlockSegment>()
    days.forEachIndexed { index, day ->
        val dayStart = day.atStartOfDay(zone).toInstant()
        val dayEnd = day.plusDays(1).atStartOfDay(zone).toInstant()
        val ofDay = ArrayList<BlockSegment>()
        for (block in blocks) {
            if (block.deleted || !block.endAt.isAfter(block.startAt)) continue
            if (!block.startAt.isBefore(dayEnd) || !block.endAt.isAfter(dayStart)) continue
            val startsHere = !block.startAt.isBefore(dayStart)
            val endsHere = !block.endAt.isAfter(dayEnd)
            val startMin = if (startsHere) minuteOfDay(block.startAt, zone) else 0
            var endMin = when {
                !endsHere || block.endAt == dayEnd -> MINUTES_PER_DAY
                else -> minuteOfDay(block.endAt, zone)
            }
            if (endMin <= startMin) {
                // Nur in der doppelten Herbststunde: echte Dauer zeichnen.
                val from = if (startsHere) block.startAt else dayStart
                val real = Duration.between(from, block.endAt).toMinutes().toInt()
                endMin = (startMin + real.coerceAtLeast(1)).coerceAtMost(MINUTES_PER_DAY)
            }
            ofDay += BlockSegment(block, index, startMin, endMin, startsHere, endsHere)
        }
        result += assignColumns(ofDay)
    }
    return result
}

/**
 * Verteilt die Segmente eines Tages auf Spalten: Segmente, die sich (direkt oder über andere)
 * überlappen, bilden eine Gruppe und teilen sich die Breite; jedes bekommt die erste freie Spalte.
 * Für die Überlappung zählt eine Mindesthöhe von [minVisibleMin], damit auch sehr kurze Blöcke
 * nebeneinander statt übereinander stehen.
 */
fun assignColumns(segments: List<BlockSegment>, minVisibleMin: Int = MIN_BLOCK_MIN): List<BlockSegment> {
    fun end(s: BlockSegment) = maxOf(s.endMin, s.startMin + minVisibleMin)
    val sorted = segments.sortedWith(
        compareBy<BlockSegment> { it.startMin }.thenByDescending { end(it) }.thenBy { it.block.id },
    )
    val result = ArrayList<BlockSegment>(sorted.size)
    var group = ArrayList<BlockSegment>()
    var columnEnds = ArrayList<Int>()
    var groupEnd = Int.MIN_VALUE

    fun flush() {
        val count = columnEnds.size
        group.forEach { result += it.copy(columnCount = count) }
        group = ArrayList()
        columnEnds = ArrayList()
    }

    for (segment in sorted) {
        if (group.isNotEmpty() && segment.startMin >= groupEnd) flush()
        var column = columnEnds.indexOfFirst { it <= segment.startMin }
        if (column < 0) {
            column = columnEnds.size
            columnEnds += end(segment)
        } else {
            columnEnds[column] = end(segment)
        }
        groupEnd = if (group.isEmpty()) end(segment) else maxOf(groupEnd, end(segment))
        group += segment.copy(column = column)
    }
    if (group.isNotEmpty()) flush()
    return result
}

/** Dauer in Minuten für einen neuen Block: `durationMin` der Aufgabe, sonst die Vorgabe. */
fun newBlockDuration(task: Task, defaultBlockMin: Int): Int =
    (task.durationMin ?: defaultBlockMin).coerceIn(1, MAX_BLOCK_MIN)

/** Beginn und Ende eines neuen Blocks, der an [date] bei [startMin] abgelegt wird. */
fun newBlockRange(date: LocalDate, startMin: Int, durationMin: Int, zone: ZoneId): Pair<Instant, Instant> {
    val start = resolveLocal(date, startMin.coerceIn(0, MINUTES_PER_DAY - 1), zone)
    return start to start.plus(Duration.ofMinutes(durationMin.coerceIn(1, MAX_BLOCK_MIN).toLong()))
}

/**
 * Neuer Beginn und neues Ende, wenn ein Block um [dayDelta] Tage und [minuteDelta] Minuten
 * verschoben wird (gerechnet in lokaler Uhrzeit ab seinem Beginn). Der neue Beginn rastet auf
 * [SNAP_MIN] ein und bleibt innerhalb seines Tages (0:00–23:45); die echte Dauer bleibt.
 */
fun movedBlockRange(block: TimeBlock, dayDelta: Int, minuteDelta: Int, zone: ZoneId): Pair<Instant, Instant> {
    val date = block.startAt.atZone(zone).toLocalDate().plusDays(dayDelta.toLong())
    val minute = snapMinutes(minuteOfDay(block.startAt, zone) + minuteDelta)
        .coerceIn(0, MINUTES_PER_DAY - SNAP_MIN)
    val start = resolveLocal(date, minute, zone)
    return start to start.plus(Duration.between(block.startAt, block.endAt))
}

/** Erste Stunde des Rasters: [plannerStartHour], früher nur, wenn sonst etwas abgeschnitten würde. */
fun gridStartHour(plannerStartHour: Int, earliestMinutes: Iterable<Int>): Int {
    val earliest = earliestMinutes.minOrNull() ?: return plannerStartHour.coerceIn(0, 23)
    return minOf(plannerStartHour, earliest / 60).coerceIn(0, 23)
}

/**
 * Vorschlag für den Beginn im Dialog „Einplanen …“: heute die nächste volle Viertelstunde
 * (höchstens 23:45), sonst 9:00 bzw. die erste Stunde des Planers, wenn die später liegt.
 */
fun suggestedStartMinute(date: LocalDate, today: LocalDate, nowMinute: Int, plannerStartHour: Int): Int =
    if (date == today) {
        ((nowMinute + SNAP_MIN) / SNAP_MIN * SNAP_MIN).coerceAtMost(MINUTES_PER_DAY - SNAP_MIN)
    } else {
        maxOf(plannerStartHour, 9) * 60
    }

enum class CandidateGroup { OVERDUE, TODAY, DUE_IN_VIEW, INBOX, SEARCH }

data class Candidate(val task: Task, val group: CandidateGroup)

/**
 * Aufgaben für die Einplan-Liste.
 *
 * Ohne Suchtext: sichtbare Aufgaben aus Überfällig, Heute, mit Deadline an einem der angezeigten
 * [days] und aus dem Eingang (in dieser Reihenfolge, jede nur einmal) – ohne solche, die an einem
 * der angezeigten Tage schon einen Block haben.
 *
 * Mit Suchtext: alle sichtbaren Aufgaben, deren Titel ihn enthält (auch schon eingeplante, damit
 * eine Aufgabe einen weiteren Block bekommen kann), nach Titel sortiert.
 *
 * In beiden Fällen nur Aufgaben, die am Tag [today] gestartet sind („Sichtbar ab“, LOGIK.md 16).
 * Schon vorhandene Zeitblöcke nicht gestarteter Aufgaben zeigt das Raster weiter.
 */
fun planningCandidates(
    data: DataSnapshot,
    today: LocalDate,
    days: List<LocalDate>,
    zone: ZoneId,
    query: String = "",
): List<Candidate> {
    val byId = data.tasks.associateBy { it.id }
    fun visible(task: Task): Boolean {
        if (task.deleted || task.completedAt != null) return false
        if (!isStarted(task, task.parentId?.let(byId::get), today)) return false
        val parent = task.parentId ?: return true
        return byId[parent]?.let { !it.deleted && it.completedAt == null } == true
    }

    val needle = query.trim()
    if (needle.isNotEmpty()) {
        return byId.values
            .filter { visible(it) && it.title.contains(needle, ignoreCase = true) }
            .sortedWith(compareBy<Task>({ it.title.lowercase() }, { it.id }))
            .map { Candidate(it, CandidateGroup.SEARCH) }
    }

    val daySet = days.toSet()
    val planned = data.timeBlocks
        .filter { !it.deleted && it.startAt.atZone(zone).toLocalDate() in daySet }
        .map { it.taskId }
        .toSet()
    val todayLists = todayView(data, today, zone)
    val dueInView = byId.values
        .filter { visible(it) && it.deadlineDate in daySet }
        .sortedWith(compareBy<Task>({ it.deadlineDate }, { it.priority }, { it.sortOrder }, { it.id }))
        .map { it.id }

    val seen = HashSet<String>()
    val result = ArrayList<Candidate>()
    fun add(ids: List<String>, group: CandidateGroup) {
        for (id in ids) {
            val task = byId[id] ?: continue
            if (id in planned || !seen.add(id)) continue
            result += Candidate(task, group)
        }
    }
    add(todayLists.overdue, CandidateGroup.OVERDUE)
    add(todayLists.today, CandidateGroup.TODAY)
    add(dueInView, CandidateGroup.DUE_IN_VIEW)
    add(inboxView(data, today), CandidateGroup.INBOX)
    return result
}

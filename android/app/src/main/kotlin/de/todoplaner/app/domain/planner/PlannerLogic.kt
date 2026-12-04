package de.todoplaner.app.domain.planner

import de.todoplaner.core.logic.effectiveDuration
import de.todoplaner.core.logic.isStarted
import de.todoplaner.core.logic.remainingDuration
import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.model.Record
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
 *   Gibt es sie doppelt (Herbst), gilt die erste. Das entspricht LOGIC.md, Abschnitt 3.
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

/** [dayCount] angezeigte Tage, [shiftDays] Schritt beim Blättern (3 Tage: ein Tag, W22). */
enum class PlannerMode(val dayCount: Int, val shiftDays: Int) { DAY(1, 1), THREE_DAYS(3, 1), WEEK(7, 7) }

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

/** Anker nach „vor“ ([direction] = 1) bzw. „zurück“ (−1); die 3-Tage-Ansicht rückt um einen Tag (W22). */
fun shiftAnchor(anchor: LocalDate, mode: PlannerMode, direction: Int): LocalDate =
    anchor.plusDays(mode.shiftDays.toLong() * direction)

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

/** Sortierung der Ablage (AP27, W7): „Deadline“ (Vorgabe) oder „Priorität“. */
enum class TraySort { DEADLINE, PRIORITY }

data class Candidate(
    val task: Task,
    /** Unteraufgabe direkt unter ihrer Elternaufgabe (eingerückt). */
    val indent: Boolean = false,
    /** Titel der Elternaufgabe, wenn sie nicht in der Liste steht („Umzug › Kartons“). */
    val parentTitle: String? = null,
    /** Restzeit in Minuten (`remainingDuration`, W16) bei Aufgaben mit wirksamer Dauer, sonst `null`. */
    val remainingMin: Int? = null,
    /** W24: the missed block (not checked off, ends last) if the task is missed, else `null`. */
    val missed: TimeBlock? = null,
)

/** Länge eines Blocks in Minuten (echte Dauer). */
fun blockMinutes(block: TimeBlock): Int =
    maxOf(0, Math.round(Duration.between(block.startAt, block.endAt).toMillis() / 60_000.0).toInt())

/** Order of “ends last”: end, then start, then id (only for a stable choice on ties). */
private val endsLast = compareBy<TimeBlock>({ it.endAt }, { it.startAt }, { it.id })

/**
 * W24 (UI-GUIDE “Requirements for AP32”): the missed block of the task [taskId], or `null` if the
 * task is not missed. Missed means: the task has at least one own non-deleted block, all of them are
 * over (`endAt` ≤ [now]; a running block is not over) and at least one is not checked off
 * (`doneAt` = `null`, W25). Only the task's own blocks count, also for parent tasks. The result is
 * the non-checked-off block that ends last.
 */
fun missedBlock(data: DataSnapshot, taskId: String, now: Instant): TimeBlock? =
    missedOf(data.timeBlocks.filter { !it.deleted && it.taskId == taskId }, now)

private fun missedOf(own: List<TimeBlock>, now: Instant): TimeBlock? {
    if (own.isEmpty() || own.any { it.endAt.isAfter(now) }) return null
    return own.filter { it.doneAt == null }.maxWithOrNull(endsLast)
}

/** [missedBlock] for all tasks at once: task id → missed block (only missed tasks). */
fun missedBlocks(data: DataSnapshot, now: Instant): Map<String, TimeBlock> =
    data.timeBlocks
        .filter { !it.deleted }
        .groupBy { it.taskId }
        .mapNotNull { (taskId, own) -> missedOf(own, now)?.let { taskId to it } }
        .toMap()

/**
 * Länge eines neuen Blocks aus der Ablage: die Restzeit (`remainingDuration`, LOGIC.md 18), solange
 * sie größer als 0 ist; ohne wirksame Dauer die Vorgabe [defaultBlockMin]; ist schon alles eingeplant
 * (Restzeit 0, nur über die Suche erreichbar), die wirksame Dauer. Höchstens 24 h.
 * W24: with [now], a missed task without remaining time gets the length of its missed block.
 */
fun newBlockMinutes(data: DataSnapshot, taskId: String, defaultBlockMin: Int, now: Instant? = null): Int {
    val remaining = remainingDuration(data, taskId)
    if (remaining != null && remaining > 0) return remaining.coerceIn(1, MAX_BLOCK_MIN)
    val missed = now?.let { missedBlock(data, taskId, it) }
    if (missed != null) return blockMinutes(missed).coerceIn(1, MAX_BLOCK_MIN)
    return (effectiveDuration(data, taskId) ?: defaultBlockMin).coerceIn(1, MAX_BLOCK_MIN)
}

/**
 * Aufgaben für die Ablage „Einplanen“ (UI-LEITFADEN, Vorgaben für AP27 und AP29).
 *
 * Ohne Suchtext: alle sichtbaren, am Tag [today] gestarteten offenen Aufgaben **und Unteraufgaben**
 * aus dem Eingang und nicht archivierten Projekten, mit oder ohne Deadline. Ausgenommen sind
 * Aufgaben mit wirksamer Dauer und Restzeit 0 (`remainingDuration`, zählt bei einer Hauptaufgabe
 * auch Blöcke ihrer Unteraufgaben), und Aufgaben ohne wirksame Dauer, die an einem der angezeigten
 * [days] schon einen Block haben (Tag des lokalen Beginns). Sortiert nach [sort]; Unteraufgaben stehen direkt unter ihrer Elternaufgabe,
 * fehlt diese, mit ihrem Titel als Vorsatz an ihrem eigenen Sortierplatz.
 *
 * Mit Suchtext: alle sichtbaren, gestarteten Aufgaben, deren Titel ihn enthält (auch schon
 * eingeplante, damit eine Aufgabe einen weiteren Block bekommen kann), nach Titel sortiert.
 * Schon vorhandene Zeitblöcke nicht gestarteter Aufgaben zeigt das Raster weiter.
 *
 * W24: with [now], a missed task ([missedBlock]) is in the tray even if the rules above would
 * exclude it (remaining time 0, or a block on a displayed day), and every candidate carries its
 * missed block (also in the search). Without [now] nothing counts as missed.
 */
fun planningCandidates(
    data: DataSnapshot,
    today: LocalDate,
    days: List<LocalDate>,
    zone: ZoneId,
    query: String = "",
    sort: TraySort = TraySort.DEADLINE,
    now: Instant? = null,
): List<Candidate> {
    val missed: Map<String, TimeBlock> = now?.let { missedBlocks(data, it) }.orEmpty()
    val byId = data.tasks.associateBy { it.id }
    fun visible(task: Task): Boolean {
        if (task.deleted || task.completedAt != null) return false
        if (!isStarted(task, task.parentId?.let(byId::get), today)) return false
        val parent = task.parentId ?: return true
        return byId[parent]?.let { !it.deleted && it.completedAt == null } == true
    }
    fun parentTitleOf(task: Task): String? = task.parentId?.let { byId[it]?.title }

    val needle = query.trim()
    if (needle.isNotEmpty()) {
        return byId.values
            .filter { visible(it) && it.title.contains(needle, ignoreCase = true) }
            .sortedWith(compareBy<Task>({ it.title.lowercase() }, { it.id }))
            .map { Candidate(it, parentTitle = parentTitleOf(it), remainingMin = remainingDuration(data, it.id), missed = missed[it.id]) }
    }

    // Ordner: Eingang zuerst, dann Projekte in ihrer Reihenfolge; archivierte und gelöschte fehlen.
    val folderRank = HashMap<String?, Int>().apply { put(null, 0) }
    data.projects
        .filter { !it.deleted && !it.archived }
        .sortedWith(compareBy({ it.sortOrder }, { it.id }))
        .forEachIndexed { i, p -> folderRank[p.id] = i + 1 }

    val daySet = days.toSet()
    val plannedInView = data.timeBlocks
        .filter { !it.deleted && it.startAt.atZone(zone).toLocalDate() in daySet }
        .map { it.taskId }
        .toSet()

    val remaining = HashMap<String, Int?>()
    val included = byId.values.filter { task ->
        if (!visible(task) || task.projectId !in folderRank) return@filter false
        val rest = remainingDuration(data, task.id)
        remaining[task.id] = rest
        when {
            task.id in missed -> true
            rest == null -> task.id !in plannedInView
            else -> rest > 0
        }
    }

    val byDeadline = compareBy<Task>(
        { if (it.deadlineDate != null && it.deadlineDate!! < today) 0 else 1 },
        { if (it.deadlineDate == null) 1 else 0 },
        { it.deadlineDate },
        { it.priority },
        { folderRank[it.projectId] ?: 0 },
        { it.sortOrder },
        { it.id },
    )
    val comparator = if (sort == TraySort.PRIORITY) compareBy<Task> { it.priority }.then(byDeadline) else byDeadline

    val ids = included.map { it.id }.toSet()
    val children = included.filter { it.parentId != null && it.parentId in ids }.groupBy { it.parentId!! }
    val top = included.filter { it.parentId == null || it.parentId !in ids }
    val result = ArrayList<Candidate>()
    for (task in top.sortedWith(comparator)) {
        result += Candidate(task, parentTitle = parentTitleOf(task), remainingMin = remaining[task.id], missed = missed[task.id])
        for (child in children[task.id].orEmpty().sortedWith(comparator)) {
            result += Candidate(child, indent = true, remainingMin = remaining[child.id], missed = missed[child.id])
        }
    }
    return result
}

/** Schlüssel des Eingangs beim Merken von auf/zu (AP28, W15); sonst Projekt- bzw. Abschnitts-id. */
const val INBOX_GROUP_KEY = "inbox"

enum class TrayGroupKind { INBOX, PROJECT, SECTION }

/** Gruppe der Ablage (AP28, W15): Ordner (Eingang bzw. Projekt) oder Abschnitt darin. */
data class TrayGroup<T>(
    /** `inbox`, Projekt- bzw. Abschnitts-id; Schlüssel für auf/zu. */
    val key: String,
    val kind: TrayGroupKind,
    /** Projekt- bzw. Abschnittsname; beim Eingang leer (die Oberfläche zeigt „Eingang“). */
    val name: String,
    /** Farbschlüssel des Projekts; `null` beim Eingang und bei Abschnitten. */
    val color: String?,
    /** Einträge ohne Abschnitt (Ordner) bzw. des Abschnitts, in der Reihenfolge der Ablage. */
    val items: List<T>,
    /** Nur bei Ordnern: Abschnitte mit Einträgen, in Abschnitts-Reihenfolge. */
    val sections: List<TrayGroup<T>> = emptyList(),
) {
    /** Anzahl der Einträge, beim Ordner samt seiner Abschnitte. */
    val count: Int get() = items.size + sections.sumOf { it.count }

    fun <R> mapItems(transform: (T) -> R): TrayGroup<R> =
        TrayGroup(key, kind, name, color, items.map(transform), sections.map { it.mapItems(transform) })
}

/**
 * Gruppiert die Ablage (AP28, W15): Eingang zuerst, dann die nicht archivierten Projekte in ihrer
 * Reihenfolge; im Projekt zuerst die Aufgaben ohne Abschnitt, dann je Abschnitt eine Untergruppe in
 * Abschnitts-Reihenfolge. Gruppen ohne Einträge fehlen. Eine Unteraufgabe gehört in die Gruppe ihrer
 * Elternaufgabe (auch wenn diese nicht in der Ablage steht). Innerhalb einer Gruppe bleibt die
 * Reihenfolge von [candidates] (Sortierung aus [planningCandidates], deren Ordner-Kriterium in einer
 * Gruppe nichts mehr bewirkt). Abschnitte, die es nicht (mehr) gibt, zählen als „ohne Abschnitt“.
 */
fun groupCandidates(data: DataSnapshot, candidates: List<Candidate>): List<TrayGroup<Candidate>> {
    val byId = data.tasks.associateBy { it.id }
    val projects = data.projects
        .filter { !it.deleted && !it.archived }
        .sortedWith(compareBy({ it.sortOrder }, { it.id }))
    val active = projects.map { it.id }.toSet()
    val sections = data.sections.filter { !it.deleted && it.projectId in active }.associateBy { it.id }

    // Ort einer Aufgabe: Projekt und Abschnitt der Elternaufgabe, sonst die eigenen.
    val folderItems = LinkedHashMap<String?, MutableList<Candidate>>()
    val sectionItems = HashMap<String, MutableList<Candidate>>()
    for (c in candidates) {
        val parent = c.task.parentId?.let(byId::get)
        val owner = if (parent != null && (parent.projectId == null || parent.projectId in active)) parent else c.task
        val projectId = owner.projectId
        if (projectId != null && projectId !in active) continue
        val section = owner.sectionId?.let(sections::get)
        if (projectId != null && section != null && section.projectId == projectId) {
            sectionItems.getOrPut(section.id) { ArrayList() } += c
        } else {
            folderItems.getOrPut(projectId) { ArrayList() } += c
        }
    }

    val result = ArrayList<TrayGroup<Candidate>>()
    folderItems[null]?.let { result += TrayGroup(INBOX_GROUP_KEY, TrayGroupKind.INBOX, "", null, it) }
    for (p in projects) {
        val subgroups = sections.values
            .filter { it.projectId == p.id && !sectionItems[it.id].isNullOrEmpty() }
            .sortedWith(compareBy({ it.sortOrder }, { it.id }))
            .map { TrayGroup(it.id, TrayGroupKind.SECTION, it.name, null, sectionItems.getValue(it.id).toList()) }
        val own = folderItems[p.id].orEmpty().toList()
        if (own.isNotEmpty() || subgroups.isNotEmpty()) {
            result += TrayGroup(p.id, TrayGroupKind.PROJECT, p.name, p.color, own, subgroups)
        }
    }
    return result
}

/**
 * Klappt [key] auf bzw. zu (gemerkte zugeklappte Gruppen, AP28). Mit [known] (alle Schlüssel, die
 * es noch gibt) fallen gemerkte Schlüssel gelöschter Ordner und Abschnitte weg.
 */
fun toggleCollapsedKey(keys: Set<String>, key: String, known: Set<String>? = null): Set<String> {
    val kept = keys.filter { known == null || it in known || it == key }.toSet()
    return if (key in kept) kept - key else kept + key
}

/** Alle Schlüssel, die es noch gibt: Eingang, nicht gelöschte Projekte (auch archivierte) und Abschnitte. */
fun knownGroupKeys(data: DataSnapshot): Set<String> =
    buildSet {
        add(INBOX_GROUP_KEY)
        data.projects.filter { !it.deleted }.forEach { add(it.id) }
        data.sections.filter { !it.deleted }.forEach { add(it.id) }
    }

/** Erste Länge beim Aufteilen (W10): 15-min-Schritte, 15 min bis Blocklänge − 15 min. */
fun splitOptions(blockMin: Int): List<Int> =
    if (blockMin < 2 * SNAP_MIN) emptyList() else (SNAP_MIN..blockMin - SNAP_MIN step SNAP_MIN).toList()

/** Vorgabe beim Aufteilen: die Hälfte, auf 15 min gerundet, innerhalb der erlaubten Werte. */
fun defaultSplitMinutes(blockMin: Int): Int? {
    val options = splitOptions(blockMin)
    if (options.isEmpty()) return null
    val half = Math.round(blockMin / 2.0 / SNAP_MIN).toInt() * SNAP_MIN
    return half.coerceIn(options.first(), options.last())
}

/**
 * „Aufteilen …“ (W10): Der Block wird auf [firstMin] gekürzt, der Rest geht über die Restzeit in die
 * Ablage. Hat die Aufgabe keine wirksame Dauer (W16: weder eigene noch Summe der Unteraufgaben), wird
 * `durationMin` auf die bisherige Blocklänge gesetzt. Liefert die Änderungen (Block, ggf. Aufgabe)
 * oder eine leere Liste, wenn [firstMin] nicht erlaubt ist.
 */
fun splitBlockChanges(data: DataSnapshot, block: TimeBlock, task: Task, firstMin: Int): List<Record> {
    val length = blockMinutes(block)
    if (firstMin !in splitOptions(length)) return emptyList()
    val shortened = block.copy(endAt = block.startAt.plus(Duration.ofMinutes(firstMin.toLong())))
    return if (effectiveDuration(data, task.id) == null) listOf(shortened, task.copy(durationMin = length)) else listOf(shortened)
}

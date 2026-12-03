package de.todoplaner.app.domain.planner

/** Rechteck im Raster (Pixel, Ursprung oben links im Rasterinhalt). */
data class GridRect(val left: Float, val top: Float, val right: Float, val bottom: Float) {
    val width: Float get() = right - left
    val height: Float get() = bottom - top
    fun contains(x: Float, y: Float): Boolean = x >= left && x < right && y >= top && y < bottom
}

/** Wo eine Berührung im Raster gelandet ist. */
sealed interface GridHit {
    val segment: BlockSegment

    /** Auf dem Block: langes Drücken verschiebt. */
    data class Body(override val segment: BlockSegment) : GridHit

    /** Am unteren Rand eines Blocks, der an diesem Tag endet: Ziehen ändert die Dauer. */
    data class ResizeHandle(override val segment: BlockSegment) : GridHit
}

/**
 * Umrechnung Zeit ↔ Pixel für das Raster. x läuft über Zeitspalte ([gutter]) und Tagesspalten,
 * y über die Minuten ab [startHour]. Reine Rechnung, damit sie ohne Gerät testbar ist.
 */
data class PlannerGeometry(
    val startHour: Int,
    val hourHeight: Float,
    val gutter: Float,
    val dayWidth: Float,
    val dayCount: Int,
    /** Mindesthöhe eines gezeichneten Blocks. */
    val minBlockHeight: Float,
    /** Höhe der Zone am unteren Rand, in der Ziehen die Dauer ändert. */
    val handleHeight: Float,
    /** Abstand zwischen nebeneinander liegenden Blöcken. */
    val gap: Float = 0f,
) {
    private val startMin: Int get() = startHour * 60
    private val pxPerMin: Float get() = hourHeight / 60f

    val contentHeight: Float get() = (MINUTES_PER_DAY - startMin) * pxPerMin
    val contentWidth: Float get() = gutter + dayWidth * dayCount

    fun minuteToY(minute: Int): Float = (minute - startMin) * pxPerMin

    /** Minute des Tages zu y (nicht eingerastet), begrenzt auf den Bereich des Rasters. */
    fun yToMinute(y: Float): Float =
        (startMin + y / pxPerMin).coerceIn(startMin.toFloat(), MINUTES_PER_DAY.toFloat())

    fun pixelsToMinutes(dy: Float): Float = dy / pxPerMin

    /** Tagesspalte unter x; links und rechts außerhalb zählt die nächste Spalte. */
    fun dayIndexAt(x: Float): Int {
        if (dayWidth <= 0f || x < gutter) return 0
        return ((x - gutter) / dayWidth).toInt().coerceIn(0, dayCount - 1)
    }

    fun dayLeft(dayIndex: Int): Float = gutter + dayIndex * dayWidth

    /** Rechteck für einen Bereich in einer Spalte von [columnCount] eines Tages. */
    fun rect(dayIndex: Int, startMin: Int, endMin: Int, column: Int = 0, columnCount: Int = 1): GridRect {
        val slot = dayWidth / columnCount
        val left = dayLeft(dayIndex) + column * slot
        val top = minuteToY(startMin)
        val bottom = maxOf(minuteToY(endMin), top + minBlockHeight)
        return GridRect(left, top, left + slot - gap, bottom)
    }

    fun rect(segment: BlockSegment): GridRect =
        rect(segment.dayIndex, segment.startMin, segment.endMin, segment.column, segment.columnCount)

    /** Der oberste Treffer bei (x, y); spätere Segmente liegen über früheren. */
    fun hitTest(segments: List<BlockSegment>, x: Float, y: Float): GridHit? {
        val segment = segments.lastOrNull { rect(it).contains(x, y) } ?: return null
        val r = rect(segment)
        val handle = minOf(handleHeight, r.height / 2f)
        return if (segment.endsHere && y >= r.bottom - handle) GridHit.ResizeHandle(segment) else GridHit.Body(segment)
    }
}

/** Width of the priority bar on the left of a block (dp). */
const val BLOCK_BAR_DP = 4f

/** W25: touch target of the circle in a block (dp), at least 40 dp and inside the block. */
const val BLOCK_CIRCLE_TARGET_DP = 40f

/** What fits into a drawn block (W25, W27). */
data class BlockLayout(
    val titleLines: Int,
    val showTime: Boolean,
    /** W27: line „Projekt · Abschnitt“ / Inbox. */
    val showOrigin: Boolean,
    /** W25: circle to check off the block. */
    val showCircle: Boolean,
)

/**
 * Lines and circle of a block of [heightDp] × [widthDp] (UI-GUIDE “Requirements for AP32”):
 * the title always stays; if there is too little height, the origin line goes first, then the
 * time line (a second title line only when everything else fits). The circle needs its whole
 * touch target inside the block (next to the priority bar); otherwise it is dropped and the menu
 * remains. Blocks of completed tasks never get a circle.
 */
fun blockLayout(heightDp: Float, widthDp: Float, completed: Boolean): BlockLayout = BlockLayout(
    titleLines = if (heightDp >= 80f) 2 else 1,
    showTime = heightDp >= 40f,
    showOrigin = heightDp >= 56f,
    showCircle = !completed && heightDp >= BLOCK_CIRCLE_TARGET_DP && widthDp >= BLOCK_BAR_DP + BLOCK_CIRCLE_TARGET_DP,
)

/** Ziel beim Ziehen: Tagesspalte und Bereich in Minuten (lokale Uhrzeit, eingerastet). */
data class GridTarget(val dayIndex: Int, val startMin: Int, val endMin: Int)

/** Neue Aufgabe über (x, y): Beginn rastet ein, bleibt im Raster; Ende für die Vorschau bei 24:00 gekappt. */
fun PlannerGeometry.newBlockTarget(x: Float, y: Float, durationMin: Int): GridTarget {
    val start = snapMinutes(yToMinute(y)).coerceIn(startHour * 60, MINUTES_PER_DAY - SNAP_MIN)
    return GridTarget(dayIndexAt(x), start, minOf(start + durationMin, MINUTES_PER_DAY))
}

/**
 * Block verschieben: Der Finger ging von [fromX] nach [toX] und um [dy] nach unten (einschließlich
 * dessen, was das Raster inzwischen gescrollt hat). Liefert Tagesversatz und neuen Beginn
 * (eingerastet, zwischen erster Rasterstunde und 23:45; ein Block, der schon vor der ersten
 * Rasterstunde beginnt, darf dort bleiben).
 */
fun PlannerGeometry.moveTarget(blockStartMin: Int, fromX: Float, toX: Float, dy: Float): Pair<Int, Int> {
    val dayDelta = dayIndexAt(toX) - dayIndexAt(fromX)
    val lowest = minOf(startHour * 60, snapMinutes(blockStartMin))
    val start = snapMinutes(blockStartMin + pixelsToMinutes(dy)).coerceIn(lowest, MINUTES_PER_DAY - SNAP_MIN)
    return dayDelta to start
}

/** Dauer ziehen: neues Ende unter y, mindestens [MIN_BLOCK_MIN] nach [segmentStartMin], höchstens 24:00. */
fun PlannerGeometry.resizeTarget(segmentStartMin: Int, y: Float): Int =
    snapMinutes(yToMinute(y)).coerceIn(minOf(segmentStartMin + MIN_BLOCK_MIN, MINUTES_PER_DAY), MINUTES_PER_DAY)

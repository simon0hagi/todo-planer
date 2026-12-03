package de.todoplaner.app.ui.planner

import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.input.pointer.AwaitPointerEventScope
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.PointerEventTimeoutCancellationException
import androidx.compose.ui.input.pointer.PointerInputChange
import androidx.compose.ui.input.pointer.pointerInput
import de.todoplaner.app.domain.planner.GridHit
import de.todoplaner.app.domain.planner.GridTarget
import de.todoplaner.app.domain.planner.MINUTES_PER_DAY
import de.todoplaner.app.domain.planner.PlannerGeometry
import de.todoplaner.app.domain.planner.moveTarget
import de.todoplaner.app.domain.planner.newBlockTarget
import de.todoplaner.app.domain.planner.resizeTarget
import de.todoplaner.app.domain.planner.snapMinutes

/** Was gerade gezogen wird. */
sealed interface DragSource {
    /** Aufgabe aus der Einplan-Liste: Loslassen im Raster legt einen Block an. */
    data class NewTask(val candidate: CandidateUi) : DragSource

    /** Block nach langem Drücken: verschieben, auch auf einen anderen Tag. */
    data class Move(val block: BlockUi) : DragSource

    /** Unterer Rand eines Blocks: Dauer ändern. */
    data class Resize(val block: BlockUi) : DragSource
}

/** Womit eine Berührung beginnt; [immediate] = ohne langes Drücken (Griff am unteren Rand). */
data class DragStart(val source: DragSource, val immediate: Boolean)

/**
 * Zustand des Ziehens im Planer. Eine einzige Gestenerkennung liegt über Raster und Einplan-Liste
 * ([plannerDragGestures]); sie arbeitet in Wurzelkoordinaten, damit Scrollen des Rasters während
 * des Ziehens die Rechnung nicht verfälscht. Raster und Liste melden hier ihre Lage an.
 */
@Stable
class PlannerDragState {
    var source by mutableStateOf<DragSource?>(null)
        private set

    /** Finger in Wurzelkoordinaten. */
    var pointer by mutableStateOf(Offset.Zero)
        private set
    private var startPointer = Offset.Zero
    private var startScroll = 0

    /** Der Finger war schon einmal im Inneren des Rasters (erst dann scrollt es am Rand mit). */
    var enteredGrid = false
        private set

    /** Lage der Fläche mit der Gestenerkennung in Wurzelkoordinaten. */
    var origin = Offset.Zero

    /** Sichtbarer Ausschnitt des Rasters in Wurzelkoordinaten. */
    var gridBounds by mutableStateOf(Rect.Zero)
    var geometry: PlannerGeometry? = null
    var blocks: List<BlockUi> = emptyList()
    var scroll: () -> Int = { 0 }

    /** Sichtbarer Bereich der Einplan-Liste und ihre Zeilen (Aufgaben-id → Lage). */
    var trayBounds = Rect.Zero
    val rowBounds = HashMap<String, Rect>()

    /** Lage der Erledigt-Ringe je Zeile (W21): Drücken darauf startet kein Ziehen. */
    val ringBounds = HashMap<String, Rect>()
    var candidates: List<CandidateUi> = emptyList()

    /** W25: touch targets of the circles in the blocks ([BlockUi.key] → bounds); pressing them starts no drag. */
    val circleBounds = HashMap<String, Rect>()

    /** Was unter [position] (Wurzelkoordinaten) gezogen werden kann. */
    fun hit(position: Offset): DragStart? {
        val g = geometry
        if (g != null && gridBounds.contains(position)) {
            if (circleBounds.values.any { it.contains(position) }) return null
            val hit = g.hitTest(blocks.map { it.segment }, position.x - gridBounds.left, position.y - gridBounds.top + scroll())
                ?: return null
            // hitTest liefert das Segment zurück, also dieselbe Instanz wie in [blocks].
            val block = blocks.firstOrNull { it.segment === hit.segment } ?: return null
            return when (hit) {
                is GridHit.Body -> DragStart(DragSource.Move(block), immediate = false)
                is GridHit.ResizeHandle -> DragStart(DragSource.Resize(block), immediate = true)
            }
        }
        if (trayBounds.contains(position)) {
            val id = rowBounds.entries.firstOrNull { it.value.contains(position) }?.key ?: return null
            if (ringBounds[id]?.contains(position) == true) return null
            val candidate = candidates.firstOrNull { it.taskId == id } ?: return null
            return DragStart(DragSource.NewTask(candidate), immediate = false)
        }
        return null
    }

    fun begin(source: DragSource, position: Offset) {
        startPointer = position
        startScroll = scroll()
        pointer = position
        enteredGrid = source !is DragSource.NewTask
        this.source = source
    }

    fun moveTo(position: Offset) {
        pointer = position
        if (!enteredGrid && gridBounds.deflate(EDGE_ARM_PX).contains(position)) enteredGrid = true
    }

    fun end() {
        source = null
    }

    /**
     * Wo der gezogene Gegenstand gerade landen würde; `null` = nirgends (Aufgabe außerhalb des
     * Rasters). Bei [DragSource.Move] kann der Tag außerhalb der angezeigten Tage liegen.
     */
    fun target(geometry: PlannerGeometry, scroll: Int): GridTarget? {
        val x = pointer.x - gridBounds.left
        val y = pointer.y - gridBounds.top + scroll
        return when (val s = source) {
            null -> null
            is DragSource.NewTask ->
                if (gridBounds.contains(pointer)) geometry.newBlockTarget(x, y, s.candidate.blockMin) else null
            is DragSource.Move -> {
                val dy = (pointer.y - startPointer.y) + (scroll - startScroll)
                val (dayDelta, start) = geometry.moveTarget(s.block.blockStartMin, startPointer.x - gridBounds.left, x, dy)
                val startDay = s.block.segment.dayIndex - if (s.block.segment.startsHere) 0 else 1
                GridTarget(startDay + dayDelta, start, minOf(start + s.block.blockDurationMin, MINUTES_PER_DAY))
            }
            is DragSource.Resize ->
                GridTarget(s.block.segment.dayIndex, s.block.segment.startMin, geometry.resizeTarget(s.block.segment.startMin, y))
        }
    }

    private companion object {
        const val EDGE_ARM_PX = 48f
    }
}

/** Was beim Loslassen zu tun ist. */
sealed interface DropAction {
    data class Schedule(val taskId: String, val dayIndex: Int, val startMin: Int) : DropAction
    data class MoveBy(val blockId: String, val dayDelta: Int, val minuteDelta: Int) : DropAction
    data class Resize(val blockId: String, val dayIndex: Int, val endMin: Int) : DropAction
}

/** Übersetzt Quelle und Ziel in eine Aktion; `null`, wenn sich nichts ändert. */
fun dropAction(source: DragSource, target: GridTarget?, dayCount: Int): DropAction? {
    target ?: return null
    return when (source) {
        is DragSource.NewTask ->
            if (target.dayIndex in 0 until dayCount) DropAction.Schedule(source.candidate.taskId, target.dayIndex, target.startMin) else null
        is DragSource.Move -> {
            val segment = source.block.segment
            val dayDelta = target.dayIndex - (segment.dayIndex - if (segment.startsHere) 0 else 1)
            // Ohne Bewegung bleibt auch ein Block mit krummem Beginn (10:07), wo er ist.
            if (dayDelta == 0 && target.startMin == snapMinutes(source.block.blockStartMin)) null
            else DropAction.MoveBy(source.block.blockId, dayDelta, target.startMin - source.block.blockStartMin)
        }
        is DragSource.Resize ->
            if (target.endMin == source.block.segment.endMin) null
            else DropAction.Resize(source.block.blockId, target.dayIndex, target.endMin)
    }
}

/**
 * Gestenerkennung des Planers über Raster und Einplan-Liste.
 *
 * - Langes Drücken auf eine Aufgabe oder einen Block hebt an ([onLift]), danach folgt das Ziehen.
 * - Am unteren Rand eines Blocks beginnt das Ziehen sofort (nach der üblichen Mindestbewegung).
 *
 * Solange gezogen wird, verbraucht die Erkennung die Bewegungen schon im ersten Durchlauf
 * (`Initial`), damit weder das Scrollen noch das Antippen darunter reagieren.
 */
fun Modifier.plannerDragGestures(
    drag: PlannerDragState,
    onLift: () -> Unit,
    onDrop: (DragSource) -> Unit,
): Modifier = pointerInput(drag) {
    awaitEachGesture {
        val down = awaitFirstDown(requireUnconsumed = false)
        val start = drag.hit(down.position + drag.origin) ?: return@awaitEachGesture
        try {
            if (!start.immediate) {
                if (!awaitLongPress(down)) return@awaitEachGesture
                drag.begin(start.source, down.position + drag.origin)
                onLift()
            }
            while (true) {
                val event = awaitPointerEvent(PointerEventPass.Initial)
                val change = event.changes.firstOrNull { it.id == down.id } ?: break
                if (!change.pressed) {
                    val source = drag.source
                    if (source != null) {
                        change.consume()
                        onDrop(source)
                    }
                    break
                }
                if (drag.source == null) {
                    // Griff am unteren Rand: erst nach der Mindestbewegung, damit Antippen das Menü öffnet.
                    if ((change.position - down.position).getDistance() <= viewConfiguration.touchSlop) continue
                    drag.begin(start.source, down.position + drag.origin)
                }
                drag.moveTo(change.position + drag.origin)
                change.consume()
            }
        } finally {
            drag.end()
        }
    }
}

/** Wartet auf langes Drücken; `false`, wenn vorher losgelassen, bewegt oder (vom Scrollen) verbraucht wurde. */
private suspend fun AwaitPointerEventScope.awaitLongPress(down: PointerInputChange): Boolean =
    try {
        withTimeout(viewConfiguration.longPressTimeoutMillis) {
            while (true) {
                val event = awaitPointerEvent(PointerEventPass.Main)
                val change = event.changes.firstOrNull { it.id == down.id } ?: return@withTimeout false
                if (!change.pressed || change.isConsumed) return@withTimeout false
                if ((change.position - down.position).getDistance() > viewConfiguration.touchSlop) return@withTimeout false
            }
            @Suppress("UNREACHABLE_CODE")
            false
        }
    } catch (_: PointerEventTimeoutCancellationException) {
        true
    }

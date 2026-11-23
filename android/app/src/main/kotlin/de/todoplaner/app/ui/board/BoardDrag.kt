package de.todoplaner.app.ui.board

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

data class CardBounds(val sectionId: String?, val full: Rect, val visible: Rect)

/**
 * Zustand des Ziehens im Board. Eine einzige Gestenerkennung liegt über dem ganzen Board
 * ([boardDragGestures]) und rechnet in Wurzelkoordinaten; Spalten und Karten melden dafür ihre
 * Lage an ([columnBounds], [cardBounds]). So stört Scrollen während des Ziehens die Rechnung nicht.
 */
@Stable
class BoardDragState {
    /** Gezogene Karte oder `null`. */
    var draggingId by mutableStateOf<String?>(null)
        private set

    /** Finger in Wurzelkoordinaten. */
    var pointer by mutableStateOf(Offset.Zero)
        private set

    /** Abstand des Fingers zur linken oberen Ecke der Karte beim Anheben. */
    var grab = Offset.Zero
        private set
    var cardWidth = 0f
        private set

    var target by mutableStateOf<CardTarget?>(null)
        private set

    /** Lage der Fläche mit der Gestenerkennung (Wurzelkoordinaten). */
    var bounds = Rect.Zero

    /** Spalte (Abschnitts-id, `null` = ohne Abschnitt) → Lage; Reihenfolge wie angezeigt. */
    val columnBounds = LinkedHashMap<String?, Rect>()

    /** Karte → Spalte, ganze Lage (auch weggescrollt) und sichtbarer Teil (nur der lässt sich greifen). */
    val cardBounds = HashMap<String, CardBounds>()

    fun hit(position: Offset): String? =
        cardBounds.entries.firstOrNull { it.value.visible.contains(position) }?.key

    fun begin(id: String, position: Offset) {
        val card = cardBounds[id]?.full ?: return
        grab = position - card.topLeft
        cardWidth = card.width
        pointer = position
        draggingId = id
        updateTarget()
    }

    fun moveTo(position: Offset) {
        pointer = position
        updateTarget()
    }

    /** Ziel neu bestimmen, z. B. nachdem Spalten gescrollt sind oder „Ohne Abschnitt“ erschienen ist. */
    fun updateTarget() {
        val id = draggingId ?: return
        val geometry = columnBounds.map { (sectionId, rect) ->
            ColumnGeometry(
                sectionId = sectionId,
                bounds = rect.toBox(),
                cards = cardBounds.entries
                    .filter { it.value.sectionId == sectionId }
                    .sortedBy { it.value.full.top }
                    .map { it.key to it.value.full.toBox() },
            )
        }
        target = targetAt(geometry, pointer.x, pointer.y, id)
    }

    fun end() {
        draggingId = null
        target = null
    }

    private fun Rect.toBox() = Box(left, top, right, bottom)
}

/**
 * Langes Drücken auf eine Karte hebt sie an (wie im Planer und in der Liste), dann ziehen.
 * Vor dem langen Drücken scrollt der Finger das Board bzw. die Spalte. Solange gezogen wird,
 * verbraucht die Erkennung die Bewegungen schon im ersten Durchlauf (`Initial`), damit weder
 * Scrollen noch Antippen darunter reagieren.
 */
fun Modifier.boardDragGestures(
    drag: BoardDragState,
    enabled: Boolean,
    onLift: () -> Unit,
    onDrop: (taskId: String, target: CardTarget) -> Unit,
): Modifier = if (!enabled) this else pointerInput(drag) {
    awaitEachGesture {
        val down = awaitFirstDown(requireUnconsumed = false)
        val origin = drag.bounds.topLeft
        val id = drag.hit(down.position + origin) ?: return@awaitEachGesture
        try {
            if (!awaitLongPress(down)) return@awaitEachGesture
            drag.begin(id, down.position + origin)
            onLift()
            while (true) {
                val event = awaitPointerEvent(PointerEventPass.Initial)
                val change = event.changes.firstOrNull { it.id == down.id } ?: break
                if (!change.pressed) {
                    change.consume()
                    drag.updateTarget()
                    drag.target?.let { onDrop(id, it) }
                    break
                }
                drag.moveTo(change.position + origin)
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

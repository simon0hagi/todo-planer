package de.todoplaner.app.ui.list

import androidx.compose.foundation.gestures.scrollBy
import androidx.compose.foundation.lazy.LazyListItemInfo
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalDensity
import de.todoplaner.app.domain.DragLevel
import de.todoplaner.app.domain.INDENT_DP
import de.todoplaner.app.domain.dragLevel
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

/**
 * Umsortieren per langem Drücken + Ziehen innerhalb einer Geschwistergruppe (S9).
 *
 * Während des Ziehens hält der Zustand eine eigene Reihenfolge der Listeneinträge ([items]);
 * beim Ziehen einer Aufgabe der obersten Ebene werden Unteraufgaben ausgeblendet, damit die
 * Gruppe zusammenhängend ist. Beim Loslassen meldet [onDrop] die neue Reihenfolge der Gruppe.
 *
 * AP27 (W14): Die waagerechte Richtung wählt die Ebene ([level]); nach rechts gezogen wird eine
 * Hauptaufgabe Unteraufgabe der Zeile darüber, nach links eine Unteraufgabe wieder Hauptaufgabe
 * ([onLevelDrop] mit der id der Zeile direkt über der Einfügestelle).
 */
class DragReorderState(
    private val listState: LazyListState,
    private val scope: CoroutineScope,
    private val pxPerDp: Float,
    private val onDrop: (taskId: String, orderedGroupIds: List<String>) -> Unit,
    private val onLevelDrop: (taskId: String, level: DragLevel, aboveId: String?) -> Unit = { _, _, _ -> },
) {
    var items by mutableStateOf<List<ListItem>?>(null)
        private set
    var draggingKey by mutableStateOf<String?>(null)
        private set
    private var group: String? = null
    private var originalGroupIds: List<String> = emptyList()
    private var draggedDelta by mutableFloatStateOf(0f)
    private var draggedDx = 0f
    private var draggedRow: TaskRowUi? = null
    private var initialOffset = 0

    /** Ebene beim Ziehen (W14); die gezogene Zeile springt sichtbar um eine Einrückung. */
    var level by mutableStateOf(DragLevel.SAME)
        private set

    /** Waagerechte Verschiebung der gezogenen Zeile in Pixeln (zeigt die Ebene). */
    val levelShift: Float
        get() = when (level) {
            DragLevel.CHILD -> (INDENT_DP + 8) * pxPerDp
            DragLevel.MAIN -> -(INDENT_DP + 8) * pxPerDp
            DragLevel.SAME -> 0f
        }

    private fun currentInfo(): LazyListItemInfo? =
        draggingKey?.let { key -> listState.layoutInfo.visibleItemsInfo.firstOrNull { it.key == key } }

    /** Verschiebung des gezogenen Eintrags in Pixeln. */
    val translation: Float
        get() = currentInfo()?.let { initialOffset + draggedDelta - it.offset } ?: 0f

    fun start(y: Float, source: List<ListItem>): Boolean {
        val viewportY = y.toInt() + listState.layoutInfo.viewportStartOffset
        val info = listState.layoutInfo.visibleItemsInfo
            .firstOrNull { viewportY in it.offset..(it.offset + it.size) } ?: return false
        val row = (source.firstOrNull { it.key == info.key } as? ListItem.Row)?.task ?: return false
        val groupKey = row.groupKey ?: return false
        group = groupKey
        draggingKey = row.key
        draggedRow = row
        initialOffset = info.offset
        draggedDelta = 0f
        draggedDx = 0f
        level = DragLevel.SAME
        items = if (row.isSubtask) source else source.filterNot { it is ListItem.Row && it.task.isSubtask }
        originalGroupIds = groupIds(source, groupKey)
        return true
    }

    private fun groupOf(key: Any): String? =
        (items?.firstOrNull { it.key == key } as? ListItem.Row)?.task?.groupKey

    fun drag(dy: Float, dx: Float = 0f) {
        val list = items ?: return
        val key = draggingKey ?: return
        draggedDelta += dy
        draggedDx += dx
        draggedRow?.let { row ->
            var next = dragLevel(draggedDx / pxPerDp, row.isSubtask, !row.isSubtask && !row.hasChildren)
            // Über der obersten Hauptaufgabe gibt es keine Einrückung.
            if (next == DragLevel.CHILD && aboveId(list, key) == null) next = DragLevel.SAME
            level = next
        }
        val info = currentInfo() ?: return
        val start = info.offset + translation
        val middle = (start + info.size / 2f).toInt()
        val target = listState.layoutInfo.visibleItemsInfo.firstOrNull {
            it.key != key && middle in it.offset..(it.offset + it.size) && groupOf(it.key) == group
        }
        if (target != null) {
            val from = list.indexOfFirst { it.key == key }
            val to = list.indexOfFirst { it.key == target.key }
            // Mehrere Bewegungen können zwischen zwei Bildern eintreffen. Solange die Liste nach dem
            // letzten Tausch noch nicht neu angeordnet ist, zeigt layoutInfo die alten Plätze; ein
            // weiterer Tausch würde den ersten nur zurückdrehen.
            val layoutIsCurrent = info.index == from && target.index == to
            if (from >= 0 && to >= 0 && layoutIsCurrent) {
                val firstVisible = listState.firstVisibleItemIndex
                val firstOffset = listState.firstVisibleItemScrollOffset
                items = list.toMutableList().apply { add(to, removeAt(from)) }
                if (from == firstVisible || to == firstVisible) {
                    scope.launch { listState.scrollToItem(firstVisible, firstOffset) }
                }
            }
        } else {
            val viewportEnd = listState.layoutInfo.viewportEndOffset
            val edge = 96f
            val overBottom = start + info.size - (viewportEnd - edge)
            val overTop = (listState.layoutInfo.viewportStartOffset + edge) - start
            when {
                overBottom > 0 -> scope.launch { listState.scrollBy(overBottom.coerceAtMost(40f)) }
                overTop > 0 -> scope.launch { listState.scrollBy(-overTop.coerceAtMost(40f)) }
            }
        }
    }

    fun end() {
        val key = draggingKey
        val list = items
        val groupKey = group
        if (key != null && list != null && groupKey != null) {
            val ids = groupIds(list, groupKey)
            val id = (list.first { it.key == key } as ListItem.Row).task.id
            val above = aboveId(list, key)
            if (level == DragLevel.MAIN || (level == DragLevel.CHILD && above != null)) {
                onLevelDrop(id, level, above)
                items = null
            } else if (ids != originalGroupIds) {
                onDrop(id, ids)
                // [items] bleibt bis zur nächsten Datenänderung stehen (verhindert kurzes Zurückspringen).
            } else {
                items = null
            }
        }
        draggingKey = null
        draggedRow = null
        draggedDelta = 0f
        draggedDx = 0f
        level = DragLevel.SAME
        group = null
    }

    /** id der Aufgabe direkt über dem gezogenen Eintrag in seiner Gruppe (in der aktuellen Reihenfolge). */
    private fun aboveId(list: List<ListItem>, key: String): String? {
        val groupKey = group ?: return null
        val rows = list.filterIsInstance<ListItem.Row>().filter { it.task.groupKey == groupKey }
        val at = rows.indexOfFirst { it.key == key }
        return if (at > 0) rows[at - 1].task.id else null
    }

    private fun groupIds(list: List<ListItem>, groupKey: String): List<String> =
        list.filterIsInstance<ListItem.Row>().filter { it.task.groupKey == groupKey }.map { it.task.id }

    fun cancel() {
        draggingKey = null
        draggedRow = null
        draggedDx = 0f
        level = DragLevel.SAME
        draggedDelta = 0f
        group = null
        items = null
    }

    /** Nach einer Datenänderung wieder die Einträge aus dem ViewModel zeigen. */
    fun reset() {
        if (draggingKey == null) items = null
    }
}

@Composable
fun rememberDragReorderState(
    listState: LazyListState,
    onDrop: (taskId: String, orderedGroupIds: List<String>) -> Unit,
    onLevelDrop: (taskId: String, level: DragLevel, aboveId: String?) -> Unit = { _, _, _ -> },
): DragReorderState {
    val scope = rememberCoroutineScope()
    val density = LocalDensity.current.density
    val currentOnDrop by rememberUpdatedState(onDrop)
    val currentOnLevelDrop by rememberUpdatedState(onLevelDrop)
    return remember(listState, density) {
        DragReorderState(listState, scope, density, { id, ids -> currentOnDrop(id, ids) }) { id, level, above ->
            currentOnLevelDrop(id, level, above)
        }
    }
}

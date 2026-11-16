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
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

/**
 * Umsortieren per langem Drücken + Ziehen innerhalb einer Geschwistergruppe (S9).
 *
 * Während des Ziehens hält der Zustand eine eigene Reihenfolge der Listeneinträge ([items]);
 * beim Ziehen einer Aufgabe der obersten Ebene werden Unteraufgaben ausgeblendet, damit die
 * Gruppe zusammenhängend ist. Beim Loslassen meldet [onDrop] die neue Reihenfolge der Gruppe.
 */
class DragReorderState(
    private val listState: LazyListState,
    private val scope: CoroutineScope,
    private val onDrop: (taskId: String, orderedGroupIds: List<String>) -> Unit,
) {
    var items by mutableStateOf<List<ListItem>?>(null)
        private set
    var draggingKey by mutableStateOf<String?>(null)
        private set
    private var group: String? = null
    private var originalGroupIds: List<String> = emptyList()
    private var draggedDelta by mutableFloatStateOf(0f)
    private var initialOffset = 0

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
        initialOffset = info.offset
        draggedDelta = 0f
        items = if (row.isSubtask) source else source.filterNot { it is ListItem.Row && it.task.isSubtask }
        originalGroupIds = groupIds(source, groupKey)
        return true
    }

    private fun groupOf(key: Any): String? =
        (items?.firstOrNull { it.key == key } as? ListItem.Row)?.task?.groupKey

    fun drag(dy: Float) {
        val list = items ?: return
        val key = draggingKey ?: return
        draggedDelta += dy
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
            if (ids != originalGroupIds) {
                onDrop(id, ids)
                // [items] bleibt bis zur nächsten Datenänderung stehen (verhindert kurzes Zurückspringen).
            } else {
                items = null
            }
        }
        draggingKey = null
        draggedDelta = 0f
        group = null
    }

    private fun groupIds(list: List<ListItem>, groupKey: String): List<String> =
        list.filterIsInstance<ListItem.Row>().filter { it.task.groupKey == groupKey }.map { it.task.id }

    fun cancel() {
        draggingKey = null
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
): DragReorderState {
    val scope = rememberCoroutineScope()
    val currentOnDrop by rememberUpdatedState(onDrop)
    return remember(listState) { DragReorderState(listState, scope) { id, ids -> currentOnDrop(id, ids) } }
}

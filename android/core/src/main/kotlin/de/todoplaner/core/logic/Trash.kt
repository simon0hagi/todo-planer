package de.todoplaner.core.logic

import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.model.Project
import de.todoplaner.core.model.Record
import de.todoplaner.core.model.RecordRef
import de.todoplaner.core.model.Task
import de.todoplaner.core.model.TrashEntry
import de.todoplaner.core.model.TrashKind
import java.time.Duration
import java.time.Instant

/*
 * Papierkorb (O18) – docs/LOGIC.md Abschnitt 14. Gegenstück zu web/src/core/trash.ts.
 *
 * Eine **Wurzel** ist eine gelöschte Aufgabe oder ein gelöschtes Projekt, die der Nutzer selbst
 * gelöscht hat; was sie dabei mitnahm, ist ihre **Gruppe**. Seit AP20 erkennt man die Gruppe an
 * `deletedWith`. Ältere Löschungen (ohne `deletedWith`) erkennt man an den Folgen nach
 * „Löschen mit Folgen“ mit genau demselben `updatedAt`. Grabsteine sind ungültig und kommen in
 * den Daten nicht vor. `updatedAt` setzen diese Funktionen nicht (LOGIC.md 7).
 */

/** Gelöschtes bleibt so lange im Papierkorb. */
const val TRASH_DAYS = 30L

private val TRASH_WINDOW: Duration = Duration.ofDays(TRASH_DAYS)

/** Erste Fundstelle je id; bei doppelter id bevorzugt die nicht gelöschte (wie `deleteCascade` im Web). */
private fun <T : Record> pick(list: List<T>, id: String): T? =
    list.firstOrNull { it.id == id && !it.deleted } ?: list.firstOrNull { it.id == id }

/** Die gelöschte Aufgabe bzw. das gelöschte Projekt [id]; sonst `null`. */
private fun deletedRoot(data: DataSnapshot, id: String): Record? =
    ((pick(data.projects, id) as Record?) ?: pick(data.tasks, id))?.takeIf { it.deleted }

private fun allRecords(data: DataSnapshot): List<List<Record>> = listOf(
    data.projects, data.sections, data.tasks, data.labels, data.reminders, data.timeBlocks,
    data.completions, data.filters, data.templates, listOfNotNull(data.settings),
)

/** Die Datensätze der Gruppe von [id] (unsortiert, jeder höchstens einmal). */
private fun groupRecords(data: DataSnapshot, id: String): List<Record> {
    val root = deletedRoot(data, id) ?: return emptyList()
    val found = LinkedHashMap<Pair<String, String>, Record>()
    fun add(r: Record) {
        found.putIfAbsent(r.type to r.id, r)
    }
    add(root)

    if (root.deletedWith != null) {
        for (list in allRecords(data)) for (r in list) if (r.deleted && r.deletedWith == id) add(r)
        return found.values.toList()
    }

    // Altbestand: Folgen, die gelöscht sind, kein `deletedWith` haben und genau dasselbe `updatedAt`.
    fun same(r: Record) = r.deleted && r.deletedWith == null && r.updatedAt == root.updatedAt
    val tasks = ArrayList<Task>()
    if (root is Project) {
        data.sections.filter { it.projectId == id && same(it) }.forEach(::add)
        tasks += data.tasks.filter { it.projectId == id && same(it) }
    } else if (root is Task) {
        tasks += root
        tasks += data.tasks.filter { it.parentId == id && same(it) }
    }
    tasks.forEach(::add)
    val taskIds = tasks.map { it.id }.toSet()
    data.reminders.filter { it.taskId in taskIds && same(it) }.forEach(::add)
    data.timeBlocks.filter { it.taskId in taskIds && same(it) }.forEach(::add)
    return found.values.toList()
}

private fun sortedByTypeAndId(records: Collection<Record>): List<Record> =
    records.sortedWith(compareBy<Record> { it.type }.thenBy { it.id })

/**
 * Die Gruppe des gelöschten Datensatzes [id], er selbst eingeschlossen, sortiert nach `type`, dann
 * `id`. Unbekannt, nicht gelöscht oder weder Aufgabe noch Projekt → leere Liste.
 */
fun deletionGroup(data: DataSnapshot, id: String): List<RecordRef> =
    sortedByTypeAndId(groupRecords(data, id)).map { RecordRef(it.type, it.id) }

/**
 * Holt alles zurück, was mit demselben Löschen verschwunden ist (LOGIC.md 14):
 * - die ganze Gruppe von [id] (`deleted = false`, ohne `deletedWith`),
 * - bei einer Unteraufgabe mit gelöschter Elternaufgabe auch deren Gruppe; fehlt die Elternaufgabe
 *   ganz, wird die Unteraufgabe eigenständig (`parentId = null`).
 * Gelöschte Projekte und Abschnitte einer wiederhergestellten Aufgabe bleiben gelöscht. Sortiert
 * nach `type`, dann `id`; jeder Datensatz höchstens einmal.
 */
fun restoreCascade(data: DataSnapshot, id: String): List<Record> {
    val changed = LinkedHashMap<Pair<String, String>, Record>()
    val visited = HashSet<String>()

    fun restore(rootId: String) {
        if (!visited.add(rootId)) return // schützt vor Zyklen in parentId
        val group = groupRecords(data, rootId)
        for (r in group) changed.putIfAbsent(r.type to r.id, withDeletion(r, false, null))
        val root = group.firstOrNull { it is Task && it.id == rootId } as Task? ?: return
        val parentId = root.parentId ?: return
        val parent = pick(data.tasks, parentId)
        when {
            parent == null -> {
                val key = Task.TYPE to root.id
                changed[key] = (changed.getValue(key) as Task).copy(parentId = null)
            }
            parent.deleted -> restore(parent.id)
        }
    }

    restore(id)
    return sortedByTypeAndId(changed.values)
}

/** Wurzel nach LOGIC.md 14: selbst gelöscht, nicht von Elternaufgabe oder Projekt mitgenommen. */
private fun isRoot(r: Record, tasks: Map<String, Task>, projects: Map<String, Project>): Boolean {
    r.deletedWith?.let { return it == r.id }
    if (r !is Task) return true
    fun tookIt(owner: Record?) =
        owner != null && owner.deleted && owner.deletedWith == null && owner.updatedAt == r.updatedAt
    return !tookIt(r.parentId?.let(tasks::get)) && !tookIt(r.projectId?.let(projects::get))
}

/**
 * Einträge des Papierkorbs: Wurzeln mit `updatedAt` ≥ [now] − 30 × 24 h (Zukunft zählt mit),
 * sortiert nach `deletedAt` absteigend, dann `id` aufsteigend.
 */
fun trashView(data: DataSnapshot, now: Instant): List<TrashEntry> {
    val cutoff = now.minus(TRASH_WINDOW)
    val tasks = HashMap<String, Task>().apply { data.tasks.forEach { putIfAbsent(it.id, it) } }
    val projects = HashMap<String, Project>().apply { data.projects.forEach { putIfAbsent(it.id, it) } }
    val entries = ArrayList<TrashEntry>()
    fun consider(r: Record, kind: TrashKind) {
        if (!r.deleted || r.updatedAt < cutoff || !isRoot(r, tasks, projects)) return
        entries += TrashEntry(kind, r.id, r.updatedAt)
    }
    data.projects.forEach { consider(it, TrashKind.PROJECT) }
    data.tasks.forEach { consider(it, TrashKind.TASK) }
    return entries.sortedWith { a, b -> b.deletedAt.compareTo(a.deletedAt).takeIf { it != 0 } ?: a.id.compareTo(b.id) }
}

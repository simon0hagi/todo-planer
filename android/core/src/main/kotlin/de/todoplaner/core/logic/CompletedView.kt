package de.todoplaner.core.logic

import de.todoplaner.core.model.CompletedEntry
import de.todoplaner.core.model.CompletedGroup
import de.todoplaner.core.model.CompletedKind
import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.model.Task
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/*
 * Erledigt-Ansicht (O17) – docs/LOGIC.md Abschnitt 13.
 *
 * Einträge sind erledigte Aufgaben (auch Unteraufgaben und Aufgaben in archivierten Projekten) und
 * nicht gelöschte `completion`-Datensätze vorhandener Aufgaben. Eine Unteraufgabe zählt nur, wenn
 * ihre Elternaufgabe vorhanden und nicht gelöscht ist. Sortiert nach `at` absteigend, dann `id`.
 */

/** Wochenanfang = der letzte Tag ≤ [today] mit dem ISO-Wochentag [weekStart] (1 = Mo, 7 = So). */
fun weekStartOf(today: LocalDate, weekStart: Int): LocalDate =
    today.minusDays(Math.floorMod(today.dayOfWeek.value - weekStart, 7).toLong())

/** Gruppe zu einem Zeitpunkt (LOGIC.md 13, Tabelle „Gruppe“). */
fun completedGroup(at: Instant, today: LocalDate, zone: ZoneId, weekStart: Int): CompletedGroup {
    val d = localDate(at, zone)
    return when {
        d >= today -> CompletedGroup.TODAY
        d == today.minusDays(1) -> CompletedGroup.YESTERDAY
        d >= weekStartOf(today, weekStart) -> CompletedGroup.WEEK
        else -> CompletedGroup.OLDER
    }
}

/**
 * [projectFilter]: `null` = alle, [INBOX_CRITERION] = Eingang (wie `inboxView`), sonst eine
 * Projekt-id. Maßgeblich ist die `projectId` der Aufgabe selbst, auch bei Unteraufgaben.
 */
fun completedView(
    data: DataSnapshot,
    today: LocalDate,
    zone: ZoneId,
    weekStart: Int,
    projectFilter: String?,
): List<CompletedEntry> {
    val byId = TaskIndex(data.tasks).byId
    val liveProjects = data.projects.filter { !it.deleted }.map { it.id }.toSet()

    fun counts(t: Task): Boolean {
        if (t.deleted) return false
        val parentId = t.parentId ?: return true
        return byId[parentId]?.deleted == false
    }
    fun matchesProject(t: Task): Boolean = when (projectFilter) {
        null -> true
        INBOX_CRITERION -> t.projectId == null || t.projectId !in liveProjects
        else -> t.projectId == projectFilter
    }

    data class Raw(val kind: CompletedKind, val id: String, val taskId: String, val at: Instant)

    val raw = ArrayList<Raw>()
    for (t in data.tasks) {
        val at = t.completedAt ?: continue
        if (counts(t) && matchesProject(t)) raw += Raw(CompletedKind.TASK, t.id, t.id, at)
    }
    for (c in data.completions) {
        if (c.deleted) continue
        val t = byId[c.taskId] ?: continue
        if (counts(t) && matchesProject(t)) raw += Raw(CompletedKind.COMPLETION, c.id, c.taskId, c.completedAt)
    }

    return raw
        .sortedWith { a, b -> b.at.compareTo(a.at).takeIf { it != 0 } ?: a.id.compareTo(b.id) }
        .map { CompletedEntry(it.kind, it.id, it.taskId, it.at, completedGroup(it.at, today, zone, weekStart)) }
}

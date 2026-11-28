package de.todoplaner.app.ui.sidebar

import de.todoplaner.app.domain.sortedFilters
import de.todoplaner.app.ui.common.ColorMarker
import de.todoplaner.app.ui.nav.CompletedRoute
import de.todoplaner.app.ui.nav.FilterRoute
import de.todoplaner.app.ui.nav.FiltersRoute
import de.todoplaner.app.ui.nav.InboxRoute
import de.todoplaner.app.ui.nav.LabelRoute
import de.todoplaner.app.ui.nav.LabelsRoute
import de.todoplaner.app.ui.nav.PlannerRoute
import de.todoplaner.app.ui.nav.ProjectRoute
import de.todoplaner.app.ui.nav.ProjectsRoute
import de.todoplaner.app.ui.nav.SearchRoute
import de.todoplaner.app.ui.nav.SettingsRoute
import de.todoplaner.app.ui.nav.TodayRoute
import de.todoplaner.app.ui.nav.TrashRoute
import de.todoplaner.app.ui.nav.UpcomingRoute
import de.todoplaner.core.logic.INBOX_COUNT_KEY
import de.todoplaner.core.logic.folderCounts
import de.todoplaner.core.logic.todayView
import de.todoplaner.core.model.DataSnapshot
import java.time.LocalDate
import java.time.ZoneId

/** Ein Ziel der Seitenleiste (AP26); [id] bei einem Filter, Projekt oder Label. */
data class SidebarTarget(val kind: Kind, val id: String? = null) {
    enum class Kind {
        INBOX, TODAY, UPCOMING, PLANNER, SEARCH, COMPLETED, TRASH, SETTINGS,
        /** Verwaltungsseiten hinter den Überschriften (wie die Links der Website). */
        FILTERS, PROJECTS, LABELS,
        FILTER, PROJECT, LABEL,
    }

    /** Ziel im Navigationsgraphen. */
    fun route(): Any = when (kind) {
        Kind.INBOX -> InboxRoute
        Kind.TODAY -> TodayRoute
        Kind.UPCOMING -> UpcomingRoute
        Kind.PLANNER -> PlannerRoute
        Kind.SEARCH -> SearchRoute
        Kind.COMPLETED -> CompletedRoute
        Kind.TRASH -> TrashRoute
        Kind.SETTINGS -> SettingsRoute
        Kind.FILTERS -> FiltersRoute
        Kind.PROJECTS -> ProjectsRoute
        Kind.LABELS -> LabelsRoute
        Kind.FILTER -> FilterRoute(id.orEmpty())
        Kind.PROJECT -> ProjectRoute(id.orEmpty())
        Kind.LABEL -> LabelRoute(id.orEmpty())
    }

    /**
     * Ohne eigene id lässt sich der Zustand der Seite beim Wechsel sichern und wiederherstellen.
     * Bei Projekten usw. nicht: Navigation stellt je Ziel nur einen Stand her, das wäre ggf. der
     * eines anderen Projekts.
     */
    val keepsState: Boolean get() = id == null

    companion object {
        val INBOX = SidebarTarget(Kind.INBOX)
        val TODAY = SidebarTarget(Kind.TODAY)
        val UPCOMING = SidebarTarget(Kind.UPCOMING)
        val PLANNER = SidebarTarget(Kind.PLANNER)
        val SEARCH = SidebarTarget(Kind.SEARCH)
        val COMPLETED = SidebarTarget(Kind.COMPLETED)
        val TRASH = SidebarTarget(Kind.TRASH)
        val SETTINGS = SidebarTarget(Kind.SETTINGS)
    }
}

/** Abschnitte der Seitenleiste mit Überschrift und „+“, Reihenfolge wie die Website. */
enum class SidebarGroup(val manage: SidebarTarget) {
    FILTERS(SidebarTarget(SidebarTarget.Kind.FILTERS)),
    PROJECTS(SidebarTarget(SidebarTarget.Kind.PROJECTS)),
    LABELS(SidebarTarget(SidebarTarget.Kind.LABELS)),
}

sealed interface SidebarEntry {
    val key: String

    /**
     * Ansicht oben (Heute, Demnächst, Planer, Suche) oder der Eingang als erster Eintrag unter
     * „Projekte“ (AP27, W7); [count] nur bei Eingang und Heute, sonst `null`.
     */
    data class View(val target: SidebarTarget, val count: Int?) : SidebarEntry {
        override val key get() = "v-" + target.kind
    }

    data class Header(val group: SidebarGroup) : SidebarEntry {
        override val key get() = "h-$group"
    }

    /** Filter, Projekt oder Label; [count] nur bei Projekten (W19), 0 wird nicht gezeigt. */
    data class Item(val target: SidebarTarget, val name: String, val color: String, val count: Int? = null) : SidebarEntry {
        override val key get() = "i-${target.kind}-${target.id}"

        /** Projekte mit Ordner in ihrer Farbe, Filter und Labels mit Farbpunkt (W21). */
        val marker: ColorMarker get() = if (target.kind == SidebarTarget.Kind.PROJECT) ColorMarker.FOLDER else ColorMarker.DOT
    }

    /** „Noch keine Projekte.“ (wie die Website nur bei Projekten). */
    data class Empty(val group: SidebarGroup) : SidebarEntry {
        override val key get() = "e-$group"
    }
}

/**
 * Die Ansichten oben in der Seitenleiste, in dieser Reihenfolge (AP27): Der Eingang steht als erster
 * Eintrag unter „Projekte“, Erledigt und Papierkorb in den Einstellungen (W7, W8).
 */
val SIDEBAR_VIEWS = listOf(
    SidebarTarget.TODAY,
    SidebarTarget.UPCOMING,
    SidebarTarget.PLANNER,
    SidebarTarget.SEARCH,
)

/**
 * Inhalt der Seitenleiste (ohne den abgetrennten Fuß mit Einstellungen und Sync-Symbol):
 * Ansichten, dann Filter, Projekte (Eingang zuerst), Labels. Zähler bei Heute wie die Ansicht, bei Eingang und
 * Projekten nach `folderCounts` (W19), also ohne noch nicht gestartete Aufgaben und ohne Unteraufgaben.
 * Archivierte und gelöschte Projekte fehlen.
 */
fun buildSidebar(data: DataSnapshot, today: LocalDate, zone: ZoneId): List<SidebarEntry> = buildList {
    val todayCount = todayView(data, today, zone).let { it.overdue.size + it.today.size }
    val folders = folderCounts(data, today)
    SIDEBAR_VIEWS.forEach { target ->
        add(SidebarEntry.View(target, if (target == SidebarTarget.TODAY) todayCount else null))
    }

    add(SidebarEntry.Header(SidebarGroup.FILTERS))
    sortedFilters(data).forEach { add(SidebarEntry.Item(SidebarTarget(SidebarTarget.Kind.FILTER, it.id), it.name, it.color)) }

    add(SidebarEntry.Header(SidebarGroup.PROJECTS))
    add(SidebarEntry.View(SidebarTarget.INBOX, folders[INBOX_COUNT_KEY] ?: 0))
    val projects = data.projects.filter { !it.deleted && !it.archived }.sortedWith(compareBy({ it.sortOrder }, { it.id }))
    projects.forEach { add(SidebarEntry.Item(SidebarTarget(SidebarTarget.Kind.PROJECT, it.id), it.name, it.color, folders[it.id] ?: 0)) }
    if (projects.isEmpty()) add(SidebarEntry.Empty(SidebarGroup.PROJECTS))

    add(SidebarEntry.Header(SidebarGroup.LABELS))
    data.labels.filter { !it.deleted }
        .sortedWith(compareBy({ it.name.lowercase() }, { it.id }))
        .forEach { add(SidebarEntry.Item(SidebarTarget(SidebarTarget.Kind.LABEL, it.id), it.name, it.color)) }
}

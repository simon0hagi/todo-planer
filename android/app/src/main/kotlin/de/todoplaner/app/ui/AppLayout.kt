package de.todoplaner.app.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.staticCompositionLocalOf

/**
 * Aufbau nach Fensterbreite (`screenWidthDp`, UI-LEITFADEN „Vorgaben für AP26“):
 * unter 600 dp untere Leiste, 600–839 dp Navigationsleiste am Rand (Rail), ab 840 dp feste
 * Seitenleiste mit dem Editor als Seitenfenster rechts.
 */
internal enum class NavLayout { BOTTOM_BAR, RAIL, SIDEBAR }

/** Ab dieser Breite: Navigationsleiste am Rand. */
internal const val RAIL_MIN_WIDTH_DP = 600

/** Ab dieser Breite: feste Seitenleiste, Liste und Editor nebeneinander. */
internal const val SIDEBAR_MIN_WIDTH_DP = 840

/** Breite der Seitenleiste. */
internal const val SIDEBAR_WIDTH_DP = 280

internal fun navLayoutFor(widthDp: Int): NavLayout = when {
    widthDp >= SIDEBAR_MIN_WIDTH_DP -> NavLayout.SIDEBAR
    widthDp >= RAIL_MIN_WIDTH_DP -> NavLayout.RAIL
    else -> NavLayout.BOTTOM_BAR
}

/** Editor als Seitenfenster rechts (nur mit Seitenleiste); sonst als eigene Seite. */
internal val NavLayout.editorInPane: Boolean get() = this == NavLayout.SIDEBAR

/** „Mehr“ gibt es nur ohne Seitenleiste; dort ist jede Seite direkt erreichbar. */
internal val NavLayout.hasMoreTab: Boolean get() = this != NavLayout.SIDEBAR

/** Schnelleingabe über die ganze Breite (Handy, Rail) oder nur über dem Inhaltsbereich (Seitenleiste). */
internal val NavLayout.quickAddFullWidth: Boolean get() = this != NavLayout.SIDEBAR

/**
 * Breite des Editors rechts neben der Liste: 45 % des Platzes neben der Seitenleiste, 320–560 dp.
 * Bei 1280 dp (Tab S8 quer) sind das 450 dp, die Liste behält 550 dp.
 */
internal fun editorPaneWidthDp(widthDp: Int): Float =
    ((widthDp - SIDEBAR_WIDTH_DP) * 0.45f).coerceIn(320f, 560f)

/**
 * Zählt ein Ziel als Hauptbereich (Wechsel ohne Übergang, AP24)? Mit Seitenleiste jedes Ziel, das
 * dort steht ([isSidebarTarget]), sonst die unteren Tabs ([isBottomTab]).
 */
internal fun targetIsTab(layout: NavLayout, isBottomTab: Boolean, isSidebarTarget: Boolean): Boolean =
    if (layout == NavLayout.SIDEBAR) isSidebarTarget else isBottomTab

/** Untere Leiste bzw. Rail (AP27, W7): Heute · Projekte · Planer · Mehr, in dieser Reihenfolge. */
internal enum class MainTab { TODAY, PROJECTS, PLANNER, MORE }

/** Welche Art Seite gerade offen ist (für die Zuordnung zu einem [MainTab]). */
internal enum class PageKind { TODAY, FOLDERS, INBOX, PROJECT, PROJECTS_MANAGE, PLANNER, MORE, OTHER }

/**
 * Tab, unter dem eine Seite markiert ist: Ordnerliste, Eingang und Projekte (auch die Verwaltung)
 * unter „Projekte“; Demnächst, Labels, Filter, Suche, Erledigt, Papierkorb, Einstellungen unter „Mehr“.
 */
internal fun tabFor(page: PageKind): MainTab = when (page) {
    PageKind.TODAY -> MainTab.TODAY
    PageKind.FOLDERS, PageKind.INBOX, PageKind.PROJECT, PageKind.PROJECTS_MANAGE -> MainTab.PROJECTS
    PageKind.PLANNER -> MainTab.PLANNER
    PageKind.MORE, PageKind.OTHER -> MainTab.MORE
}

/** Aktueller Aufbau, z. B. damit Seiten mit Seitenleiste keinen Zurück-Pfeil zeigen. */
internal val LocalNavLayout = staticCompositionLocalOf { NavLayout.BOTTOM_BAR }

/** Zurück-Pfeil in der Kopfzeile nur ohne Seitenleiste (mit ihr ist jede Seite direkt erreichbar). */
@Composable
@ReadOnlyComposable
internal fun showsBackArrow(): Boolean = LocalNavLayout.current != NavLayout.SIDEBAR

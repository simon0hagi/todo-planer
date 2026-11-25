package de.todoplaner.app.ui

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Aufbau je Fensterbreite (UI-LEITFADEN „Vorgaben für AP26“). */
class AppLayoutTest {
    @Test
    fun `layout follows the window width`() {
        assertEquals(NavLayout.BOTTOM_BAR, navLayoutFor(360))
        assertEquals(NavLayout.BOTTOM_BAR, navLayoutFor(599))
        assertEquals(NavLayout.RAIL, navLayoutFor(600))
        // Tab S8 hochkant (800 dp)
        assertEquals(NavLayout.RAIL, navLayoutFor(800))
        assertEquals(NavLayout.RAIL, navLayoutFor(839))
        assertEquals(NavLayout.SIDEBAR, navLayoutFor(840))
        // Tab S8 quer (1280 dp)
        assertEquals(NavLayout.SIDEBAR, navLayoutFor(1280))
    }

    @Test
    fun `editor beside the list only with the sidebar`() {
        assertFalse(NavLayout.BOTTOM_BAR.editorInPane)
        assertFalse(NavLayout.RAIL.editorInPane)
        assertTrue(NavLayout.SIDEBAR.editorInPane)
    }

    @Test
    fun `more tab and full width quick add only without the sidebar`() {
        assertTrue(NavLayout.BOTTOM_BAR.hasMoreTab)
        assertTrue(NavLayout.RAIL.hasMoreTab)
        assertFalse(NavLayout.SIDEBAR.hasMoreTab)
        assertTrue(NavLayout.BOTTOM_BAR.quickAddFullWidth)
        assertTrue(NavLayout.RAIL.quickAddFullWidth)
        assertFalse(NavLayout.SIDEBAR.quickAddFullWidth)
    }

    @Test
    fun `editor pane width leaves room for the list`() {
        assertEquals(450f, editorPaneWidthDp(1280), 0.01f)
        assertEquals(320f, editorPaneWidthDp(840), 0.01f)
        assertEquals(560f, editorPaneWidthDp(2000), 0.01f)
        assertEquals(280, SIDEBAR_WIDTH_DP)
    }

    @Test
    fun `with the sidebar every sidebar target switches without transition`() {
        // Projekt aus der Seitenleiste: kein Übergang, auch wenn es direkt über „Heute“ liegt.
        assertEquals(
            NavTransition.NONE,
            navTransition(targetIsTab(NavLayout.SIDEBAR, isBottomTab = false, isSidebarTarget = true), fromPredecessor = true),
        )
        // Ohne Seitenleiste bleibt es eine Unterseite mit Überblendung (AP24).
        assertEquals(
            NavTransition.FADE,
            navTransition(targetIsTab(NavLayout.BOTTOM_BAR, isBottomTab = false, isSidebarTarget = true), fromPredecessor = true),
        )
        assertEquals(
            NavTransition.NONE,
            navTransition(targetIsTab(NavLayout.RAIL, isBottomTab = true, isSidebarTarget = true), fromPredecessor = true),
        )
        // Ziel außerhalb der Seitenleiste (z. B. Editor als Seite): wie bisher.
        assertEquals(
            NavTransition.FADE,
            navTransition(targetIsTab(NavLayout.SIDEBAR, isBottomTab = false, isSidebarTarget = false), fromPredecessor = true),
        )
    }

    @Test
    fun `bottom bar groups inbox and projects under the projects tab (AP27)`() {
        assertEquals(listOf(MainTab.TODAY, MainTab.PROJECTS, MainTab.PLANNER, MainTab.MORE), MainTab.entries.toList())
        assertEquals(MainTab.TODAY, tabFor(PageKind.TODAY))
        assertEquals(MainTab.PROJECTS, tabFor(PageKind.FOLDERS))
        assertEquals(MainTab.PROJECTS, tabFor(PageKind.INBOX))
        assertEquals(MainTab.PROJECTS, tabFor(PageKind.PROJECT))
        assertEquals(MainTab.PROJECTS, tabFor(PageKind.PROJECTS_MANAGE))
        assertEquals(MainTab.PLANNER, tabFor(PageKind.PLANNER))
        assertEquals(MainTab.MORE, tabFor(PageKind.MORE))
        // Demnächst, Labels, Filter, Suche, Erledigt, Papierkorb, Einstellungen
        assertEquals(MainTab.MORE, tabFor(PageKind.OTHER))
    }
}

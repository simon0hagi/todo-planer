package de.todoplaner.app.ui

import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Übergänge zwischen Seiten (UI-LEITFADEN, Vorgaben für AP24, W2). */
class NavTransitionTest {
    @Test
    fun `switching between bottom tabs has no transition`() {
        // Heute → Eingang, Eingang → Planer usw.: Ziel ist ein Hauptbereich.
        assertEquals(NavTransition.NONE, navTransition(targetIsTab = true, fromPredecessor = true))
        // Aus einer Unterseite von „Mehr“ (z. B. Einstellungen) auf „Heute“.
        assertEquals(NavTransition.NONE, navTransition(targetIsTab = true, fromPredecessor = false))
        // Zurück auf „Mehr“, das seine zuletzt offene Unterseite wiederherstellt.
        assertEquals(NavTransition.NONE, navTransition(targetIsTab = false, fromPredecessor = false))
    }

    @Test
    fun `opening a sub page fades briefly`() {
        assertEquals(NavTransition.FADE, navTransition(targetIsTab = false, fromPredecessor = true))
    }

    @Test
    fun `no transition is really none`() {
        assertEquals(EnterTransition.None, NavTransition.NONE.enter())
        assertEquals(ExitTransition.None, NavTransition.NONE.exit())
        assertNotEquals(EnterTransition.None, NavTransition.FADE.enter())
        assertNotEquals(ExitTransition.None, NavTransition.FADE.exit())
    }

    @Test
    fun `fade lasts at most 150 ms`() {
        assertTrue(NAV_FADE_MS in 1..150)
    }
}

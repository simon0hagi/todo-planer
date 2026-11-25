package de.todoplaner.app.ui.editor

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Strg+Enter speichert im Editor (W12). */
class SaveShortcutTest {
    @Test
    fun `ctrl or meta with enter saves`() {
        assertTrue(isSaveShortcut(KEYCODE_ENTER, keyDown = true, ctrl = true, meta = false, alt = false, shift = false))
        assertTrue(isSaveShortcut(KEYCODE_NUMPAD_ENTER, keyDown = true, ctrl = true, meta = false, alt = false, shift = false))
        assertTrue(isSaveShortcut(KEYCODE_ENTER, keyDown = true, ctrl = false, meta = true, alt = false, shift = false))
    }

    @Test
    fun `plain enter, other keys and extra modifiers do not save`() {
        assertFalse(isSaveShortcut(KEYCODE_ENTER, keyDown = true, ctrl = false, meta = false, alt = false, shift = false))
        assertFalse(isSaveShortcut(KEYCODE_ENTER, keyDown = true, ctrl = true, meta = false, alt = true, shift = false))
        assertFalse(isSaveShortcut(KEYCODE_ENTER, keyDown = true, ctrl = true, meta = false, alt = false, shift = true))
        assertFalse(isSaveShortcut(KEYCODE_ENTER, keyDown = false, ctrl = true, meta = false, alt = false, shift = false))
        assertFalse(isSaveShortcut(29, keyDown = true, ctrl = true, meta = false, alt = false, shift = false))
    }
}

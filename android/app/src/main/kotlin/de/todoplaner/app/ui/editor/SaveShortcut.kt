package de.todoplaner.app.ui.editor

/*
 * `Strg+Enter` speichert im Editor aus jedem Feld heraus (W12, Hardware-Tastatur am Tablet).
 * Rein, damit es ohne Gerät getestet werden kann; Tasten-Codes wie `android.view.KeyEvent`.
 */

/** `KeyEvent.KEYCODE_ENTER`. */
const val KEYCODE_ENTER = 66

/** `KeyEvent.KEYCODE_NUMPAD_ENTER`. */
const val KEYCODE_NUMPAD_ENTER = 160

/** Wahr bei gedrückter Eingabetaste (auch Ziffernblock) mit Strg bzw. Meta, ohne Alt und Umschalt. */
fun isSaveShortcut(keyCode: Int, keyDown: Boolean, ctrl: Boolean, meta: Boolean, alt: Boolean, shift: Boolean): Boolean =
    keyDown && (keyCode == KEYCODE_ENTER || keyCode == KEYCODE_NUMPAD_ENTER) && (ctrl || meta) && !alt && !shift

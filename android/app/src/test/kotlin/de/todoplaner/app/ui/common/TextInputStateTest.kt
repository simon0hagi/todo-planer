package de.todoplaner.app.ui.common

import org.junit.Assert.assertEquals
import org.junit.Test

class TextInputStateTest {
    @Test
    fun `fast typing is not overwritten by late echoes`() {
        val state = TextInputState("")
        state.input("M")
        state.external("")          // Neuzusammensetzung, bevor das ViewModel geantwortet hat
        state.input("Mi")
        state.external("M")         // spätes Echo der ersten Eingabe
        state.input("Mil")
        assertEquals("Mil", state.text)
        state.external("Mil")       // StateFlow überspringt „Mi“
        state.external("Mil")
        assertEquals("Mil", state.text)
    }

    @Test
    fun `a change from outside replaces the text`() {
        val state = TextInputState("alt")
        state.external("alt")
        state.external("neu")       // z. B. QR-Code gescannt oder Formular geleert
        assertEquals("neu", state.text)
        state.input("neu!")
        state.external("neu!")
        state.external("")
        assertEquals("", state.text)
    }

    @Test
    fun `input is cleaned before it is shown`() {
        val state = TextInputState("48")
        val digits: (String) -> String = { text -> text.filter(Char::isDigit).take(4) }
        assertEquals("48", state.input("48a", digits))
        assertEquals("48", state.text)
        state.external("48")
        assertEquals("4801", state.input("48012", digits))
        state.external("4801")
        assertEquals("4801", state.text)
    }
}

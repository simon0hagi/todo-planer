package de.todoplaner.app.ui.common

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue

/**
 * Text eines Eingabefelds, dessen Wert im ViewModel liegt.
 *
 * Der Zustand der ViewModels kommt über `StateFlow` mit kleiner Verzögerung zurück. Hinge das
 * Feld direkt daran, gingen bei schnellem Tippen Zeichen verloren (das Feld zeigte kurz den alten
 * Text, die Tastatur schrieb darauf weiter). Deshalb hält das Feld seinen Text selbst, meldet
 * Eingaben ans ViewModel und übernimmt von dort nur Werte, die nicht das Echo eigener Eingaben
 * sind (z. B. Formular geleert, QR-Code gescannt, Einstellungen von einem anderen Gerät).
 */
class TextInputState(initial: String) {
    var text by mutableStateOf(initial)
        private set

    /** Gemeldete Eingaben, deren Echo noch aussteht. */
    private val pending = ArrayDeque<String>()
    private var lastExternal = initial

    /** Eingabe des Nutzers; [transform] z. B. „nur Ziffern“. Liefert den übernommenen Text. */
    fun input(raw: String, transform: (String) -> String = { it }): String {
        val value = transform(raw)
        text = value
        pending.addLast(value)
        return value
    }

    /** Wert aus dem ViewModel, bei jeder Neuzusammensetzung. */
    fun external(value: String) {
        val index = pending.indexOf(value)
        when {
            // Echo einer eigenen Eingabe (StateFlow kann Zwischenstände überspringen).
            index >= 0 -> {
                repeat(index + 1) { pending.removeFirst() }
                lastExternal = value
            }
            // Noch der Stand von vor den ausstehenden Eingaben.
            value == lastExternal -> Unit
            // Von außen geändert.
            else -> {
                pending.clear()
                lastExternal = value
                text = value
            }
        }
    }
}

/** [TextInputState] für ein Feld mit dem ViewModel-Wert [value]. */
@Composable
fun rememberTextInput(value: String): TextInputState {
    val state = remember { TextInputState(value) }
    state.external(value)
    return state
}

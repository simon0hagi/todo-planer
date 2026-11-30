package de.todoplaner.app.ui.editor

import de.todoplaner.core.logic.ParsedDuration
import de.todoplaner.core.logic.parseDuration
import de.todoplaner.core.logic.parseDurationForm

/** Ergebnis der Prüfung des Dauer-Felds (W16). */
sealed interface DurationInput {
    /** Gültig; [minutes] = `null` bei leerem Feld (keine eigene Dauer). */
    data class Ok(val minutes: Int?) : DurationInput

    /** Keine erlaubte Form, z. B. „1,5“ ohne Einheit. */
    data object Unknown : DurationInput

    /** Erkannt, aber außerhalb von 5 min bis 24 h. */
    data object OutOfRange : DurationInput
}

/** Prüft das Dauer-Feld: `90`, `45 min`, `1,5 h`, `1h30`, `1:30` (LOGIC.md 18). */
fun durationInput(text: String): DurationInput = when (val parsed = parseDuration(text)) {
    ParsedDuration.Empty -> DurationInput.Ok(null)
    is ParsedDuration.Minutes -> DurationInput.Ok(parsed.value)
    ParsedDuration.Invalid -> if (parseDurationForm(text) == null) DurationInput.Unknown else DurationInput.OutOfRange
}

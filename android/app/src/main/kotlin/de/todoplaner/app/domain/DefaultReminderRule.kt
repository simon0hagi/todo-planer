package de.todoplaner.app.domain

import de.todoplaner.core.logic.defaultReminderOffset
import de.todoplaner.core.model.SettingsValues
import java.time.LocalDate
import java.time.LocalTime

/**
 * Regel „wann“ der Standard-Erinnerung (W17, UI-LEITFADEN „Vorgaben für AP29“): Abstand
 * (`offsetMin`, Art `beforeDeadline`) der Erinnerung, die eine Aufgabe beim Speichern bekommt, oder
 * `null`. Sie bekommt eine, wenn alle drei gelten:
 * 1. Sie hat nach dem Speichern eine Deadline ([date]).
 * 2. Vorher hatte sie keine ([hadDeadline] = `false`; bei einer neuen Aufgabe immer).
 * 3. Sie hat keine nicht gelöschte Erinnerung ([hasReminder]).
 * Dazu darf die Einstellung für die Art der Deadline (ohne/mit Uhrzeit) nicht „aus“ sein.
 * Gilt nur für Deadlines, die ab jetzt gesetzt werden; vorhandene Aufgaben bleiben unberührt.
 */
fun defaultReminderFor(
    hadDeadline: Boolean,
    date: LocalDate?,
    time: LocalTime?,
    hasReminder: Boolean,
    settings: SettingsValues,
): Int? {
    if (date == null || hadDeadline || hasReminder) return null
    return defaultReminderOffset(settings, date, time)
}

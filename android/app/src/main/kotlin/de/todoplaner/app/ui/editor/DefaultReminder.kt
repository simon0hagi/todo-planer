package de.todoplaner.app.ui.editor

import de.todoplaner.app.domain.defaultReminderFor
import de.todoplaner.core.logic.defaultReminderOffset
import de.todoplaner.core.model.ReminderKind
import de.todoplaner.core.model.SettingsValues

/*
 * Standard-Erinnerung (W17, UI-LEITFADEN „Vorgaben für AP29“): Anwendung der Regel „wann“
 * ([defaultReminderFor]) auf den Entwurf von Editor und Schnelleingabe. Rein, ohne Android.
 */

/**
 * Zustand der Standard-Erinnerung während einer Bearbeitung: [id] = Eintrag im Entwurf, solange er
 * unverändert ist; [dismissed] = der Nutzer hat ihn entfernt (kommt dann nicht wieder).
 */
data class DefaultReminderState(val id: String? = null, val offset: Int? = null, val dismissed: Boolean = false)

/** Rahmen für [applyDefaultReminder]: Deadline vor der Bearbeitung, Einstellungen, neue ids. */
class DefaultReminderContext(
    /** Die gespeicherte Aufgabe hat eine Deadline (bei einer neuen: `false`). */
    val hadDeadline: Boolean,
    val settings: SettingsValues,
    val newId: () -> String,
)

/** Ergebnis von [applyDefaultReminder]: neuer Entwurf und, ob die Erinnerung gerade dazugekommen ist. */
data class DefaultReminderResult(val draft: EditorDraft, val added: Boolean)

private fun isUnchanged(r: ReminderDraft, state: DefaultReminderState): Boolean =
    r.kind == ReminderKind.BEFORE_DEADLINE && r.isNew && r.offsetMin == state.offset

/**
 * Wendet nach einer Änderung des Entwurfs ([prev] → [next]) die Regeln an:
 * - Wird die Deadline gesetzt und gilt die Regel „wann“, erscheint die Standard-Erinnerung als
 *   gewöhnlicher Eintrag.
 * - Solange sie unverändert ist, folgt ihr Abstand der Uhrzeit (bzw. sie entfällt, wenn der andere
 *   Wert „aus“ ist), und mit der Deadline entfällt auch sie.
 * - Entfernt der Nutzer sie, kommt sie in dieser Bearbeitung nicht wieder.
 * Der Zustand steht in [EditorDraft.defaultReminder].
 */
fun applyDefaultReminder(prev: EditorDraft, next: EditorDraft, ctx: DefaultReminderContext): DefaultReminderResult {
    var s = next.defaultReminder
    // Hat sich die Liste geändert? Dann zählt der Eintrag nur noch, wenn er unverändert da ist.
    if (s.id != null && next.reminders != prev.reminders) {
        val entry = next.reminders.firstOrNull { it.id == s.id }
        s = when {
            entry == null -> DefaultReminderState(dismissed = true)
            !isUnchanged(entry, s) -> s.copy(id = null, offset = null)
            else -> s
        }
    }
    val deadlineChanged = next.deadlineDate != prev.deadlineDate || next.deadlineTime != prev.deadlineTime
    if (!deadlineChanged) return DefaultReminderResult(next.copy(defaultReminder = s), added = false)

    val date = next.deadlineDate
    val time = next.deadlineTime.takeIf { date != null }

    val currentId = s.id
    if (currentId != null) {
        val offset = defaultReminderOffset(ctx.settings, date, time)
        return if (offset == null) {
            DefaultReminderResult(
                next.copy(reminders = next.reminders.filter { it.id != currentId }, defaultReminder = s.copy(id = null, offset = null)),
                added = false,
            )
        } else {
            DefaultReminderResult(
                next.copy(
                    reminders = next.reminders.map { if (it.id == currentId) it.copy(offsetMin = offset) else it },
                    defaultReminder = s.copy(offset = offset),
                ),
                added = false,
            )
        }
    }

    if (s.dismissed) return DefaultReminderResult(next.copy(defaultReminder = s), added = false)
    val offset = defaultReminderFor(ctx.hadDeadline, date, time, next.reminders.isNotEmpty(), ctx.settings)
        ?: return DefaultReminderResult(next.copy(defaultReminder = s), added = false)
    val entry = ReminderDraft(id = ctx.newId(), kind = ReminderKind.BEFORE_DEADLINE, offsetMin = offset)
    return DefaultReminderResult(
        next.copy(reminders = next.reminders + entry, defaultReminder = DefaultReminderState(entry.id, offset)),
        added = true,
    )
}

/** Standard-Erinnerung für einen neuen Entwurf, der schon eine Deadline mitbringt (z. B. aus „Heute“). */
fun initialDefaultReminder(draft: EditorDraft, ctx: DefaultReminderContext): EditorDraft =
    applyDefaultReminder(draft.copy(deadlineDate = null, deadlineTime = null), draft, ctx).draft

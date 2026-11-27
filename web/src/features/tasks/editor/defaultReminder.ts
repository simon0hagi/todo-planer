/**
 * Standard-Erinnerung (W17, UI-LEITFADEN „Vorgaben für AP29“): Regel „wann“ und ihre Anwendung im
 * Editor-Entwurf. Rein, ohne React.
 */
import { defaultReminderOffset, type Id, type LocalDate, type LocalTime, type SettingsValues } from '../../../core';
import type { ReminderDraft, TaskDraft } from './validation';

/**
 * Regel „wann“: Abstand (`offsetMin`) der Standard-Erinnerung, die eine Aufgabe beim Speichern
 * bekommt, oder `null`. Sie bekommt eine, wenn alle drei gelten:
 * 1. Sie hat nach dem Speichern eine Deadline.
 * 2. Vorher hatte sie keine, oder sie ist neu (`before` = `null`).
 * 3. Sie hat keine nicht gelöschte Erinnerung.
 * Dazu darf die Einstellung für die Art der Deadline nicht „aus“ sein.
 */
export function defaultReminderFor(
  before: { deadlineDate: LocalDate | null } | null,
  after: { deadlineDate: LocalDate | null; deadlineTime: LocalTime | null },
  hasReminder: boolean,
  settings: SettingsValues,
): number | null {
  if (after.deadlineDate === null) return null;
  if (before !== null && before.deadlineDate !== null) return null;
  if (hasReminder) return null;
  return defaultReminderOffset(settings, after.deadlineDate, after.deadlineTime);
}

/**
 * Zustand der Standard-Erinnerung während einer Bearbeitung: `id` = Eintrag im Entwurf, solange er
 * unverändert ist; `dismissed` = der Nutzer hat ihn entfernt (kommt dann nicht wieder).
 */
export interface DefaultReminderState {
  id: Id | null;
  offset: number | null;
  dismissed: boolean;
}

export const NO_DEFAULT_REMINDER: DefaultReminderState = { id: null, offset: null, dismissed: false };

export interface DefaultReminderContext {
  /** Deadline der gespeicherten Aufgabe; `null` bei einer neuen. */
  before: { deadlineDate: LocalDate | null } | null;
  settings: SettingsValues;
  newId: () => Id;
}

function isUnchanged(r: ReminderDraft, state: DefaultReminderState): boolean {
  return r.kind === 'beforeDeadline' && r.existing === null && r.offsetMin === String(state.offset);
}

/**
 * Wendet nach einer Änderung des Entwurfs (`prev` → `next`) die Regeln des Editors an:
 * - Wird die Deadline gesetzt und gilt die Regel „wann“, erscheint die Standard-Erinnerung als
 *   normaler Eintrag.
 * - Solange sie unverändert ist, folgt ihr Abstand der Uhrzeit (bzw. sie entfällt, wenn der andere
 *   Wert „aus“ ist), und mit der Deadline entfällt auch sie.
 * - Entfernt der Nutzer sie, kommt sie in dieser Bearbeitung nicht wieder; ändert er sie, ist sie
 *   eine gewöhnliche Erinnerung.
 * Liefert den neuen Entwurf, den neuen Zustand und, ob sie gerade neu hinzugekommen ist.
 */
export function applyDefaultReminder(
  prev: TaskDraft,
  next: TaskDraft,
  state: DefaultReminderState,
  ctx: DefaultReminderContext,
): { draft: TaskDraft; state: DefaultReminderState; added: boolean } {
  let s = state;
  // Hat der Nutzer die Liste geändert? Dann zählt der Eintrag nur noch, wenn er unverändert da ist.
  if (s.id !== null && next.reminders !== prev.reminders) {
    const entry = next.reminders.find((r) => r.id === s.id);
    if (entry === undefined) s = { id: null, offset: null, dismissed: true };
    else if (!isUnchanged(entry, s)) s = { ...s, id: null, offset: null };
  }
  const deadlineChanged = next.deadlineDate !== prev.deadlineDate || next.deadlineTime !== prev.deadlineTime;
  if (!deadlineChanged) return { draft: next, state: s, added: false };

  const date = next.deadlineDate === '' ? null : next.deadlineDate;
  const time = date !== null && next.deadlineTime !== '' ? next.deadlineTime : null;

  if (s.id !== null) {
    const offset = defaultReminderOffset(ctx.settings, date, time);
    const id = s.id;
    if (offset === null) {
      return { draft: { ...next, reminders: next.reminders.filter((r) => r.id !== id) }, state: { ...s, id: null, offset: null }, added: false };
    }
    return {
      draft: { ...next, reminders: next.reminders.map((r) => (r.id === id ? { ...r, offsetMin: String(offset) } : r)) },
      state: { ...s, offset },
      added: false,
    };
  }

  if (s.dismissed) return { draft: next, state: s, added: false };
  const offset = defaultReminderFor(ctx.before, { deadlineDate: date, deadlineTime: time }, next.reminders.length > 0, ctx.settings);
  if (offset === null) return { draft: next, state: s, added: false };
  const entry: ReminderDraft = { id: ctx.newId(), kind: 'beforeDeadline', at: '', offsetMin: String(offset), existing: null };
  return { draft: { ...next, reminders: [...next.reminders, entry] }, state: { id: entry.id, offset, dismissed: false }, added: true };
}

/** Standard-Erinnerung für einen neuen Entwurf, der schon eine Deadline mitbringt (z. B. aus „Heute“). */
export function initialDefaultReminder(
  draft: TaskDraft,
  ctx: DefaultReminderContext,
): { draft: TaskDraft; state: DefaultReminderState } {
  const { draft: d, state } = applyDefaultReminder({ ...draft, deadlineDate: '', deadlineTime: '' }, draft, NO_DEFAULT_REMINDER, ctx);
  return { draft: d, state };
}

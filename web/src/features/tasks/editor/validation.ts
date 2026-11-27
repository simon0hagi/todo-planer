/**
 * Entwurf des Aufgaben-Editors, Prüfung (Zod, Regeln aus DATENMODELL.md) und Umwandlung in
 * Datensätze. Rein, ohne React – damit testbar.
 */
import { z } from 'zod';
import {
  formatDuration,
  localDate,
  localToInstant,
  parseDuration,
  parseDurationForm,
  type AppRecord,
  type Id,
  type Instant,
  type LocalDate,
  type Priority,
  type Recurrence,
  type Reminder,
  type ReminderKind,
  type Task,
} from '../../../core';
import { daysInMonth, isoWeekday, parseDate } from '../../../core/time';
import { formatCount, formatTimeOfInstant } from '../../shared/format';
import { sortOrderAtEnd } from '../ordering';

export function codePointLength(s: string): number {
  return [...s].length;
}

export const LIMITS = {
  title: 500,
  description: 10_000,
  labels: 20,
  durationMin: 5,
  durationMax: 1440,
  intervalMax: 365,
  offsetMax: 40_320,
} as const;

/** Obergrenze je Datensatz als JSON in UTF-8 (DATENMODELL.md „Größe“). */
export const MAX_RECORD_BYTES = 32 * 1024;
/** Ab hier warnt der Editor. */
export const RECORD_WARN_BYTES = Math.floor(MAX_RECORD_BYTES * 0.8);
/** Luft für Felder, die der Editor nicht kennt (unbekannte Felder der gespeicherten Fassung). */
const RECORD_RESERVE_BYTES = 512;
/** Größte Größe, die der Editor noch speichert. */
export const RECORD_SAVE_LIMIT_BYTES = MAX_RECORD_BYTES - RECORD_RESERVE_BYTES;

export type RecurrenceKind = 'daily' | 'weekdays' | 'weekly' | 'monthly' | 'yearly';

export interface RecurrenceDraft {
  kind: RecurrenceKind;
  interval: string;
  weekdays: number[];
  basis: Recurrence['basis'];
  /** Ursprüngliche Wiederholung (unbekannte Felder und `monthDay` erhalten). */
  original: Recurrence | null;
}

export interface ReminderDraft {
  /** id des Datensatzes (neu erzeugt oder vorhanden). */
  id: Id;
  kind: ReminderKind;
  /** `JJJJ-MM-TTTHH:mm` lokal, nur bei `absolute`. */
  at: string;
  offsetMin: string;
  existing: Reminder | null;
}

export interface TaskDraft {
  title: string;
  description: string;
  priority: Priority;
  projectId: Id | null;
  sectionId: Id | null;
  parentId: Id | null;
  labelIds: Id[];
  deadlineDate: string;
  deadlineTime: string;
  /** „Sichtbar ab“ (W5), `JJJJ-MM-TT` oder leer; nur bei Aufgaben ohne Elternaufgabe. */
  startDate: string;
  durationMin: string;
  recurrence: RecurrenceDraft | null;
  reminders: ReminderDraft[];
  newSubtasks: string[];
}

export type DraftErrors = Partial<
  Record<'title' | 'description' | 'labels' | 'deadline' | 'start' | 'duration' | 'recurrence' | 'reminders' | 'subtasks', string>
>;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATETIME = /^(\d{4}-\d{2}-\d{2})T(([01]\d|2[0-3]):[0-5]\d)$/;

export function isRealDate(value: string): boolean {
  if (!DATE.test(value)) return false;
  const p = parseDate(value);
  return p.month >= 1 && p.month <= 12 && p.day >= 1 && p.day <= daysInMonth(p.year, p.month);
}

const intText = (min: number, max: number) =>
  z.string().refine((s) => /^\d+$/.test(s.trim()) && Number(s) >= min && Number(s) <= max);

const draftSchema = z
  .object({
    title: z
      .string()
      .refine((s) => s.trim().length > 0, { message: 'Gib einen Titel ein.' })
      .refine((s) => codePointLength(s.trim()) <= LIMITS.title, { message: `Der Titel darf höchstens ${LIMITS.title} Zeichen lang sein.` }),
    description: z
      .string()
      .refine((s) => codePointLength(s) <= LIMITS.description, {
        message: `Die Beschreibung darf höchstens ${formatCount(LIMITS.description)} Zeichen lang sein.`,
      }),
    labelIds: z.array(z.string()).max(LIMITS.labels, { message: `Höchstens ${LIMITS.labels} Labels pro Aufgabe.` }),
    deadlineDate: z.string().refine((s) => s === '' || isRealDate(s), { message: 'Das Datum ist ungültig.' }),
    deadlineTime: z.string().refine((s) => s === '' || TIME.test(s), { message: 'Die Uhrzeit ist ungültig.' }),
    startDate: z.string().refine((s) => s === '' || isRealDate(s), { message: 'Das Datum ist ungültig.' }),
    durationMin: z.string(),
    recurrence: z
      .object({
        interval: intText(1, LIMITS.intervalMax),
      })
      .loose()
      .nullable(),
    newSubtasks: z.array(
      z.string().refine((t) => codePointLength(t.trim()) <= LIMITS.title, {
        message: `Eine Unteraufgabe darf höchstens ${LIMITS.title} Zeichen lang sein.`,
      }),
    ),
    reminders: z.array(
      z.looseObject({
        kind: z.enum(['absolute', 'beforeDeadline', 'beforeBlock']),
        at: z.string(),
        offsetMin: z.string(),
      }),
    ),
  })
  .loose()
  .superRefine((d, ctx) => {
    if (d.deadlineTime !== '' && d.deadlineDate === '') {
      ctx.addIssue({ code: 'custom', path: ['deadlineTime'], message: 'Eine Uhrzeit geht nur zusammen mit einem Datum.' });
    }
    // „Sichtbar ab“ liegt vor der Deadline oder auf ihr (DATENMODELL task.startDate, UI-LEITFADEN AP25).
    // Bei Unteraufgaben gibt es das Feld nicht; ein vorhandener Wert bleibt ungeprüft.
    if (d.parentId === null && startAfterDeadline(d as unknown as TaskDraft)) {
      ctx.addIssue({ code: 'custom', path: ['startDate'], message: START_AFTER_DEADLINE });
    }
    const duration = durationError(d.durationMin);
    if (duration !== null) ctx.addIssue({ code: 'custom', path: ['durationMin'], message: duration });
    if (d.recurrence !== null && d.deadlineDate === '') {
      ctx.addIssue({ code: 'custom', path: ['recurrence'], message: 'Eine Wiederholung braucht eine Deadline.' });
    }
    d.reminders.forEach((r, i) => {
      if (r.kind === 'absolute') {
        const m = DATETIME.exec(r.at);
        if (!m || !isRealDate(m[1] as string)) {
          ctx.addIssue({ code: 'custom', path: ['reminders', i], message: 'Wähle Datum und Uhrzeit für die Erinnerung.' });
        }
      } else if (!intText(0, LIMITS.offsetMax).safeParse(r.offsetMin).success) {
        ctx.addIssue({
          code: 'custom',
          path: ['reminders', i],
          message: `Der Abstand muss zwischen 0 und ${formatCount(LIMITS.offsetMax)} Minuten liegen.`,
        });
      }
    });
  });

/** Fehlermeldungen am Dauer-Feld (UI-LEITFADEN „Vorgaben für AP29“). */
export const DURATION_UNKNOWN = 'Dauer nicht erkannt, z. B. 90, 1,5 h oder 1:30';
export const DURATION_RANGE = 'Dauer zwischen 5 min und 24 h';

/** Fehler zum Text im Dauer-Feld oder `null` (leer oder gültig, LOGIK.md 18). */
export function durationError(text: string): string | null {
  if (parseDuration(text) !== 'invalid') return null;
  return parseDurationForm(text) === null ? DURATION_UNKNOWN : DURATION_RANGE;
}

/** Fehlermeldung, wenn „Sichtbar ab“ nach der Deadline liegt. */
export const START_AFTER_DEADLINE = 'Liegt nach der Deadline';

/** „Sichtbar ab“ und Deadline gesetzt, und der Start liegt nach der Deadline. */
export function startAfterDeadline(d: Pick<TaskDraft, 'startDate' | 'deadlineDate'>): boolean {
  return d.startDate !== '' && d.deadlineDate !== '' && d.startDate > d.deadlineDate;
}

const FIELD_OF: Record<string, keyof DraftErrors> = {
  title: 'title',
  description: 'description',
  labelIds: 'labels',
  deadlineDate: 'deadline',
  deadlineTime: 'deadline',
  startDate: 'start',
  durationMin: 'duration',
  recurrence: 'recurrence',
  reminders: 'reminders',
  newSubtasks: 'subtasks',
};

/**
 * Ungefähre Größe des Aufgaben-Datensatzes als JSON in UTF-8. Zählt so, wie gespeichert wird
 * (`JSON.stringify`, also mit Maskierung von Anführungszeichen, Zeilenumbrüchen usw.).
 */
export function estimateTaskBytes(draft: TaskDraft, existing: Task | null = null): number {
  const placeholderId = '00000000-0000-4000-8000-000000000000';
  const placeholderInstant = '2026-01-01T00:00:00.000Z';
  const shape = {
    type: 'task',
    id: placeholderId,
    createdAt: placeholderInstant,
    updatedAt: placeholderInstant,
    deleted: false,
    completedAt: placeholderInstant,
    sortOrder: 1024.123456,
    ...existing,
    title: draft.title.trim(),
    description: draft.description,
    priority: draft.priority,
    projectId: draft.projectId,
    sectionId: draft.sectionId,
    parentId: draft.parentId,
    labelIds: draft.labelIds,
    deadlineDate: draft.deadlineDate,
    deadlineTime: draft.deadlineTime,
    startDate: '2026-01-01',
    durationMin: 1440,
    recurrence: draft.recurrence
      ? { ...(draft.recurrence.original ?? {}), freq: 'monthly', interval: 365, weekdays: [1, 2, 3, 4, 5, 6, 7], monthDay: 31, basis: 'completion' }
      : null,
  };
  return new TextEncoder().encode(JSON.stringify(shape)).length;
}

/** `27,4` für 28 057 Bytes. */
export function formatKib(bytes: number): string {
  const tenths = Math.round((bytes / 1024) * 10);
  return tenths % 10 === 0 ? String(tenths / 10) : `${Math.floor(tenths / 10)},${tenths % 10}`;
}

export function validateDraft(draft: TaskDraft, existing: Task | null = null): DraftErrors {
  const result = draftSchema.safeParse(draft);
  const errors: DraftErrors = {};
  const bytes = estimateTaskBytes(draft, existing);
  if (bytes > RECORD_SAVE_LIMIT_BYTES) {
    errors.description = `Die Aufgabe ist mit ${formatKib(bytes)} KiB zu groß zum Speichern (höchstens 32 KiB). Kürz die Beschreibung.`;
  }
  if (result.success) return errors;
  for (const issue of result.error.issues) {
    const field = FIELD_OF[String(issue.path[0])];
    if (!field || errors[field]) continue;
    errors[field] =
      field === 'recurrence' && issue.path[1] === 'interval'
        ? `Das Intervall muss zwischen 1 und ${LIMITS.intervalMax} liegen.`
        : issue.message;
  }
  return errors;
}

// ---------------------------------------------------------------------------
// Entwurf ↔ Datensätze
// ---------------------------------------------------------------------------

export function recurrenceToDraft(r: Recurrence | null): RecurrenceDraft | null {
  if (r === null) return null;
  const weekdaysOnly = r.freq === 'weekly' && r.interval === 1 && [...r.weekdays].sort().join() === '1,2,3,4,5';
  return {
    kind: weekdaysOnly ? 'weekdays' : r.freq,
    interval: String(r.interval),
    weekdays: [...r.weekdays],
    basis: r.basis,
    original: r,
  };
}

/**
 * Wiederholung aus dem Entwurf. `monthDay` wird bei monatlich/jährlich immer gesetzt
 * (Tag der Deadline); eine vorhandene Angabe bleibt, solange Rhythmus und Deadline gleich bleiben
 * (z. B. „am 31.“ bei einer auf den 30.04. gekürzten Deadline).
 */
export function draftToRecurrence(d: RecurrenceDraft, deadlineDate: LocalDate, previousDeadline: LocalDate | null): Recurrence {
  const original = d.original;
  const freq: Recurrence['freq'] = d.kind === 'weekdays' ? 'weekly' : d.kind;
  const interval = d.kind === 'weekdays' ? 1 : Number(d.interval);
  const weekdays = d.kind === 'weekdays' ? [1, 2, 3, 4, 5] : freq === 'weekly' ? [...d.weekdays].sort((a, b) => a - b) : [];
  let monthDay: number | null = null;
  if (freq === 'monthly' || freq === 'yearly') {
    const keep = original !== null && original.freq === freq && original.monthDay !== null && previousDeadline === deadlineDate;
    monthDay = keep ? original.monthDay : parseDate(deadlineDate).day;
  }
  return { ...(original ?? {}), freq, interval, weekdays, monthDay, basis: d.basis };
}

export function newRecurrenceDraft(kind: RecurrenceKind, deadlineDate: string, previous: RecurrenceDraft | null): RecurrenceDraft {
  const weekdays = kind === 'weekly' && isRealDate(deadlineDate) ? [isoWeekday(deadlineDate)] : [];
  return {
    kind,
    interval: previous?.interval ?? '1',
    weekdays: kind === 'weekly' && previous?.kind === 'weekly' ? previous.weekdays : weekdays,
    basis: previous?.basis ?? 'deadline',
    original: previous?.original ?? null,
  };
}

export function reminderToDraft(r: Reminder, zone: string): ReminderDraft {
  const at = r.kind === 'absolute' && r.at !== null ? `${localDate(r.at, zone)}T${formatTimeOfInstant(r.at, zone)}` : '';
  return { id: r.id, kind: r.kind, at, offsetMin: r.offsetMin === null ? '0' : String(r.offsetMin), existing: r };
}

export function taskToDraft(task: Task, reminders: readonly Reminder[], zone: string): TaskDraft {
  return {
    title: task.title,
    description: task.description,
    priority: task.priority,
    projectId: task.projectId,
    sectionId: task.sectionId,
    parentId: task.parentId,
    labelIds: [...task.labelIds],
    deadlineDate: task.deadlineDate ?? '',
    deadlineTime: task.deadlineTime ?? '',
    startDate: task.startDate ?? '',
    durationMin: task.durationMin === null ? '' : formatDuration(task.durationMin),
    recurrence: recurrenceToDraft(task.recurrence),
    reminders: reminders.map((r) => reminderToDraft(r, zone)),
    newSubtasks: [],
  };
}

export function emptyDraft(prefill: Partial<TaskDraft> = {}): TaskDraft {
  return {
    title: '',
    description: '',
    priority: 4,
    projectId: null,
    sectionId: null,
    parentId: null,
    labelIds: [],
    deadlineDate: '',
    deadlineTime: '',
    startDate: '',
    durationMin: '',
    recurrence: null,
    reminders: [],
    newSubtasks: [],
    ...prefill,
  };
}

export interface SaveContext {
  /** Bestehende Aufgabe oder `null` für eine neue. */
  existing: Task | null;
  /** Alle Aufgaben (für `sortOrder` und Unteraufgaben). */
  tasks: readonly Task[];
  /** Bisherige, nicht gelöschte Erinnerungen der Aufgabe. */
  existingReminders: readonly Reminder[];
  now: Instant;
  zone: string;
  newId: () => Id;
}

/** Minuten aus dem Dauer-Feld; leer oder ungültig (nach der Prüfung nicht möglich) → `null`. */
export function draftDuration(text: string): number | null {
  const parsed = parseDuration(text);
  return typeof parsed === 'number' ? parsed : null;
}

/** Datensätze zum Speichern; setzt eine gültige Prüfung voraus. */
export function draftToRecords(draft: TaskDraft, ctx: SaveContext): AppRecord[] {
  const { existing, now } = ctx;
  const base = { createdAt: now, updatedAt: now, deleted: false } as const;
  const deadlineDate = draft.deadlineDate === '' ? null : draft.deadlineDate;
  const deadlineTime = deadlineDate !== null && draft.deadlineTime !== '' ? draft.deadlineTime : null;
  const live = ctx.tasks.filter((t) => !t.deleted);

  // Unteraufgaben übernehmen Projekt und Abschnitt der Elternaufgabe.
  const parent = draft.parentId !== null ? live.find((t) => t.id === draft.parentId) : undefined;
  const projectId = parent ? parent.projectId : draft.projectId;
  const sectionId = parent ? parent.sectionId : projectId === null ? null : draft.sectionId;
  const parentId = parent ? parent.id : existing?.parentId ?? null;

  const sameList = (t: Task) =>
    t.id !== existing?.id && t.parentId === parentId && (parentId !== null || (t.projectId === projectId && t.sectionId === sectionId));
  const moved = existing === null || existing.projectId !== projectId || existing.sectionId !== sectionId || existing.parentId !== parentId;
  const sortOrder = moved ? sortOrderAtEnd(live.filter(sameList)) : existing.sortOrder;
  // Eine Unteraufgabe hat im Editor kein eigenes „Sichtbar ab“; ein vorhandener Wert bleibt.
  const startDate = parentId !== null ? (existing?.startDate ?? null) : draft.startDate === '' ? null : draft.startDate;

  const fields = {
    title: draft.title.trim(),
    description: draft.description,
    priority: draft.priority,
    projectId,
    sectionId,
    parentId,
    labelIds: [...new Set(draft.labelIds)],
    deadlineDate,
    deadlineTime,
    startDate,
    durationMin: draftDuration(draft.durationMin),
    recurrence:
      draft.recurrence !== null && deadlineDate !== null
        ? draftToRecurrence(draft.recurrence, deadlineDate, existing?.deadlineDate ?? null)
        : null,
    sortOrder,
  };
  const task: Task = existing
    ? { ...existing, ...fields }
    : { ...base, type: 'task', id: ctx.newId(), completedAt: null, ...fields };
  const records: AppRecord[] = [task];

  // Unteraufgaben ziehen beim Verschieben der Elternaufgabe mit (DATENMODELL.md).
  if (existing && task.parentId === null && (existing.projectId !== projectId || existing.sectionId !== sectionId)) {
    for (const s of live) if (s.parentId === task.id) records.push({ ...s, projectId, sectionId });
  }

  // Erinnerungen: neue anlegen, geänderte schreiben, entfernte löschen.
  const keptIds = new Set(draft.reminders.map((r) => r.id));
  for (const r of draft.reminders) {
    const isAbsolute = r.kind === 'absolute';
    const m = DATETIME.exec(r.at);
    const at = isAbsolute && m ? localToInstant(m[1] as string, m[2] as string, ctx.zone) : null;
    const offsetMin = isAbsolute ? null : Number(r.offsetMin);
    const prev = r.existing;
    if (prev && prev.kind === r.kind && prev.at === at && prev.offsetMin === offsetMin) continue;
    records.push(
      prev
        ? { ...prev, kind: r.kind, at, offsetMin }
        : { ...base, type: 'reminder', id: r.id, taskId: task.id, kind: r.kind, at, offsetMin },
    );
  }
  for (const prev of ctx.existingReminders) {
    if (!keptIds.has(prev.id)) records.push({ ...prev, deleted: true });
  }

  // Neue Unteraufgaben am Ende anhängen.
  const titles = draft.newSubtasks.map((s) => s.trim()).filter((s) => s !== '');
  if (titles.length > 0 && task.parentId === null) {
    let order = sortOrderAtEnd(live.filter((t) => t.parentId === task.id));
    for (const title of titles) {
      records.push({
        ...base,
        type: 'task',
        id: ctx.newId(),
        title,
        description: '',
        priority: 4,
        projectId,
        sectionId,
        parentId: task.id,
        labelIds: [],
        deadlineDate: null,
        deadlineTime: null,
        startDate: null,
        durationMin: null,
        recurrence: null,
        completedAt: null,
        sortOrder: order,
      });
      order += 1024;
    }
  }
  return records;
}

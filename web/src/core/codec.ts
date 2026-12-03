/**
 * Einlesen und Zurückschreiben roher Datensätze – LOGIC.md Abschnitt 7, DATA-MODEL.md.
 *
 * `parseRecord` prüft nach `spec/schema/records.schema.json`, mit einer bewussten Ausnahme:
 * Das UUID-Format von `id` und von Verweisen (`projectId`, `taskId`, `labelIds` …) wird nicht
 * geprüft (Testfälle nutzen kurze ids; die Logik darf ids nicht prüfen). Textlängen zählen wie
 * JSON Schema in Unicode-Codepunkten, nicht in UTF-16-Codeeinheiten.
 *
 * Datum und Zeitpunkt müssen außer dem Muster echte Kalenderwerte sein (LOGIC.md 9):
 * `2026-02-30` oder Stunde `25` → ungültig.
 *
 * Das gelesene Datensatz-Objekt enthält nur die bekannten Felder seiner Art, auch in `recurrence`
 * und `criteria` (`content` ist frei und bleibt ganz). Unbekannte Felder – oben und in
 * `recurrence`/`criteria` – erhält `mergeRecord` aus der gespeicherten Rohfassung.
 */
import { z } from 'zod';
import { RECORD_TYPES, SETTINGS_ID, type AppRecord, type RecordType } from './model';

const INSTANT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})\.\d{3}Z$/;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Tage im Monat (proleptischer gregorianischer Kalender, wie `java.time`). */
function daysInMonth(year: number, month: number): number {
  if (month === 2) return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

function isCalendarDate(y: string, m: string, d: string): boolean {
  const month = Number(m);
  const day = Number(d);
  return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(Number(y), month);
}

function isRealDate(s: string): boolean {
  const m = DATE.exec(s);
  return m !== null && isCalendarDate(m[1]!, m[2]!, m[3]!);
}

/** Zeitpunkt im Muster des Datenmodells mit echtem Kalendertag und Uhrzeit 00:00:00–23:59:59. */
function isRealInstant(s: string): boolean {
  const m = INSTANT.exec(s);
  return (
    m !== null && isCalendarDate(m[1]!, m[2]!, m[3]!) && Number(m[4]) <= 23 && Number(m[5]) <= 59 && Number(m[6]) <= 59
  );
}

/** Text mit Länge in Codepunkten (wie `minLength`/`maxLength` in JSON Schema). */
const text = (min: number, max: number) =>
  z.string().refine((s) => {
    const n = [...s].length;
    return n >= min && n <= max;
  }, `Länge ${min}–${max} Zeichen`);

const instant = z.string().refine(isRealInstant, 'kein gültiger Zeitpunkt');
const date = z.string().refine(isRealDate, 'kein gültiges Datum');
const time = z.string().regex(TIME);
/** Verweis/id: Format wird bewusst nicht geprüft. */
const ref = z.string();
const color = text(1, 20);
const sortOrder = z.number();
const int = (min: number, max: number) => z.number().int().min(min).max(max);
const unique = (arr: readonly unknown[]) => new Set(arr).size === arr.length;

const base = {
  id: ref,
  createdAt: instant,
  updatedAt: instant,
  deleted: z.boolean(),
  /** Optional (AP20): `null` ist wie bei allen optionalen Feldern ungültig. */
  deletedWith: ref.optional(),
};

const recurrence = z.object({
  freq: z.enum(['daily', 'weekly', 'monthly', 'yearly']),
  interval: int(1, 365),
  weekdays: z.array(int(1, 7)).max(7).refine(unique, 'doppelte Wochentage'),
  monthDay: int(1, 31).nullable(),
  basis: z.enum(['deadline', 'completion']),
});

const criteria = z.object({
  priorities: z.array(int(1, 4)).refine(unique, 'doppelte Prioritäten').optional(),
  projectIds: z.array(z.string()).optional(),
  labelIds: z.array(z.string()).optional(),
  labelMode: z.enum(['any', 'all']).optional(),
  deadline: z.enum(['none', 'overdue', 'today', 'next7', 'next30', 'any']).optional(),
  scheduled: z.enum(['yes', 'no']).optional(),
});

/** Ein JSON-Objekt (kein Array, nicht `null`); unbekannte Inhalte bleiben erhalten. */
const jsonObject = z.custom<Record<string, unknown>>(
  (v) => typeof v === 'object' && v !== null && !Array.isArray(v),
  'Objekt erwartet',
);

const SCHEMAS = {
  project: z.object({
    type: z.literal('project'),
    ...base,
    name: text(1, 120),
    color,
    sortOrder,
    archived: z.boolean(),
    viewMode: z.enum(['list', 'board']),
  }),
  section: z.object({
    type: z.literal('section'),
    ...base,
    projectId: ref,
    name: text(1, 120),
    sortOrder,
  }),
  task: z.object({
    type: z.literal('task'),
    ...base,
    title: text(1, 500),
    description: text(0, 10_000),
    priority: int(1, 4),
    projectId: ref.nullable(),
    sectionId: ref.nullable(),
    parentId: ref.nullable(),
    labelIds: z.array(ref).max(20),
    deadlineDate: date.nullable(),
    deadlineTime: time.nullable(),
    /** Optional seit W5 (LOGIC.md 16): fehlt = `null`; `null` ist hier ausdrücklich erlaubt. */
    startDate: date.nullable().default(null),
    durationMin: int(5, 1440).nullable(),
    recurrence: recurrence.nullable(),
    completedAt: instant.nullable(),
    sortOrder,
  }),
  label: z.object({
    type: z.literal('label'),
    ...base,
    name: text(1, 60),
    color,
  }),
  reminder: z.object({
    type: z.literal('reminder'),
    ...base,
    taskId: ref,
    kind: z.enum(['absolute', 'beforeDeadline', 'beforeBlock']),
    at: instant.nullable(),
    offsetMin: int(0, 40_320).nullable(),
  }),
  timeBlock: z.object({
    type: z.literal('timeBlock'),
    ...base,
    taskId: ref,
    startAt: instant,
    endAt: instant,
    /** Optional since W25 (LOGIC.md 21): missing = `null`; `null` is explicitly allowed here. */
    doneAt: instant.nullable().default(null),
  }),
  completion: z.object({
    type: z.literal('completion'),
    ...base,
    taskId: ref,
    completedAt: instant,
    deadlineDate: date.nullable(),
  }),
  filter: z.object({
    type: z.literal('filter'),
    ...base,
    name: text(1, 60),
    color,
    sortOrder,
    criteria,
  }),
  template: z.object({
    type: z.literal('template'),
    ...base,
    name: text(1, 120),
    content: jsonObject,
  }),
  settings: z.object({
    type: z.literal('settings'),
    ...base,
    id: z.literal(SETTINGS_ID),
    dailyCapacityMin: int(0, 1440).optional(),
    defaultBlockMin: int(5, 1440).optional(),
    weekStart: z.union([z.literal(1), z.literal(7)]).optional(),
    defaultReminderTime: time.optional(),
    plannerStartHour: int(0, 23).optional(),
    purgeMonths: int(1, 120).optional(),
    /** Seit W17 (LOGIC.md 19): −1 = aus. */
    defaultReminderAllDayMin: int(-1, 40_320).optional(),
    defaultReminderTimedMin: int(-1, 40_320).optional(),
  }),
} satisfies Record<RecordType, z.ZodType>;

/** Bekannte Felder je Art (für `mergeRecord`). */
export const KNOWN_FIELDS: Readonly<Record<RecordType, readonly string[]>> = Object.fromEntries(
  RECORD_TYPES.map((t) => [t, Object.keys(SCHEMAS[t].shape)]),
) as unknown as Record<RecordType, readonly string[]>;

export type ParseResult =
  | { status: 'valid'; record: AppRecord }
  /** Art, die diese App-Version nicht kennt: speichern und weiterreichen, nicht anzeigen. */
  | { status: 'unknown'; type: string }
  /** Schema verletzt: speichern, nicht anzeigen. `reason` ist nur zur Fehlersuche gedacht. */
  | { status: 'invalid'; reason: string };

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isRecordType(t: string): t is RecordType {
  return (RECORD_TYPES as readonly string[]).includes(t);
}

/** Liest ein rohes JSON-Objekt als Datensatz. Wirft nie. */
export function parseRecord(raw: unknown): ParseResult {
  try {
    if (!isPlainObject(raw)) return { status: 'invalid', reason: 'kein Objekt' };
    const type = raw.type;
    if (typeof type !== 'string') return { status: 'invalid', reason: 'type fehlt oder ist kein Text' };
    if (!isRecordType(type)) return { status: 'unknown', type };
    const result = SCHEMAS[type].safeParse(raw);
    if (!result.success) {
      const issue = result.error.issues[0];
      const path = issue?.path.map(String).join('.') ?? '';
      return { status: 'invalid', reason: `${type}.${path}: ${issue?.message ?? 'ungültig'}` };
    }
    return { status: 'valid', record: result.data as AppRecord };
  } catch {
    return { status: 'invalid', reason: 'Prüfung fehlgeschlagen' };
  }
}

/** Bekannte Felder verschachtelter Objekte, in denen unbekannte Felder erhalten bleiben. */
const NESTED_KNOWN_FIELDS: Readonly<Record<string, readonly string[]>> = {
  recurrence: Object.keys(recurrence.shape),
  criteria: Object.keys(criteria.shape),
};

/** Wie `mergeRecord`, für ein Objekt: bekannte Felder aus `next`, unbekannte aus `stored`. */
function mergeObject(stored: unknown, next: Record<string, unknown>, known: readonly string[]): Record<string, unknown> {
  const knownSet = new Set<string>(known);
  const entries: [string, unknown][] = [];
  if (isPlainObject(stored)) {
    for (const [k, v] of Object.entries(stored)) if (!knownSet.has(k)) entries.push([k, v]);
  }
  for (const k of known) {
    if (Object.prototype.hasOwnProperty.call(next, k) && next[k] !== undefined) entries.push([k, next[k]]);
  }
  // Object.fromEntries legt eigene Eigenschaften an (auch für „__proto__“), ohne den Prototyp zu ändern.
  return Object.fromEntries(entries);
}

/**
 * Rohfassung zum Speichern/Hochladen: Die bekannten Felder der Art von `record` kommen aus
 * `record` (fehlt ein bekanntes, optionales Feld dort, fehlt es auch im Ergebnis), alle übrigen
 * Felder bleiben aus `stored` unverändert erhalten. Dasselbe gilt innerhalb von `recurrence` und
 * `criteria`, wenn beide Fassungen dort ein Objekt haben (LOGIC.md 9). `stored` = `null` oder
 * kein Objekt → nur `record`. Eingaben werden nicht verändert.
 */
export function mergeRecord(stored: unknown, record: AppRecord): Record<string, unknown> {
  const merged = mergeObject(stored, record as unknown as Record<string, unknown>, KNOWN_FIELDS[record.type]);
  if (!isPlainObject(stored)) return merged;
  for (const [field, known] of Object.entries(NESTED_KNOWN_FIELDS)) {
    if (!KNOWN_FIELDS[record.type].includes(field)) continue;
    const next = merged[field];
    if (isPlainObject(next) && isPlainObject(stored[field])) {
      merged[field] = mergeObject(stored[field], next, known);
    }
  }
  return merged;
}

/**
 * Grabstein zu einer gespeicherten Rohfassung (DATENMODELL „Löschen mit Folgen“, AP20):
 * `{ type, id, createdAt, updatedAt, deleted: true }`, ohne Inhalt und ohne unbekannte Felder –
 * also bewusst **nicht** über `mergeRecord`. `createdAt` kommt aus `stored` (fehlt es dort oder ist
 * es kein gültiger Zeitpunkt: `updatedAt`).
 *
 * Liefert `null`, wenn `stored` kein gelöschter Datensatz der Art `type` mit der id `id` ist:
 * Nicht gelöschte Datensätze werden nie zu Grabsteinen.
 */
export function tombstoneOf(stored: unknown, type: string, id: string, updatedAt: string): Record<string, unknown> | null {
  if (!isPlainObject(stored) || stored.type !== type || stored.id !== id || stored.deleted !== true) return null;
  const createdAt = typeof stored.createdAt === 'string' && isRealInstant(stored.createdAt) ? stored.createdAt : updatedAt;
  return { type, id, createdAt, updatedAt, deleted: true };
}

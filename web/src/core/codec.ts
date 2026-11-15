/**
 * Einlesen und Zurückschreiben roher Datensätze – LOGIK.md Abschnitt 7, DATENMODELL.md.
 *
 * `parseRecord` prüft nach `spec/schema/records.schema.json`, mit einer bewussten Ausnahme:
 * Das UUID-Format von `id` und von Verweisen (`projectId`, `taskId`, `labelIds` …) wird nicht
 * geprüft (Testfälle nutzen kurze ids; die Logik darf ids nicht prüfen). Textlängen zählen wie
 * JSON Schema in Unicode-Codepunkten, nicht in UTF-16-Codeeinheiten.
 *
 * Das gelesene Datensatz-Objekt enthält nur die bekannten Felder seiner Art. Unbekannte Felder
 * auf oberster Ebene erhält `mergeRecord` aus der gespeicherten Rohfassung. In verschachtelten
 * Objekten (`recurrence`, `criteria`, `content`) bleiben unbekannte Felder direkt erhalten.
 */
import { z } from 'zod';
import { RECORD_TYPES, SETTINGS_ID, type AppRecord, type RecordType } from './model';

const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Text mit Länge in Codepunkten (wie `minLength`/`maxLength` in JSON Schema). */
const text = (min: number, max: number) =>
  z.string().refine((s) => {
    const n = [...s].length;
    return n >= min && n <= max;
  }, `Länge ${min}–${max} Zeichen`);

const instant = z.string().regex(INSTANT);
const date = z.string().regex(DATE);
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
};

const recurrence = z.looseObject({
  freq: z.enum(['daily', 'weekly', 'monthly', 'yearly']),
  interval: int(1, 365),
  weekdays: z.array(int(1, 7)).max(7).refine(unique, 'doppelte Wochentage'),
  monthDay: int(1, 31).nullable(),
  basis: z.enum(['deadline', 'completion']),
});

const criteria = z.looseObject({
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

/**
 * Rohfassung zum Speichern/Hochladen: Die bekannten Felder der Art von `record` kommen aus
 * `record` (fehlt ein bekanntes, optionales Feld dort, fehlt es auch im Ergebnis), alle übrigen
 * Felder bleiben aus `stored` unverändert erhalten. `stored` = `null` oder kein Objekt → nur
 * `record`. Eingaben werden nicht verändert.
 */
export function mergeRecord(stored: unknown, record: AppRecord): Record<string, unknown> {
  const known = KNOWN_FIELDS[record.type];
  const knownSet = new Set<string>(known);
  const entries: [string, unknown][] = [];
  if (isPlainObject(stored)) {
    for (const [k, v] of Object.entries(stored)) if (!knownSet.has(k)) entries.push([k, v]);
  }
  const source = record as unknown as Record<string, unknown>;
  for (const k of known) {
    if (Object.prototype.hasOwnProperty.call(source, k) && source[k] !== undefined) entries.push([k, source[k]]);
  }
  // Object.fromEntries legt eigene Eigenschaften an (auch für „__proto__“), ohne den Prototyp zu ändern.
  return Object.fromEntries(entries);
}

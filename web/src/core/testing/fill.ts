/**
 * Testhilfe: füllt verkürzte Datensätze aus Testfällen auf (docs/LOGIK.md Abschnitt 8).
 *
 * Vorgaben laut Tabelle in LOGIK.md, je nur für Felder, die die Art hat. Zusätzlich (nicht in der
 * Tabelle, für vollständige Datensätze nötig – siehe Beschreibung in spec/proposed/ap2-*.json):
 * - `createdAt`/`updatedAt`: `2026-01-01T00:00:00.000Z`
 * - `name`: gleich der `id` (project, section, label, filter, template)
 * - `color`: `gray`; `archived`: `false`; `viewMode`: `list`; `criteria`/`content`: `{}`
 */
import type { AppRecord, DataSnapshot, RecordType, Settings } from '../model';
import { SETTINGS_ID } from '../model';

export const PLACEHOLDER_INSTANT = '2026-01-01T00:00:00.000Z';

type Raw = Record<string, unknown>;

const TYPE_DEFAULTS: Record<RecordType, (id: string) => Raw> = {
  project: (id) => ({ name: id, color: 'gray', sortOrder: 0, archived: false, viewMode: 'list' }),
  section: (id) => ({ name: id, sortOrder: 0 }),
  task: (id) => ({
    title: id,
    description: '',
    priority: 4,
    projectId: null,
    sectionId: null,
    parentId: null,
    labelIds: [],
    deadlineDate: null,
    deadlineTime: null,
    durationMin: null,
    recurrence: null,
    completedAt: null,
    sortOrder: 0,
  }),
  label: (id) => ({ name: id, color: 'gray' }),
  reminder: () => ({ at: null, offsetMin: null }),
  timeBlock: () => ({}),
  completion: () => ({ deadlineDate: null }),
  filter: (id) => ({ name: id, color: 'gray', sortOrder: 0, criteria: {} }),
  template: (id) => ({ name: id, content: {} }),
  // Fehlende Einstellungsfelder bedeuten „Vorgabe“ – sie werden nicht eingetragen.
  settings: () => ({}),
};

export function fillRecord<T extends AppRecord = AppRecord>(type: RecordType, partial: Raw): T {
  const id = type === 'settings' ? SETTINGS_ID : String(partial.id);
  return {
    type,
    id,
    createdAt: PLACEHOLDER_INSTANT,
    updatedAt: PLACEHOLDER_INSTANT,
    deleted: false,
    ...TYPE_DEFAULTS[type](id),
    ...partial,
  } as unknown as T;
}

/** Datensatz mit eigenem `type`-Feld (z. B. in erwarteten Ergebnislisten). */
export function fillTyped(partial: Raw): AppRecord {
  return fillRecord(partial.type as RecordType, partial);
}

const COLLECTIONS = {
  projects: 'project',
  sections: 'section',
  tasks: 'task',
  labels: 'label',
  reminders: 'reminder',
  timeBlocks: 'timeBlock',
  completions: 'completion',
  filters: 'filter',
  templates: 'template',
} as const satisfies Record<Exclude<keyof DataSnapshot, 'settings'>, RecordType>;

/**
 * Baut einen `DataSnapshot` aus der Eingabe eines Testfalls. Fehlende Listen sind leer;
 * fehlt `settings`, gibt es keinen Einstellungs-Datensatz (= alle Vorgaben).
 */
export function snapshotFrom(input: Raw): DataSnapshot {
  const snap: Record<string, unknown> = {};
  for (const [key, type] of Object.entries(COLLECTIONS)) {
    const list = (input[key] as Raw[] | undefined) ?? [];
    snap[key] = list.map((r) => fillRecord(type, r));
  }
  const settings = input.settings as Raw | null | undefined;
  snap.settings = settings == null ? null : fillRecord<Settings>('settings', settings);
  return snap as unknown as DataSnapshot;
}

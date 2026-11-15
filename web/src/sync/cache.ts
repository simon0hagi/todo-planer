/**
 * Datenbestand im Arbeitsspeicher für `Repository.getSnapshot`.
 *
 * Enthält nur Datensätze, die `parseRecord` als gültig liest. Ungültige und unbekannte Arten
 * bleiben in der Datenbank, erscheinen hier aber nicht. Der Schnappschuss und seine Listen
 * behalten ihre Referenz, solange sich an ihnen nichts ändert; Listen sind nach `id` sortiert.
 */
import { EMPTY_SNAPSHOT, parseRecord, type AppRecord, type DataSnapshot, type RecordType, type Settings } from '../core';

type ListKey = Exclude<keyof DataSnapshot, 'settings'>;

const LIST_KEYS: Readonly<Record<Exclude<RecordType, 'settings'>, ListKey>> = {
  project: 'projects',
  section: 'sections',
  task: 'tasks',
  label: 'labels',
  reminder: 'reminders',
  timeBlock: 'timeBlocks',
  completion: 'completions',
  filter: 'filters',
  template: 'templates',
};

interface Entry {
  json: string;
  record: AppRecord | null;
}

function readRecord(id: string, json: string): AppRecord | null {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  const parsed = parseRecord(raw);
  return parsed.status === 'valid' && parsed.record.id === id ? parsed.record : null;
}

export class RecordCache {
  private readonly entries = new Map<string, Entry>();
  private readonly byType = new Map<RecordType, Map<string, AppRecord>>();
  private snapshot: DataSnapshot = EMPTY_SNAPSHOT;

  getSnapshot(): DataSnapshot {
    return this.snapshot;
  }

  /**
   * Übernimmt den Stand einzelner Datensätze (`json` = `undefined`: nicht mehr vorhanden).
   * Rückgabe: ob sich der Schnappschuss geändert hat.
   */
  apply(updates: Iterable<readonly [id: string, json: string | undefined]>): boolean {
    const touched = new Set<RecordType>();
    for (const [id, json] of updates) {
      const old = this.entries.get(id);
      if (old?.json === json) continue;
      if (old?.record) {
        this.byType.get(old.record.type)?.delete(id);
        touched.add(old.record.type);
      }
      if (json === undefined) {
        this.entries.delete(id);
        continue;
      }
      const record = readRecord(id, json);
      this.entries.set(id, { json, record });
      if (record) {
        let map = this.byType.get(record.type);
        if (!map) this.byType.set(record.type, (map = new Map()));
        map.set(id, record);
        touched.add(record.type);
      }
    }
    if (touched.size === 0) return false;

    const next: DataSnapshot = { ...this.snapshot };
    for (const type of touched) {
      const records = [...(this.byType.get(type)?.values() ?? [])];
      if (type === 'settings') {
        next.settings = (records[0] as Settings | undefined) ?? null;
      } else {
        records.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
        (next as unknown as Record<ListKey, AppRecord[]>)[LIST_KEYS[type]] = records;
      }
    }
    this.snapshot = next;
    return true;
  }
}

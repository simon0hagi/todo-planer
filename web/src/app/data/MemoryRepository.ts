/**
 * `Repository` im Arbeitsspeicher (AP4) – für Tests. Die Website selbst benutzt die Dexie-Fassung
 * mit Abgleich (`web/src/sync/`). Verhält sich nach den Kommentaren in `core/repository.ts`:
 *
 * - `write` setzt `updatedAt` auf jetzt, mindestens 1 ms nach dem bisher gespeicherten Wert,
 * - erhält unbekannte Felder der gespeicherten Rohfassung (`mergeRecord`),
 * - prüft jeden Datensatz (`parseRecord`, höchstens 32 KiB als JSON) und speichert alle oder keinen,
 * - markiert geschriebene Datensätze als noch nicht hochgeladen und stößt den Abgleich an,
 * - `getSnapshot` liefert dieselbe Referenz, solange sich nichts geändert hat; Listen, die eine
 *   Änderung nicht betrifft, behalten ebenfalls ihre Referenz.
 */
import {
  EMPTY_SNAPSHOT,
  mergeRecord,
  parseRecord,
  tombstoneOf,
  type AppRecord,
  type DataSnapshot,
  type Instant,
  type RecordRef,
  type RecordType,
  type Repository,
} from '../../core';

type Raw = Record<string, unknown>;

interface Entry {
  raw: Raw;
  /** Gelesene Fassung (nur bekannte Felder); `null` bei unbekannter Art oder ungültigem Inhalt. */
  record: AppRecord | null;
}

export interface MemoryRepositoryOptions {
  /** Uhr; Vorgabe `Date.now`. */
  now?: () => number;
  /** Rohfassungen zum Start. Ungültige werden gespeichert, nicht gezeigt. */
  initial?: readonly unknown[];
  /** Wird nach jedem erfolgreichen `write` aufgerufen („Abgleich anstoßen“). */
  onWrite?: () => void;
}

const LIST_OF: Record<Exclude<RecordType, 'settings'>, keyof Omit<DataSnapshot, 'settings'>> = {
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

export class WriteRejectedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WriteRejectedError';
  }
}

/** Obergrenze je Datensatz als JSON in UTF-8 (DATENMODELL.md „Größe“). */
export const MAX_RECORD_BYTES = 32 * 1024;

export function recordBytes(raw: unknown): number {
  return new TextEncoder().encode(JSON.stringify(raw)).length;
}

export class MemoryRepository implements Repository {
  private readonly entries = new Map<string, Entry>();
  private readonly dirty = new Set<string>();
  private readonly listeners = new Set<() => void>();
  private readonly now: () => number;
  private onWrite: (() => void) | undefined;
  private snapshot: DataSnapshot = EMPTY_SNAPSHOT;

  constructor(options: MemoryRepositoryOptions = {}) {
    this.now = options.now ?? (() => Date.now());
    this.onWrite = options.onWrite;
    for (const raw of options.initial ?? []) {
      if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) continue;
      const r = raw as Raw;
      if (typeof r.type !== 'string' || typeof r.id !== 'string') continue;
      const parsed = parseRecord(r);
      this.entries.set(r.id, { raw: r, record: parsed.status === 'valid' ? parsed.record : null });
    }
    this.snapshot = this.buildSnapshot(null);
  }

  getSnapshot = (): DataSnapshot => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** Für den Abgleich (später) und die Anzeige „ausstehend“. */
  get pendingCount(): number {
    return this.dirty.size;
  }

  /** Alle gespeicherten Rohfassungen, einschließlich unbekannter und ungültiger. */
  rawRecords(): Raw[] {
    return [...this.entries.values()].map((e) => e.raw);
  }

  setOnWrite(onWrite: (() => void) | undefined): void {
    this.onWrite = onWrite;
  }

  write = async (records: AppRecord[]): Promise<void> => {
    if (records.length === 0) return;
    const nowMs = this.now();
    const staged = new Map<string, Entry>();

    for (const record of records) {
      // Schlüssel ist allein die id (SYNC.md).
      const key = record.id;
      const previous = staged.get(key) ?? this.entries.get(key);
      const previousMs = previous ? Date.parse(String(previous.raw.updatedAt)) : Number.NaN;
      const updatedMs = Number.isNaN(previousMs) ? nowMs : Math.max(nowMs, previousMs + 1);
      const updatedAt: Instant = new Date(updatedMs).toISOString();
      const next = { ...record, updatedAt } as AppRecord;
      const raw = mergeRecord(previous?.raw ?? null, next);
      const parsed = parseRecord(raw);
      if (parsed.status !== 'valid') {
        // Alle oder keiner: nichts wurde übernommen.
        throw new WriteRejectedError(`Datensatz ${record.type} ist ungültig`);
      }
      if (recordBytes(raw) > MAX_RECORD_BYTES) {
        throw new WriteRejectedError(`Datensatz ${record.type} ist größer als 32 KiB`);
      }
      staged.set(key, { raw, record: parsed.record });
    }

    const changedTypes = new Set<RecordType>();
    for (const [key, entry] of staged) {
      this.entries.set(key, entry);
      this.dirty.add(key);
      if (entry.record) changedTypes.add(entry.record.type);
    }
    this.snapshot = this.buildSnapshot(changedTypes);
    for (const listener of [...this.listeners]) listener();
    this.onWrite?.();
  };

  /** Siehe `Repository.writeTombstones`: ersetzt die Rohfassung, ohne `mergeRecord`. */
  writeTombstones = async (refs: readonly RecordRef[]): Promise<void> => {
    if (refs.length === 0) return;
    const nowMs = this.now();
    const staged = new Map<string, Entry>();
    const changedTypes = new Set<RecordType>();
    for (const ref of refs) {
      if (staged.has(ref.id)) continue;
      const previous = this.entries.get(ref.id);
      if (!previous) continue;
      const previousMs = Date.parse(String(previous.raw.updatedAt));
      const updatedAt = new Date(Number.isNaN(previousMs) ? nowMs : Math.max(nowMs, previousMs + 1)).toISOString();
      const raw = tombstoneOf(previous.raw, ref.type, ref.id, updatedAt);
      if (raw === null) throw new WriteRejectedError(`Datensatz ${ref.type} ist nicht gelöscht`);
      staged.set(ref.id, { raw, record: null });
      // Der Grabstein fällt aus der Liste seiner Art.
      if (previous.record) changedTypes.add(previous.record.type);
    }
    if (staged.size === 0) return;
    for (const [key, entry] of staged) {
      this.entries.set(key, entry);
      this.dirty.add(key);
    }
    this.snapshot = this.buildSnapshot(changedTypes);
    for (const listener of [...this.listeners]) listener();
    this.onWrite?.();
  };

  /**
   * Neuer Snapshot. `changed = null` → alle Listen neu; sonst nur die betroffenen, die übrigen
   * behalten ihre Referenz.
   */
  private buildSnapshot(changed: ReadonlySet<RecordType> | null): DataSnapshot {
    const prev = this.snapshot;
    const lists: Record<string, AppRecord[]> = {};
    let settings = prev.settings;
    const rebuildAll = changed === null;
    for (const type of Object.keys(LIST_OF) as (keyof typeof LIST_OF)[]) {
      if (rebuildAll || changed.has(type)) lists[LIST_OF[type]] = [];
    }
    if (rebuildAll || changed.has('settings')) settings = null;

    for (const entry of this.entries.values()) {
      const r = entry.record;
      if (r === null) continue;
      if (r.type === 'settings') {
        if (rebuildAll || changed.has('settings')) settings = r;
        continue;
      }
      const list = lists[LIST_OF[r.type]];
      if (list) list.push(r);
    }

    return {
      projects: (lists.projects as DataSnapshot['projects'] | undefined) ?? prev.projects,
      sections: (lists.sections as DataSnapshot['sections'] | undefined) ?? prev.sections,
      tasks: (lists.tasks as DataSnapshot['tasks'] | undefined) ?? prev.tasks,
      labels: (lists.labels as DataSnapshot['labels'] | undefined) ?? prev.labels,
      reminders: (lists.reminders as DataSnapshot['reminders'] | undefined) ?? prev.reminders,
      timeBlocks: (lists.timeBlocks as DataSnapshot['timeBlocks'] | undefined) ?? prev.timeBlocks,
      completions: (lists.completions as DataSnapshot['completions'] | undefined) ?? prev.completions,
      filters: (lists.filters as DataSnapshot['filters'] | undefined) ?? prev.filters,
      templates: (lists.templates as DataSnapshot['templates'] | undefined) ?? prev.templates,
      settings,
    };
  }
}

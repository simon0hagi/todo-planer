/**
 * Lokale Datenbank (IndexedDB über Dexie).
 *
 * - `records`: ein Eintrag je Datensatz. `json` ist die vollständige Rohfassung als JSON-Text
 *   (so bleiben unbekannte Felder und unbekannte Arten unverändert erhalten); die übrigen Spalten
 *   sind daraus abgeleitet. `dirty` ist 0/1, weil IndexedDB Wahrheitswerte nicht indizieren kann.
 * - `meta`: einzelne Werte zum Abgleich. Der Schlüssel der Kopplung liegt hier im Klartext
 *   (docs/SYNC.md, „Kopplung“: nur auf eigenen Geräten koppeln).
 *
 * Schema-Änderungen: neue `version(n)` mit `upgrade` ergänzen, bestehende nie verändern.
 */
import Dexie, { type Table } from 'dexie';
import type { SyncErrorCode } from '../core/repository';
import { isStrictInstant, isSyncErrorCode, type ServerRecord } from './protocol';

export interface RecordRow {
  id: string;
  type: string;
  updatedAt: string;
  deleted: boolean;
  dirty: 0 | 1;
  json: string;
}

export interface SyncMeta {
  cursor: number;
  epoch: string | null;
  deviceId: string | null;
  url: string | null;
  key: string | null;
  lastSyncAt: string | null;
  lastError: SyncErrorCode | null;
  /** Schon angewendeter Aufräumstand des Servers (AP21); `null` = keiner. */
  purgedBefore: string | null;
}

type MetaName = keyof SyncMeta;

interface MetaRow {
  name: MetaName;
  value: string | number | null;
}

export interface IndexedDbOptions {
  indexedDB?: IDBFactory;
  IDBKeyRange?: typeof IDBKeyRange;
}

export const DEFAULT_DATABASE_NAME = 'todo-planer';

export class SyncDatabase extends Dexie {
  records!: Table<RecordRow, string>;
  meta!: Table<MetaRow, string>;

  constructor(name: string, idb: IndexedDbOptions = {}) {
    super(name, {
      ...(idb.indexedDB ? { indexedDB: idb.indexedDB } : {}),
      ...(idb.IDBKeyRange ? { IDBKeyRange: idb.IDBKeyRange } : {}),
    });
    this.version(1).stores({
      records: 'id, type, dirty',
      meta: 'name',
    });
  }
}

/** Liest die Meta-Werte; Unlesbares zählt als nicht vorhanden. */
export async function readMeta(db: SyncDatabase): Promise<SyncMeta> {
  const values = new Map<string, unknown>();
  for (const row of await db.meta.toArray()) values.set(row.name, row.value);
  const text = (name: MetaName): string | null => {
    const v = values.get(name);
    return typeof v === 'string' && v !== '' ? v : null;
  };
  const cursor = values.get('cursor');
  const lastError = values.get('lastError');
  const purgedBefore = values.get('purgedBefore');
  return {
    cursor: typeof cursor === 'number' && Number.isSafeInteger(cursor) && cursor >= 0 ? cursor : 0,
    epoch: text('epoch'),
    deviceId: text('deviceId'),
    url: text('url'),
    key: text('key'),
    lastSyncAt: text('lastSyncAt'),
    lastError: isSyncErrorCode(lastError) ? lastError : null,
    purgedBefore: isStrictInstant(purgedBefore) ? purgedBefore : null,
  };
}

export async function writeMeta(db: SyncDatabase, patch: Partial<SyncMeta>): Promise<void> {
  const rows: MetaRow[] = [];
  for (const [name, value] of Object.entries(patch)) {
    if (value !== undefined) rows.push({ name: name as MetaName, value });
  }
  await db.meta.bulkPut(rows);
}

/** Zeile für eine vollständige Fassung vom Server (nicht dirty). */
export function rowFromServer(record: ServerRecord): RecordRow {
  return {
    id: record.id,
    type: record.type,
    updatedAt: record.updatedAt,
    deleted: record.deleted,
    dirty: 0,
    json: JSON.stringify(record),
  };
}

export function countDirty(db: SyncDatabase): Promise<number> {
  return db.records.where('dirty').equals(1).count();
}

export async function markAllDirty(db: SyncDatabase): Promise<void> {
  await db.records.where('dirty').equals(0).modify({ dirty: 1 });
}

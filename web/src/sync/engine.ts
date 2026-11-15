/**
 * Ein einzelner Abgleich gegen den Server – docs/SYNC.md, „Ein Abgleich“, Schritte 1–6.
 * Wann und wie oft abgeglichen wird, entscheidet store.ts.
 */
import type { SyncErrorCode } from '../core/repository';
import { applySyncResponse, type RecordStamp } from './apply';
import { countDirty, markAllDirty, readMeta, rowFromServer, writeMeta, type RecordRow, type SyncDatabase } from './db';
import { callServer, parseSyncResponse, syncBodyFrame, utf8Length, type FetchLike, type TimerApi } from './protocol';

export interface RoundDeps {
  fetch: FetchLike;
  timers: TimerApi;
  /** Uhr in Millisekunden seit 1970. */
  now: () => number;
  timeoutMs: number;
  maxBatchRecords: number;
  maxBodyBytes: number;
  /** Bricht den laufenden Aufruf ab (Entkoppeln, Schließen). */
  signal: AbortSignal;
}

export type RoundOutcome =
  /** Keine Kopplung vorhanden. */
  | { kind: 'unpaired' }
  /** Kopplung oder Stand haben sich während des Aufrufs geändert: Ergebnis verworfen. */
  | { kind: 'stale' }
  /** Fehler; in der Datenbank als `lastError` vermerkt, sonst nichts geändert. */
  | { kind: 'error'; error: SyncErrorCode }
  /** Antwort angewendet. `again`: sofort weiter abgleichen (Schritt 7 bzw. neue `epoch`). */
  | { kind: 'applied'; changedIds: string[]; again: boolean };

export function toInstant(ms: number): string {
  return new Date(ms).toISOString();
}

/** Schritt 1: höchstens `maxRecords` Datensätze, Rumpf unter `maxBodyBytes` (mindestens einer). */
function selectBatch(rows: readonly RecordRow[], frameBytes: number, maxRecords: number, maxBodyBytes: number): RecordRow[] {
  const batch: RecordRow[] = [];
  let size = frameBytes;
  for (const row of rows) {
    if (batch.length >= maxRecords) break;
    const add = utf8Length(row.json) + (batch.length > 0 ? 1 : 0);
    if (batch.length > 0 && size + add >= maxBodyBytes) break;
    batch.push(row);
    size += add;
  }
  return batch;
}

export async function runSyncRound(db: SyncDatabase, deps: RoundDeps): Promise<RoundOutcome> {
  const meta = await readMeta(db);
  const { url, key } = meta;
  if (url === null || key === null) return { kind: 'unpaired' };

  const frame = syncBodyFrame(key, meta.deviceId ?? 'unknown', meta.cursor);
  const dirtyRows = await db.records.where('dirty').equals(1).limit(deps.maxBatchRecords).toArray();
  const batch = selectBatch(
    dirtyRows,
    utf8Length(frame.head) + utf8Length(frame.tail),
    deps.maxBatchRecords,
    deps.maxBodyBytes,
  );
  const sent: RecordStamp[] = batch.map((row) => ({ id: row.id, updatedAt: row.updatedAt }));
  const body = frame.head + batch.map((row) => row.json).join(',') + frame.tail;

  // Schritt 2.
  const call = await callServer(deps.fetch, url, body, deps.timeoutMs, deps.timers, deps.signal);
  if (deps.signal.aborted) return { kind: 'stale' };
  const response: ReturnType<typeof parseSyncResponse> = call.ok ? parseSyncResponse(call.json) : call;

  return db.transaction('rw', db.records, db.meta, async (): Promise<RoundOutcome> => {
    const current = await readMeta(db);
    if (current.url !== url || current.key !== key) return { kind: 'stale' };
    if (!response.ok) {
      await writeMeta(db, { lastError: response.error });
      return { kind: 'error', error: response.error };
    }
    if (current.cursor !== meta.cursor || current.epoch !== meta.epoch) return { kind: 'stale' };

    // Schritte 3–6 auf den betroffenen Datensätzen.
    const ids = [...new Set([...sent.map((s) => s.id), ...response.changes.map((c) => c.id)])];
    const local = (await db.records.bulkGet(ids)).filter((row) => row !== undefined);
    const result = applySyncResponse(
      {
        cursor: current.cursor,
        epoch: current.epoch,
        records: local.map((row) => ({ dirty: row.dirty === 1, record: { id: row.id, updatedAt: row.updatedAt } })),
      },
      sent,
      response,
    );

    if (result.restart) {
      await markAllDirty(db);
      await writeMeta(db, { cursor: 0, epoch: result.epoch });
      return { kind: 'applied', changedIds: [], again: true };
    }

    const replaced: RecordRow[] = [];
    for (const change of result.changes) {
      if (change.replacement) {
        replaced.push({ ...rowFromServer(change.replacement), dirty: change.dirty ? 1 : 0 });
      } else {
        await db.records.update(change.id, { dirty: change.dirty ? 1 : 0 });
      }
    }
    await db.records.bulkPut(replaced);
    await writeMeta(db, {
      cursor: result.cursor,
      epoch: result.epoch,
      lastSyncAt: toInstant(deps.now()),
      lastError: null,
    });

    // Schritt 7.
    const pending = await countDirty(db);
    return { kind: 'applied', changedIds: replaced.map((row) => row.id), again: response.more || pending > 0 };
  });
}

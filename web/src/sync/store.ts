/**
 * Einstieg für die Oberfläche: `createSyncedStore()` liefert `Repository` und `SyncControl`
 * (web/src/core/repository.ts) über der lokalen Datenbank samt Abgleich nach docs/SYNC.md.
 *
 * Aufbau:
 * - Alle Schreibvorgänge laufen in Dexie-Transaktionen. Der Bestand im Arbeitsspeicher wird danach
 *   in einer Warteschlange aus der Datenbank nachgelesen (`reload`), für eigene Änderungen genauso
 *   wie für Änderungen anderer Tabs (Hinweis per `BroadcastChannel`, nur ids, nie Inhalte).
 * - Ein Zeitgeber für den nächsten Abgleich; Auslöser stellen ihn nur vor, nie zurück.
 * - Der Schlüssel wird nirgends protokolliert und steht in keiner Fehlermeldung.
 */
import {
  mergeRecord,
  parseRecord,
  tombstoneOf,
  type AppRecord,
  type PairResult,
  type RecordRef,
  type Repository,
  type SyncControl,
  type SyncErrorCode,
  type SyncStatus,
} from '../core';
import { RecordCache } from './cache';
import {
  DEFAULT_DATABASE_NAME,
  SyncDatabase,
  countDirty,
  markAllDirty,
  readMeta,
  writeMeta,
  type RecordRow,
  type SyncMeta,
} from './db';
import { runSyncRound, toInstant } from './engine';
import { createExclusiveRunner, defaultLockManager, type LockManagerLike } from './locks';
import {
  MAX_BODY_BYTES,
  MAX_ID_LENGTH,
  MAX_KEY_LENGTH,
  MAX_RECORD_BYTES,
  MAX_UPLOAD_RECORDS,
  RETRY_DELAYS_MS,
  callServer,
  normalizeServerUrl,
  parsePingResponse,
  pingBody,
  utf8Length,
  type FetchLike,
  type TimerApi,
} from './protocol';

/** Abgleich so lange nach einer lokalen Änderung (weitere Änderungen in dieser Zeit fahren mit). */
export const CHANGE_DELAY_MS = 2_000;
/** Abstand der regelmäßigen Abgleiche, solange der Tab sichtbar ist. */
export const PERIODIC_MS = 30_000;
/** Zeitlimit je Aufruf. Großzügig, weil Apps Script nach einer Pause mehrere Sekunden braucht. */
export const REQUEST_TIMEOUT_MS = 60_000;
/** Obergrenze für direkt aufeinanderfolgende Abgleiche; danach geht es mit dem nächsten Auslöser weiter. */
const MAX_ROUNDS_PER_RUN = 500;

/** Sichtbarkeit und Netz; in Tests ersetzbar. */
export interface SyncEnvironment {
  isVisible(): boolean;
  /** Ruft `listener`, sobald der Tab sichtbar wird. Rückgabe: abmelden. */
  onVisible(listener: () => void): () => void;
  /** Ruft `listener`, sobald das Netz wieder da ist. Rückgabe: abmelden. */
  onOnline(listener: () => void): () => void;
}

export interface SyncedStoreOptions {
  /** Name der IndexedDB-Datenbank; Vorgabe `todo-planer`. */
  databaseName?: string;
  fetch?: FetchLike;
  /** Uhr in Millisekunden seit 1970; Vorgabe `Date.now`. */
  now?: () => number;
  timers?: TimerApi;
  environment?: SyncEnvironment;
  /** IndexedDB-Umsetzung (Tests: `fake-indexeddb`); Vorgabe: die des Browsers. */
  indexedDB?: IDBFactory;
  IDBKeyRange?: typeof IDBKeyRange;
  /** Web Locks; `null` erzwingt den Rückfall ohne tabübergreifende Sperre. Vorgabe `navigator.locks`. */
  locks?: LockManagerLike | null;
  requestTimeoutMs?: number;
  /** Höchstzahl Datensätze je Upload (höchstens 200). */
  maxBatchRecords?: number;
  /** Obergrenze für den Rumpf einer Anfrage in Bytes (höchstens 8 MiB). */
  maxBodyBytes?: number;
}

export interface SyncedStore {
  repository: Repository;
  sync: SyncControl;
  /** Erfüllt, sobald der Bestand aus der Datenbank geladen ist; bis dahin ist der Schnappschuss leer. */
  ready: Promise<void>;
  /** Wie `sync.requestSync()`, aber erfüllt erst, wenn der angestoßene Abgleich beendet ist. */
  syncNow(): Promise<void>;
  /** Hält Zeitgeber und Aufrufe an und schließt die Datenbank. */
  close(): Promise<void>;
}

/** `write` wurde mit einem Datensatz aufgerufen, der nicht gespeichert werden kann. */
export class InvalidRecordError extends Error {
  override readonly name = 'InvalidRecordError';
}

function browserEnvironment(): SyncEnvironment {
  const doc = typeof document === 'undefined' ? null : document;
  const win = typeof window === 'undefined' ? null : window;
  return {
    isVisible: () => doc === null || doc.visibilityState === 'visible',
    onVisible(listener) {
      if (!doc) return () => undefined;
      const handler = () => {
        if (doc.visibilityState === 'visible') listener();
      };
      doc.addEventListener('visibilitychange', handler);
      return () => doc.removeEventListener('visibilitychange', handler);
    },
    onOnline(listener) {
      if (!win) return () => undefined;
      win.addEventListener('online', listener);
      return () => win.removeEventListener('online', listener);
    },
  };
}

const defaultTimers: TimerApi = {
  setTimeout: (handler, ms) => globalThis.setTimeout(handler, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof globalThis.setTimeout>),
};

function randomUuid(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  // Ohne sicheren Kontext fehlt `randomUUID`; `getRandomValues` gibt es immer.
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const hex = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function parseStored(json: string): unknown {
  try {
    return JSON.parse(json) as unknown;
  } catch {
    return null;
  }
}

function emit(listeners: ReadonlySet<() => void>): void {
  for (const listener of [...listeners]) {
    try {
      listener();
    } catch {
      // Ein fehlerhafter Beobachter darf die anderen und den Abgleich nicht stören.
    }
  }
}

function subscribeTo(listeners: Set<() => void>, listener: () => void): () => void {
  // Eigene Hülle, damit dieselbe Funktion mehrfach angemeldet werden kann.
  const entry = () => listener();
  listeners.add(entry);
  return () => {
    listeners.delete(entry);
  };
}

const EMPTY_META: SyncMeta = {
  cursor: 0,
  epoch: null,
  deviceId: null,
  url: null,
  key: null,
  lastSyncAt: null,
  lastError: null,
  purgedBefore: null,
};

export function createSyncedStore(options: SyncedStoreOptions = {}): SyncedStore {
  const databaseName = options.databaseName ?? DEFAULT_DATABASE_NAME;
  const now = options.now ?? Date.now;
  const timers = options.timers ?? defaultTimers;
  const environment = options.environment ?? browserEnvironment();
  const fetchFn: FetchLike = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
  const timeoutMs = options.requestTimeoutMs ?? REQUEST_TIMEOUT_MS;
  const maxBatchRecords = Math.max(1, Math.min(options.maxBatchRecords ?? MAX_UPLOAD_RECORDS, MAX_UPLOAD_RECORDS));
  const maxBodyBytes = Math.min(options.maxBodyBytes ?? MAX_BODY_BYTES, MAX_BODY_BYTES);

  const db = new SyncDatabase(databaseName, {
    ...(options.indexedDB ? { indexedDB: options.indexedDB } : {}),
    ...(options.IDBKeyRange ? { IDBKeyRange: options.IDBKeyRange } : {}),
  });
  const runExclusive = createExclusiveRunner(
    `todo-planer-sync:${databaseName}`,
    options.locks === undefined ? defaultLockManager() : options.locks,
  );

  const cache = new RecordCache();
  const dataListeners = new Set<() => void>();
  const statusListeners = new Set<() => void>();

  let meta: SyncMeta = EMPTY_META;
  let pendingCount = 0;
  let syncing = false;
  let closed = false;
  let status: SyncStatus = { state: 'unpaired', lastSyncAt: null, pendingCount: 0, lastError: null, purgedBefore: null };

  /** `version`/`bad_request`: bis zu einem ausdrücklichen Anstoß, einer neuen lokalen Änderung oder Neustart nicht wiederholen. */
  let sessionHalt = false;
  let failures = 0;
  let notBefore = 0;
  let timer: { handle: unknown; at: number; periodic: boolean } | null = null;
  let running: Promise<void> | null = null;
  let rerun = false;
  let inflight: AbortController | null = null;

  // ----- Status -----

  function isPaired(): boolean {
    return meta.url !== null && meta.key !== null;
  }

  /** Bei `auth` bleibt der Abgleich stehen, bis neu gekoppelt wird (auch über einen Neustart hinweg). */
  function canSync(): boolean {
    return !closed && isPaired() && meta.lastError !== 'auth' && !sessionHalt;
  }

  function refreshStatus(): void {
    const state = !isPaired() ? 'unpaired' : syncing ? 'syncing' : meta.lastError !== null ? 'error' : 'idle';
    if (
      status.state === state &&
      status.lastSyncAt === meta.lastSyncAt &&
      status.pendingCount === pendingCount &&
      status.lastError === meta.lastError &&
      status.purgedBefore === meta.purgedBefore
    ) {
      return;
    }
    status = { state, lastSyncAt: meta.lastSyncAt, pendingCount, lastError: meta.lastError, purgedBefore: meta.purgedBefore };
    emit(statusListeners);
  }

  function setSyncing(value: boolean): void {
    syncing = value;
    refreshStatus();
  }

  // ----- Nachlesen aus der Datenbank -----

  let queue: Promise<void> = Promise.resolve();

  /**
   * Liest die genannten Datensätze, Meta-Werte und die Zahl offener Uploads neu. Läuft streng
   * nacheinander, damit immer der jüngste Stand der Datenbank im Arbeitsspeicher landet.
   */
  function reload(ids: readonly string[] | 'all'): Promise<void> {
    const task = queue.then(async () => {
      if (closed) return;
      const read = await db.transaction('r', db.records, db.meta, async () => ({
        rows: ids === 'all' ? await db.records.toArray() : await db.records.bulkGet([...ids]),
        meta: await readMeta(db),
        pending: await countDirty(db),
      }));
      const updates =
        ids === 'all'
          ? read.rows.map((row) => [row!.id, row!.json] as const)
          : ids.map((id, i) => [id, read.rows[i]?.json] as const);
      const couldSync = canSync();
      meta = read.meta;
      pendingCount = read.pending;
      if (cache.apply(updates)) emit(dataListeners);
      refreshStatus();
      if (!canSync()) cancelTimer();
      else if (!couldSync) schedule(0, true);
    });
    queue = task.catch(() => undefined);
    return task;
  }

  // ----- Hinweise an andere Tabs -----

  const channel =
    typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(`todo-planer-sync:${databaseName}`);
  if (channel) {
    // Node (Tests): der Kanal soll den Prozess nicht am Leben halten.
    (channel as { unref?: () => void }).unref?.();
    channel.onmessage = (event: MessageEvent) => {
      const data: unknown = event.data;
      const ids = typeof data === 'object' && data !== null ? (data as { ids?: unknown }).ids : null;
      if (!Array.isArray(ids) || !ids.every((id) => typeof id === 'string')) return;
      void reload(ids as string[]).catch(() => undefined);
    };
  }

  function announce(ids: readonly string[]): void {
    try {
      channel?.postMessage({ ids });
    } catch {
      // Kanal schon geschlossen.
    }
  }

  // ----- Zeitplanung -----

  function cancelTimer(): void {
    if (timer) timers.clearTimeout(timer.handle);
    timer = null;
  }

  /**
   * Nächsten Abgleich in `delayMs` vormerken; ohne `force` nicht vor Ablauf der Wartezeit nach
   * Fehlern. `periodic`: der regelmäßige Takt – er entfällt, wenn der Tab dann nicht sichtbar ist.
   */
  function schedule(delayMs: number, force = false, periodic = false): void {
    if (!canSync()) return;
    const current = now();
    let at = current + Math.max(0, delayMs);
    if (!force) at = Math.max(at, notBefore);
    if (timer && timer.at <= at) {
      // Ein früherer Zeitgeber deckt diesen Auslöser mit ab.
      timer.periodic &&= periodic;
      return;
    }
    cancelTimer();
    const entry = { handle: null as unknown, at, periodic };
    entry.handle = timers.setTimeout(() => {
      timer = null;
      if (entry.periodic && !environment.isVisible()) return;
      void run();
    }, at - current);
    timer = entry;
  }

  function noteFailure(error: SyncErrorCode | null): void {
    if (error === 'auth') return;
    if (error === 'version' || error === 'bad_request') {
      sessionHalt = true;
      return;
    }
    failures += 1;
    const delay = RETRY_DELAYS_MS[Math.min(failures, RETRY_DELAYS_MS.length) - 1]!;
    notBefore = now() + delay;
  }

  // ----- Abgleich -----

  async function runLocked(): Promise<void> {
    await ready;
    if (!canSync()) return;
    cancelTimer();
    const controller = new AbortController();
    inflight = controller;
    setSyncing(true);
    try {
      for (let round = 0; round < MAX_ROUNDS_PER_RUN; round++) {
        const outcome = await runSyncRound(db, {
          fetch: fetchFn,
          timers,
          now,
          timeoutMs,
          maxBatchRecords,
          maxBodyBytes,
          signal: controller.signal,
        });
        if (closed || outcome.kind === 'unpaired') return;
        if (outcome.kind === 'stale') {
          await reload([]);
          if (!canSync() || controller.signal.aborted) return;
          continue;
        }
        if (outcome.kind === 'error') {
          noteFailure(outcome.error);
          await reload([]);
          announce([]);
          return;
        }
        failures = 0;
        notBefore = 0;
        await reload(outcome.changedIds);
        announce(outcome.changedIds);
        if (!outcome.again) return;
      }
    } finally {
      inflight = null;
      setSyncing(false);
    }
  }

  /** Startet einen Abgleich; läuft schon einer, wird danach genau einer nachgeholt. */
  function run(): Promise<void> {
    if (running) {
      rerun = true;
      return running;
    }
    const current = (async () => {
      try {
        do {
          rerun = false;
          await runExclusive(runLocked);
        } while (rerun && canSync() && failures === 0);
      } catch {
        // Unerwarteter Fehler der lokalen Datenbank: wie ein vorübergehender Fehler behandeln.
        if (!closed) noteFailure(null);
      } finally {
        running = null;
        rerun = false;
        if (!canSync()) cancelTimer();
        else if (failures > 0) schedule(notBefore - now(), true);
        else if (environment.isVisible()) schedule(PERIODIC_MS, false, true);
      }
    })();
    running = current;
    return current;
  }

  async function syncNow(): Promise<void> {
    sessionHalt = false;
    notBefore = 0;
    try {
      await ready;
    } catch {
      return;
    }
    if (canSync()) await run();
  }

  // ----- Start -----

  const ready = (async () => {
    await db.transaction('rw', db.meta, async () => {
      if ((await readMeta(db)).deviceId === null) await writeMeta(db, { deviceId: randomUuid() });
    });
    // Ist das Gerät gekoppelt, merkt `reload` den ersten Abgleich vor.
    await reload('all');
  })();
  ready.catch(() => undefined);

  const stopVisible = environment.onVisible(() => schedule(0));
  const stopOnline = environment.onOnline(() => {
    failures = 0;
    notBefore = 0;
    schedule(0, true);
  });

  // ----- Repository -----

  const repository: Repository = {
    getSnapshot: () => cache.getSnapshot(),
    subscribe: (listener) => subscribeTo(dataListeners, listener),

    async write(records: AppRecord[]): Promise<void> {
      if (records.length === 0) return;
      await ready;
      const ids = [...new Set(records.map((r) => r.id))];
      await db.transaction('rw', db.records, async () => {
        const nowMs = now();
        const rows = new Map<string, RecordRow>();
        (await db.records.bulkGet(ids)).forEach((row) => {
          if (row) rows.set(row.id, row);
        });
        for (const record of records) {
          if (typeof record.id !== 'string' || record.id.length < 1 || record.id.length > MAX_ID_LENGTH) {
            throw new InvalidRecordError('Datensatz ohne gültige id');
          }
          const previous = rows.get(record.id);
          const previousMs = previous ? Date.parse(previous.updatedAt) : Number.NaN;
          const updatedAt = toInstant(Number.isNaN(previousMs) ? nowMs : Math.max(nowMs, previousMs + 1));
          const merged = mergeRecord(previous ? parseStored(previous.json) : null, { ...record, updatedAt });
          const parsed = parseRecord(merged);
          if (parsed.status !== 'valid') {
            const reason = parsed.status === 'invalid' ? parsed.reason : `unbekannte Art ${parsed.type}`;
            throw new InvalidRecordError(`Datensatz ungültig (${reason})`);
          }
          const json = JSON.stringify(merged);
          if (utf8Length(json) > MAX_RECORD_BYTES) {
            throw new InvalidRecordError('Datensatz ist größer als 32 KiB und ließe sich nie hochladen');
          }
          rows.set(record.id, {
            id: record.id,
            type: record.type,
            updatedAt,
            deleted: record.deleted,
            dirty: 1,
            json,
          });
        }
        await db.records.bulkPut(ids.map((id) => rows.get(id)!));
      });
      await reload(ids);
      announce(ids);
      // Nach `version`/`bad_request` ist eine neue lokale Änderung Anlass für genau einen neuen Versuch.
      sessionHalt = false;
      schedule(CHANGE_DELAY_MS);
    },

    async writeTombstones(refs: readonly RecordRef[]): Promise<void> {
      if (refs.length === 0) return;
      await ready;
      // Schlüssel ist allein die id (SYNC.md); doppelte Angaben zählen einmal.
      const unique = [...new Map(refs.map((r) => [r.id, r] as const)).values()];
      const ids = unique.map((r) => r.id);
      const written: string[] = [];
      await db.transaction('rw', db.records, async () => {
        const nowMs = now();
        const rows = new Map<string, RecordRow>();
        (await db.records.bulkGet(ids)).forEach((row) => {
          if (row) rows.set(row.id, row);
        });
        const next: RecordRow[] = [];
        for (const ref of unique) {
          const previous = rows.get(ref.id);
          if (!previous) continue; // unbekannt: nichts zu tun
          const previousMs = Date.parse(previous.updatedAt);
          const updatedAt = toInstant(Number.isNaN(previousMs) ? nowMs : Math.max(nowMs, previousMs + 1));
          // Ersetzen, nicht zusammenführen: ohne Inhalt und ohne unbekannte Felder.
          const tombstone = tombstoneOf(parseStored(previous.json), ref.type, ref.id, updatedAt);
          if (tombstone === null) throw new InvalidRecordError('Nur gelöschte Datensätze können endgültig gelöscht werden');
          const row: RecordRow = { id: ref.id, type: ref.type, updatedAt, deleted: true, dirty: 1, json: JSON.stringify(tombstone) };
          rows.set(ref.id, row);
          next.push(row);
        }
        if (next.length > 0) await db.records.bulkPut(next);
        written.push(...next.map((r) => r.id));
      });
      if (written.length === 0) return;
      await reload(written);
      announce(written);
      sessionHalt = false;
      schedule(CHANGE_DELAY_MS);
    },
  };

  // ----- SyncControl -----

  const sync: SyncControl = {
    getStatus: () => status,
    subscribe: (listener) => subscribeTo(statusListeners, listener),

    async pair(urlInput: string, keyInput: string): Promise<PairResult> {
      await ready;
      const key = keyInput.trim();
      if (key.length === 0 || key.length > MAX_KEY_LENGTH) return { ok: false, error: 'auth' };
      const url = normalizeServerUrl(urlInput);
      // Unbrauchbare Adresse – oder eine, in die der Schlüssel geraten ist: gar nicht erst senden.
      if (url === null || url.includes(key) || url.includes(encodeURIComponent(key))) {
        return { ok: false, error: 'network' };
      }
      const call = await callServer(fetchFn, url, pingBody(key, meta.deviceId ?? 'unknown'), timeoutMs, timers);
      const ping = call.ok ? parsePingResponse(call.json) : call;
      if (!ping.ok) return { ok: false, error: ping.error };
      if (closed) return { ok: false, error: 'network' };

      await db.transaction('rw', db.records, db.meta, async () => {
        const current = await readMeta(db);
        if (current.epoch !== null && current.epoch !== ping.epoch) {
          // Anderer Datenbestand als bisher: von vorn, alles erneut hochladen, Aufräumstand vergessen.
          await markAllDirty(db);
          await writeMeta(db, { cursor: 0, purgedBefore: null });
        }
        await writeMeta(db, { url, key, epoch: ping.epoch, lastError: null });
      });
      inflight?.abort();
      sessionHalt = false;
      failures = 0;
      notBefore = 0;
      await reload([]);
      announce([]);
      void run();
      return { ok: true };
    },

    async unpair(): Promise<void> {
      await ready;
      await db.transaction('rw', db.meta, () => writeMeta(db, { url: null, key: null, lastError: null }));
      inflight?.abort();
      sessionHalt = false;
      failures = 0;
      notBefore = 0;
      await reload([]);
      announce([]);
    },

    async getPairing(): Promise<{ url: string; key: string } | null> {
      await ready;
      const current = await readMeta(db);
      return current.url !== null && current.key !== null ? { url: current.url, key: current.key } : null;
    },

    requestSync(): void {
      void syncNow();
    },
  };

  async function close(): Promise<void> {
    if (closed) return;
    closed = true;
    cancelTimer();
    stopVisible();
    stopOnline();
    inflight?.abort();
    if (channel) {
      channel.onmessage = null;
      channel.close();
    }
    await running?.catch(() => undefined);
    await queue;
    await ready.catch(() => undefined);
    db.close();
  }

  return { repository, sync, ready, syncNow, close };
}

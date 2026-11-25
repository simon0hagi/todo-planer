/**
 * Testhilfen für den Abgleich: Uhr und Zeitgeber von Hand, simulierte Geräte mit eigener
 * Datenbank, der Testserver aus `server/dev/` als Kindprozess.
 */
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import type { Task } from '../../core';
import type { FetchLike, TimerApi } from '../protocol';
import { createSyncedStore, type SyncedStore, type SyncedStoreOptions } from '../store';

/** Nur ein Testwert – kein echter Schlüssel. */
export const TEST_KEY = 'test-key-for-vitest-only';
export const OTHER_TEST_KEY = 'another-test-key-for-vitest-only';

const SERVER_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'server', 'dev');
const SERVER_SCRIPT = join(SERVER_DIR, 'server.js');
const PURGE_SCRIPT = join(SERVER_DIR, 'purge.js');

export interface ManualClock {
  now: () => number;
  timers: TimerApi;
  /** Stellt die Uhr vor, ohne Zeitgeber auszulösen. */
  tick(ms: number): void;
  /** Stellt die Uhr vor und löst fällige Zeitgeber aus. */
  advance(ms: number): void;
  /** Restzeiten der wartenden Zeitgeber, aufsteigend. */
  pending(): number[];
}

export function createManualClock(start: number = Date.now()): ManualClock {
  let time = start;
  let seq = 0;
  const tasks = new Map<number, { at: number; handler: () => void }>();
  return {
    now: () => time,
    timers: {
      setTimeout(handler, ms) {
        seq += 1;
        tasks.set(seq, { at: time + ms, handler });
        return seq;
      },
      clearTimeout(handle) {
        tasks.delete(handle as number);
      },
    },
    tick(ms) {
      time += ms;
    },
    advance(ms) {
      time += ms;
      const due = [...tasks].filter(([, t]) => t.at <= time).sort((a, b) => a[1].at - b[1].at);
      for (const [id, t] of due) {
        if (tasks.delete(id)) t.handler();
      }
    },
    pending: () => [...tasks.values()].map((t) => t.at - time).sort((a, b) => a - b),
  };
}

export interface RequestLog {
  action: string;
  cursor: number | undefined;
  changes: number;
  bytes: number;
}

export interface Device {
  store: SyncedStore;
  clock: ManualClock;
  /** Alle abgeschickten Anfragen (ohne Schlüssel). */
  requests: RequestLog[];
  /** Die dabei benutzten Adressen. */
  urls: string[];
  /** Beginn und Ende jeder Anfrage (`performance.now()`), um Überschneidungen zwischen Tabs zu erkennen. */
  spans: { start: number; end: number }[];
  /** Höchste Zahl gleichzeitig laufender Anfragen. */
  maxConcurrent(): number;
  /** Öffnet ein zweites „Tab“ auf derselben Datenbank. */
  openTab(overrides?: Partial<SyncedStoreOptions>): Device;
  tasks(): Task[];
  task(id: string): Task | undefined;
}

let deviceSeq = 0;

export interface DeviceOptions extends Partial<SyncedStoreOptions> {
  /** Wird vor jedem echten Aufruf gefragt; liefert eine Antwort statt des Netzes oder `undefined`. */
  intercept?: (
    body: Record<string, unknown>,
    init: RequestInit,
  ) => Promise<Response | undefined> | Response | undefined;
}

/** Ein simuliertes Gerät: eigene IndexedDB, Uhr und Zeitgeber von Hand, echtes `fetch`. */
export function createDevice(options: DeviceOptions = {}, shared?: { idb: IDBFactory; name: string }): Device {
  const { intercept, ...storeOptions } = options;
  const idb = shared?.idb ?? new IDBFactory();
  const name = shared?.name ?? `device-${++deviceSeq}`;
  const clock = createManualClock();
  const requests: RequestLog[] = [];
  const urls: string[] = [];
  const spans: { start: number; end: number }[] = [];
  let active = 0;
  let peak = 0;
  const loggingFetch: FetchLike = async (input, init) => {
    const text = String(init.body);
    urls.push(input);
    const body = JSON.parse(text) as Record<string, unknown>;
    requests.push({
      action: String(body.action),
      cursor: body.cursor as number | undefined,
      changes: Array.isArray(body.changes) ? body.changes.length : 0,
      bytes: Buffer.byteLength(text, 'utf8'),
    });
    active += 1;
    peak = Math.max(peak, active);
    const span = { start: performance.now(), end: Number.POSITIVE_INFINITY };
    spans.push(span);
    try {
      const replaced = await intercept?.(body, init);
      return replaced ?? (await fetch(input, init));
    } finally {
      active -= 1;
      span.end = performance.now();
    }
  };
  const store = createSyncedStore({
    databaseName: name,
    indexedDB: idb,
    IDBKeyRange,
    now: clock.now,
    timers: clock.timers,
    fetch: loggingFetch,
    environment: { isVisible: () => true, onVisible: () => () => undefined, onOnline: () => () => undefined },
    ...storeOptions,
  });
  const tasks = () => store.repository.getSnapshot().tasks;
  return {
    store,
    clock,
    requests,
    urls,
    spans,
    maxConcurrent: () => peak,
    openTab: (overrides = {}) => createDevice({ ...options, ...overrides }, { idb, name }),
    tasks,
    task: (id) => tasks().find((t) => t.id === id),
  };
}

export function jsonResponse(value: unknown): Response {
  return new Response(JSON.stringify(value), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

export function makeTask(id: string, patch: Partial<Task> = {}): Task {
  return {
    type: 'task',
    id,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    deleted: false,
    title: id,
    description: '',
    priority: 4,
    projectId: null,
    sectionId: null,
    parentId: null,
    labelIds: [],
    deadlineDate: null,
    deadlineTime: null,
    startDate: null,
    durationMin: null,
    recurrence: null,
    completedAt: null,
    sortOrder: 0,
    ...patch,
  };
}

export interface DevServer {
  url: string;
  port: number;
  stop(): Promise<void>;
}

export interface DevServerOptions {
  port?: number;
  key?: string;
  epoch?: string;
  /** Datendatei (`--data`); dann übersteht der Bestand einen Neustart und lässt sich aufräumen. */
  data?: string;
}

/** Startet `server/dev/server.js` als Kindprozess. Der Schlüssel geht nur über die Umgebung hinein. */
export async function startDevServer(options: DevServerOptions = {}): Promise<DevServer> {
  // Ein eben freigegebener fester Port ist unter Windows nicht immer sofort wieder nutzbar.
  for (let attempt = 0; ; attempt++) {
    try {
      return await spawnDevServer(options);
    } catch (error) {
      if (attempt >= 4) throw error;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
}

async function spawnDevServer(options: DevServerOptions): Promise<DevServer> {
  const args = [SERVER_SCRIPT, '--port', String(options.port ?? 0)];
  if (options.epoch) args.push('--epoch', options.epoch);
  if (options.data) args.push('--data', options.data);
  const child: ChildProcess = spawn(process.execPath, args, {
    env: { ...process.env, TODO_DEV_KEY: options.key ?? TEST_KEY },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()));
  const port = await new Promise<number>((resolve, reject) => {
    let output = '';
    child.stdout!.setEncoding('utf8');
    child.stdout!.on('data', (chunk: string) => {
      output += chunk;
      const match = /http:\/\/127\.0\.0\.1:(\d+)\//.exec(output);
      if (match) resolve(Number(match[1]));
    });
    child.once('error', reject);
    child.once('exit', (code) => reject(new Error(`Testserver beendet (Code ${String(code)})`)));
  });
  return {
    url: `http://127.0.0.1:${port}/`,
    port,
    async stop() {
      child.kill();
      await exited;
    },
  };
}

/**
 * Aufräumlauf auf der Datendatei eines **gestoppten** Testservers (`server/dev/purge.js`).
 * Rückgabe: die Ausgabe des Werkzeugs (nur Zahlen und Zeitpunkte).
 */
export function purgeDevData(data: string, before: string): string {
  return execFileSync(process.execPath, [PURGE_SCRIPT, '--data', data, '--before', before], { encoding: 'utf8' });
}

/**
 * Prüfabfragen geben einen Aufräumstand weit in der Zukunft an: Sie lesen nur und sollen nie die
 * Antwort `purge` bekommen.
 */
const PROBE_PURGED_BEFORE = '9999-12-31T23:59:59.999Z';

/** Direkter Aufruf des Servers, um seinen Bestand zu prüfen oder vorzubereiten. */
export async function rawSync(
  url: string,
  changes: unknown[] = [],
  cursor = 0,
  key: string = TEST_KEY,
): Promise<{ ok: boolean; cursor: number; more: boolean; changes: Record<string, unknown>[] }> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      v: 1,
      key,
      action: 'sync',
      deviceId: 'test-probe',
      cursor,
      changes,
      purgedBefore: PROBE_PURGED_BEFORE,
    }),
  });
  return (await response.json()) as { ok: boolean; cursor: number; more: boolean; changes: Record<string, unknown>[] };
}

/** Der gesamte Bestand des Servers, nach `id`. */
export async function serverRecords(url: string, key: string = TEST_KEY): Promise<Map<string, Record<string, unknown>>> {
  const all = new Map<string, Record<string, unknown>>();
  let cursor = 0;
  for (;;) {
    const page = await rawSync(url, [], cursor, key);
    for (const record of page.changes) all.set(String(record.id), record);
    cursor = page.cursor;
    if (!page.more) return all;
  }
}

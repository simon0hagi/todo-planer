import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  TEST_KEY,
  createDevice,
  jsonResponse,
  makeTask,
  purgeDevData,
  serverRecords,
  startDevServer,
  type Device,
  type DeviceOptions,
  type DevServer,
  type DevServerOptions,
} from './testing/helpers';

/**
 * Aufräumen (AP21, SYNC.md „Aufräumen“) mit dem echten Testserver und zwei Geräten. Ein Gerät
 * hat eine falsche, 200 Tage zurückgestellte Uhr: Was es schreibt, ist für den Server „alt“. Der
 * Aufräumlauf läuft mit `server/dev/purge.js` auf der Datendatei des gestoppten Servers, der
 * danach auf demselben Port mit derselben Datei neu startet.
 */
vi.setConfig({ testTimeout: 30_000 });

const DAY = 24 * 60 * 60 * 1000;
const servers: DevServer[] = [];
const devices: Device[] = [];
const dirs: string[] = [];

async function server(options: DevServerOptions = {}): Promise<DevServer> {
  const s = await startDevServer(options);
  servers.push(s);
  return s;
}

async function pairedDevice(s: { url: string }, options: DeviceOptions = {}): Promise<Device> {
  const d = createDevice(options);
  devices.push(d);
  expect(await d.store.sync.pair(s.url, TEST_KEY)).toEqual({ ok: true });
  // Das Koppeln stößt den ersten Abgleich selbst an.
  await vi.waitFor(() => {
    expect(d.store.sync.getStatus()).toMatchObject({ state: 'idle', lastError: null });
    expect(d.store.sync.getStatus().lastSyncAt).not.toBeNull();
  });
  return d;
}

function dataFile(): string {
  const dir = mkdtempSync(join(tmpdir(), 'todo-purge-web-'));
  dirs.push(dir);
  return join(dir, 'daten.json');
}

/** Server anhalten, aufräumen, mit derselben Datei auf demselben Port neu starten. */
async function purgeAndRestart(s: DevServer, data: string, before: string): Promise<{ server: DevServer; output: string }> {
  await s.stop();
  servers.splice(servers.indexOf(s), 1);
  const output = purgeDevData(data, before);
  return { server: await server({ port: s.port, data }), output };
}

function storedIds(data: string): string[] {
  const file = JSON.parse(readFileSync(data, 'utf8')) as { records: { id: string }[] };
  return file.records.map((r) => r.id).sort();
}

const syncCount = (d: Device) => d.requests.filter((r) => r.action === 'sync').length;
const iso = (ms: number) => new Date(ms).toISOString();

afterEach(async () => {
  await Promise.all(devices.splice(0).map((d) => d.store.close()));
  await Promise.all(servers.splice(0).map((s) => s.stop()));
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('Aufräumen mit dem Testserver', () => {
  it('Gerät auf Stand (cursor ≥ purgedCursor) räumt lokal dasselbe auf, sofort und ohne Fehler', async () => {
    const data = dataFile();
    const s = await server({ data });
    const a = await pairedDevice(s);
    a.clock.tick(-200 * DAY); // falsche Uhr
    await a.store.repository.write([
      makeTask('done', { completedAt: iso(a.clock.now()) }),
      makeTask('del', { deleted: true }),
      makeTask('open'),
    ]);
    await a.store.syncNow();
    const b = await pairedDevice(s);
    expect(b.tasks().map((t) => t.id)).toEqual(['del', 'done', 'open']);

    const before = iso(b.clock.now() - 100 * DAY);
    const { server: s2, output } = await purgeAndRestart(s, data, before);
    expect(output).toMatch(/Zeilen vorher: 3, nachher: 1, entfernt: 2/);
    expect(output).toMatch(new RegExp(`purgedBefore: ${before.replace(/\./g, '\\.')}, purgedCursor: 2`));

    // B: purge → lokal aufräumen → sofort erneut abgleichen, alles in einem Anstoß.
    const sent = syncCount(b);
    await b.store.syncNow();
    expect(syncCount(b) - sent).toBe(2);
    expect(b.tasks().map((t) => t.id)).toEqual(['open']);
    expect(b.store.sync.getStatus()).toMatchObject({ state: 'idle', lastError: null, pendingCount: 0, purgedBefore: before });
    // Keine Wartezeit nach Fehlern, nur der regelmäßige Takt.
    expect(b.clock.pending()).toEqual([30_000]);

    await a.store.syncNow();
    expect(a.tasks().map((t) => t.id)).toEqual(['open']);
    expect([...(await serverRecords(s2.url)).keys()]).toEqual(['open']);
    expect(storedIds(data)).toEqual(['open']);
  });

  it('Gerät mit kleinerem cursor gleicht neu ab; seine neuere Änderung bleibt, Entferntes kommt nie zurück', async () => {
    const data = dataFile();
    const s = await server({ data });
    let offline = false;
    const a = await pairedDevice(s);
    const b = await pairedDevice(s, {
      intercept: () => {
        if (offline) throw new TypeError('fetch failed');
        return undefined;
      },
    });
    a.clock.tick(-200 * DAY);
    await a.store.repository.write([makeTask('open'), makeTask('gone')]);
    await a.store.syncNow();
    await b.store.syncNow();
    expect(b.tasks().map((t) => t.id)).toEqual(['gone', 'open']);

    // B geht offline. A löscht „gone“ und erledigt eine neue Aufgabe – beides „alt“.
    offline = true;
    await a.store.repository.write([{ ...a.task('gone')!, deleted: true }, makeTask('done', { completedAt: iso(a.clock.now()) })]);
    await a.store.syncNow();

    // B offline: löscht „gone“ mit falscher (alter) Uhr, ändert „open“ mit richtiger Uhr.
    b.clock.tick(-200 * DAY);
    await b.store.repository.write([{ ...b.task('gone')!, deleted: true }]);
    b.clock.tick(200 * DAY);
    await b.store.repository.write([{ ...b.task('open')!, title: 'offline geändert' }]);

    const before = iso(b.clock.now() - 100 * DAY);
    const { server: s2, output } = await purgeAndRestart(s, data, before);
    expect(output).toMatch(/Zeilen vorher: 3, nachher: 1, entfernt: 2/);
    expect(storedIds(data)).toEqual(['open']);

    // B wieder online: cursor 2 < purgedCursor 4 → Neuabgleich.
    offline = false;
    await b.store.syncNow();
    expect(b.requests.filter((r) => r.action === 'sync' && r.cursor === 0).length).toBeGreaterThan(0);
    expect(b.tasks().map((t) => [t.id, t.title])).toEqual([['open', 'offline geändert']]);
    expect(b.store.sync.getStatus()).toMatchObject({ state: 'idle', lastError: null, pendingCount: 0, purgedBefore: before });

    const onServer = await serverRecords(s2.url);
    expect([...onServer.keys()]).toEqual(['open']);
    expect(onServer.get('open')).toMatchObject({ title: 'offline geändert' });
    // Die alte Löschung von B ging nur in der einen Anfrage mit, die der Server mit `purge`
    // abgewiesen hat, ohne etwas zu speichern; danach nie wieder.
    expect(b.requests.filter((r) => r.action === 'sync' && r.changes === 2)).toHaveLength(1);
    expect(storedIds(data)).toEqual(['open']);

    // A (cursor 4 = purgedCursor) räumt lokal auf und bekommt die neue Fassung.
    await a.store.syncNow();
    expect(a.tasks().map((t) => [t.id, t.title])).toEqual([['open', 'offline geändert']]);
    expect(a.store.sync.getStatus().purgedBefore).toBe(before);
  });
});

describe('Aufräumstand im Protokoll (Server nachgestellt)', () => {
  const P = '2026-05-28T00:00:00.000Z';

  /** Gerät gegen einen nachgestellten Server; `responses` kann der Test später ergänzen. */
  async function scriptedDevice(responses: unknown[]) {
    const bodies: Record<string, unknown>[] = [];
    const d = await pairedDevice(
      { url: 'http://127.0.0.1:9/' },
      {
        intercept: (body) => {
          bodies.push(body);
          if (body.action === 'ping') return jsonResponse({ ok: true, epoch: 'e1', cursor: 0 });
          const next = responses.shift();
          if (next === undefined) throw new Error('keine Antwort vorbereitet');
          return jsonResponse(next);
        },
      },
    );
    return { d, syncs: () => bodies.filter((b) => b.action === 'sync') };
  }

  it('sendet den gemerkten Aufräumstand mit; eine neue epoch setzt ihn zurück', async () => {
    const responses: unknown[] = [
      { ok: false, error: 'purge', epoch: 'e1', purgedBefore: P, purgedCursor: 0 },
      { ok: true, epoch: 'e1', cursor: 0, more: false, changes: [] },
    ];
    const { d, syncs } = await scriptedDevice(responses);
    expect(syncs().map((b) => b.purgedBefore)).toEqual([null, P]);
    expect(d.store.sync.getStatus().purgedBefore).toBe(P);

    responses.push(
      { ok: true, epoch: 'e2', cursor: 0, more: false, changes: [] },
      { ok: true, epoch: 'e2', cursor: 0, more: false, changes: [] },
    );
    await d.store.syncNow();
    expect(syncs().map((b) => b.purgedBefore)).toEqual([null, P, P, null]);
    expect(d.store.sync.getStatus()).toMatchObject({ purgedBefore: null, lastError: null });
  });

  it('purge mit anderer epoch: wie neue epoch, alles dirty, Aufräumstand vergessen', async () => {
    const responses: unknown[] = [
      { ok: true, epoch: 'e1', cursor: 1, more: false, changes: [makeTask('k', { deleted: true, updatedAt: '2026-01-01T00:00:00.000Z' })] },
    ];
    const { d, syncs } = await scriptedDevice(responses);
    expect(d.task('k')).toBeDefined();
    expect(d.store.sync.getStatus().pendingCount).toBe(0);

    responses.push(
      { ok: false, error: 'purge', epoch: 'e2', purgedBefore: P, purgedCursor: 3 },
      { ok: true, epoch: 'e2', cursor: 1, more: false, changes: [] },
    );
    await d.store.syncNow();
    const last = syncs().slice(-2);
    // Erst mit dem alten Stand, dann von vorn: cursor 0, alles wird hochgeladen, kein Aufräumen.
    expect(last.map((b) => [b.cursor, (b.changes as unknown[]).length, b.purgedBefore])).toEqual([
      [1, 0, null],
      [0, 1, null],
    ]);
    expect(d.task('k')).toBeDefined();
    expect(d.store.sync.getStatus()).toMatchObject({ purgedBefore: null, lastError: null, pendingCount: 0 });
  });

  it('unbrauchbare purge-Antwort zählt als Serverfehler und ändert nichts', async () => {
    const responses: unknown[] = [{ ok: true, epoch: 'e1', cursor: 0, more: false, changes: [] }];
    const { d } = await scriptedDevice(responses);
    await d.store.repository.write([makeTask('a', { deleted: true, updatedAt: '2026-01-01T00:00:00.000Z' })]);
    responses.push({ ok: false, error: 'purge', epoch: 'e1', purgedBefore: 'gestern', purgedCursor: 0 });
    await d.store.syncNow();
    expect(d.store.sync.getStatus()).toMatchObject({ state: 'error', lastError: 'server', pendingCount: 1, purgedBefore: null });
    expect(d.task('a')).toBeDefined();
  });
});

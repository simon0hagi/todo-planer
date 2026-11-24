import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { deleteCascade, deletionGroup, restoreCascade } from '../core';
import {
  OTHER_TEST_KEY,
  TEST_KEY,
  createDevice,
  jsonResponse,
  makeTask,
  rawSync,
  serverRecords,
  startDevServer,
  type Device,
  type DeviceOptions,
  type DevServer,
} from './testing/helpers';

/**
 * Abgleich gegen den echten Testserver (`server/dev/server.js` als Kindprozess, je Test ein
 * frischer). Geräte haben getrennte Datenbanken; Uhr und Zeitgeber werden von Hand gestellt,
 * damit Wartezeiten prüfbar sind. `syncNow()` entspricht dem Knopf „Jetzt abgleichen“.
 */
vi.setConfig({ testTimeout: 30_000 });

const servers: DevServer[] = [];
const devices: Device[] = [];
const httpServers: Server[] = [];

async function server(options: Parameters<typeof startDevServer>[0] = {}): Promise<DevServer> {
  const s = await startDevServer(options);
  servers.push(s);
  return s;
}

function device(options: DeviceOptions = {}): Device {
  const d = createDevice(options);
  devices.push(d);
  return d;
}

async function pairedDevice(s: DevServer, options: DeviceOptions = {}): Promise<Device> {
  const d = device(options);
  expect(await d.store.sync.pair(s.url, TEST_KEY)).toEqual({ ok: true });
  // Das Koppeln stößt den ersten Abgleich selbst an.
  await vi.waitFor(() => {
    expect(d.store.sync.getStatus().state).toBe('idle');
    expect(d.store.sync.getStatus().lastSyncAt).not.toBeNull();
  });
  return d;
}

const syncRequests = (d: Device) => d.requests.filter((r) => r.action === 'sync');
const status = (d: Device) => d.store.sync.getStatus();

afterEach(async () => {
  await Promise.all(devices.splice(0).map((d) => d.store.close()));
  await Promise.all(servers.splice(0).map((s) => s.stop()));
  await Promise.all(httpServers.splice(0).map((s) => new Promise((resolve) => s.close(resolve))));
});

describe('Kopplung', () => {
  it('prüft per ping, speichert Adresse und Schlüssel und gleicht ab', async () => {
    const s = await server();
    const d = device();
    expect(await d.store.sync.pair(`  ${s.url} `, ` ${TEST_KEY}\n`)).toEqual({ ok: true });
    await d.store.syncNow();

    expect(d.requests[0]).toMatchObject({ action: 'ping', changes: 0 });
    expect(await d.store.sync.getPairing()).toEqual({ url: s.url, key: TEST_KEY });
    expect(status(d)).toMatchObject({ state: 'idle', pendingCount: 0, lastError: null });
    expect(status(d).lastSyncAt).toBe(new Date(d.clock.now()).toISOString());
    // Der Schlüssel steht nie in einer Adresse.
    expect(d.urls.every((url) => url === s.url)).toBe(true);
  });

  it('lehnt falschen Schlüssel und unbrauchbare Adressen ab, ohne etwas zu speichern', async () => {
    const s = await server();
    const d = device();
    expect(await d.store.sync.pair(s.url, 'wrong-test-key')).toEqual({ ok: false, error: 'auth' });
    expect(d.requests).toHaveLength(1);

    // Diese Fälle werden gar nicht erst gesendet.
    expect(await d.store.sync.pair(s.url, '   ')).toEqual({ ok: false, error: 'auth' });
    expect(await d.store.sync.pair(s.url, 'k'.repeat(513))).toEqual({ ok: false, error: 'auth' });
    expect(await d.store.sync.pair('keine adresse', TEST_KEY)).toEqual({ ok: false, error: 'network' });
    expect(await d.store.sync.pair('http://example.com/exec', TEST_KEY)).toEqual({ ok: false, error: 'network' });
    expect(await d.store.sync.pair('https://user:pw@example.com/', TEST_KEY)).toEqual({ ok: false, error: 'network' });
    expect(await d.store.sync.pair(`${s.url}?key=${TEST_KEY}`, TEST_KEY)).toEqual({ ok: false, error: 'network' });
    expect(d.requests).toHaveLength(1);

    expect(status(d).state).toBe('unpaired');
    expect(await d.store.sync.getPairing()).toBeNull();
    expect(d.clock.pending()).toEqual([]);
  });

  it('sendet einen Schlüssel mit genau 512 Zeichen, einen längeren nicht', async () => {
    const s = await server();
    const d = device();
    expect(await d.store.sync.pair(s.url, 'k'.repeat(512))).toEqual({ ok: false, error: 'auth' });
    expect(d.requests).toHaveLength(1);
    expect(await d.store.sync.pair(s.url, 'k'.repeat(513))).toEqual({ ok: false, error: 'auth' });
    expect(d.requests).toHaveLength(1);
  });

  it('meldet einen nicht erreichbaren Server als network', async () => {
    const s = await server();
    await s.stop();
    const d = device();
    expect(await d.store.sync.pair(s.url, TEST_KEY)).toEqual({ ok: false, error: 'network' });
    expect(status(d).state).toBe('unpaired');
  });

  it('unpair behält die lokalen Daten und beendet den Abgleich', async () => {
    const s = await server();
    const d = await pairedDevice(s);
    await d.store.repository.write([makeTask('a')]);
    await d.store.sync.unpair();

    expect(status(d)).toMatchObject({ state: 'unpaired', pendingCount: 1, lastError: null });
    expect(await d.store.sync.getPairing()).toBeNull();
    expect(d.task('a')).toBeDefined();
    expect(d.clock.pending()).toEqual([]);
    const sent = d.requests.length;
    await d.store.syncNow();
    d.clock.advance(600_000);
    expect(d.requests).toHaveLength(sent);

    // Erneut koppeln lädt die offene Änderung hoch.
    expect(await d.store.sync.pair(s.url, TEST_KEY)).toEqual({ ok: true });
    await d.store.syncNow();
    expect(status(d).pendingCount).toBe(0);
    expect((await serverRecords(s.url)).has('a')).toBe(true);
  });
});

describe('Abgleich mit zwei Geräten', () => {
  it('lädt eine offline gemachte Änderung später hoch', async () => {
    const s = await server();
    let offline = false;
    const a = await pairedDevice(s, {
      intercept: () => {
        if (offline) throw new TypeError('fetch failed');
        return undefined;
      },
    });
    const b = await pairedDevice(s);

    offline = true;
    await a.store.repository.write([makeTask('a', { title: 'unterwegs' })]);
    // Auslöser: 2 s nach der Änderung (der 30-s-Takt ist später dran).
    expect(a.clock.pending()[0]).toBe(2_000);
    a.clock.advance(2_000);
    await vi.waitFor(() => expect(status(a)).toMatchObject({ state: 'error', lastError: 'network', pendingCount: 1 }));
    expect(a.task('a')?.title).toBe('unterwegs');
    await b.store.syncNow();
    expect(b.task('a')).toBeUndefined();

    offline = false;
    a.clock.advance(5_000);
    await vi.waitFor(() => expect(status(a)).toMatchObject({ state: 'idle', lastError: null, pendingCount: 0 }));
    await b.store.syncNow();
    expect(b.task('a')).toEqual(a.task('a'));
  });

  it.each([
    ['die ältere zuerst', ['a', 'b']],
    ['die jüngere zuerst', ['b', 'a']],
  ] as const)('gleichzeitige Änderung desselben Datensatzes: die jüngere gewinnt (%s hochgeladen)', async (_name, order) => {
    const s = await server();
    const a = await pairedDevice(s);
    const b = await pairedDevice(s);
    await a.store.repository.write([makeTask('x', { title: 'Ausgang' })]);
    await a.store.syncNow();
    await b.store.syncNow();
    expect(b.task('x')?.title).toBe('Ausgang');

    // Beide ändern, ohne voneinander zu wissen; B ist eine Sekunde später dran.
    await a.store.repository.write([makeTask('x', { title: 'von A', priority: 1 })]);
    b.clock.tick(1_000);
    await b.store.repository.write([makeTask('x', { title: 'von B', priority: 2 })]);

    const byName = { a, b };
    await byName[order[0]].store.syncNow();
    await byName[order[1]].store.syncNow();
    await byName[order[0]].store.syncNow();

    expect(a.task('x')).toMatchObject({ title: 'von B', priority: 2 });
    expect(a.task('x')).toEqual(b.task('x'));
    expect(status(a).pendingCount).toBe(0);
    expect(status(b).pendingCount).toBe(0);
    expect((await serverRecords(s.url)).get('x')).toMatchObject({ title: 'von B' });
  });

  it('überträgt das Löschen als Markierung', async () => {
    const s = await server();
    const a = await pairedDevice(s);
    const b = await pairedDevice(s);
    await a.store.repository.write([makeTask('a'), makeTask('b')]);
    await a.store.syncNow();
    await b.store.syncNow();
    expect(b.tasks().map((t) => t.id)).toEqual(['a', 'b']);

    await b.store.repository.write([{ ...b.task('a')!, deleted: true }]);
    await b.store.syncNow();
    await a.store.syncNow();
    expect(a.task('a')?.deleted).toBe(true);
    expect(a.task('b')?.deleted).toBe(false);
    expect((await serverRecords(s.url)).get('a')?.deleted).toBe(true);
  });

  it('Papierkorb: löschen → wiederherstellen ergibt auf beiden Geräten dieselben Datensätze, Grabsteine nur als Umschlag', async () => {
    const s = await server();
    const a = await pairedDevice(s);
    const b = await pairedDevice(s);
    const reminder = {
      type: 'reminder' as const,
      id: 'r1',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      deleted: false,
      taskId: 'sub',
      kind: 'absolute' as const,
      at: '2026-12-01T08:00:00.000Z',
      offsetMin: null,
    };
    await a.store.repository.write([
      makeTask('t1'),
      makeTask('sub', { parentId: 't1' }),
      makeTask('allein'),
      reminder,
    ]);
    await a.store.syncNow();
    await b.store.syncNow();
    const strip = (snap: ReturnType<typeof a.store.repository.getSnapshot>) =>
      [...snap.tasks, ...snap.reminders]
        .map((r) => ({ ...r, updatedAt: '' }))
        .sort((x, y) => (x.id < y.id ? -1 : 1));
    const before = strip(a.store.repository.getSnapshot());

    // Erst eine Aufgabe allein löschen, dann t1 mit Unteraufgabe und Erinnerung.
    await a.store.repository.write(deleteCascade(a.store.repository.getSnapshot(), 'allein'));
    await a.store.repository.write(deleteCascade(a.store.repository.getSnapshot(), 't1'));
    await a.store.syncNow();
    await b.store.syncNow();
    expect(b.task('sub')).toMatchObject({ deleted: true, deletedWith: 't1' });

    // Auf B wiederherstellen; die allein gelöschte Aufgabe bleibt gelöscht.
    await b.store.repository.write(restoreCascade(b.store.repository.getSnapshot(), 't1'));
    await b.store.syncNow();
    await a.store.syncNow();
    const restored = strip(a.store.repository.getSnapshot());
    expect(restored.filter((r) => r.id !== 'allein')).toEqual(before.filter((r) => r.id !== 'allein'));
    expect(a.task('allein')).toMatchObject({ deleted: true, deletedWith: 'allein' });
    expect(strip(b.store.repository.getSnapshot())).toEqual(restored);

    // Endgültig löschen auf A: auf B verschwindet die Aufgabe, der Server hat nur den Umschlag.
    await a.store.repository.writeTombstones(deletionGroup(a.store.repository.getSnapshot(), 'allein'));
    expect(a.task('allein')).toBeUndefined();
    await a.store.syncNow();
    await b.store.syncNow();
    expect(b.task('allein')).toBeUndefined();
    const onServer = (await serverRecords(s.url)).get('allein');
    expect(onServer).toEqual({
      type: 'task',
      id: 'allein',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: onServer?.updatedAt,
      deleted: true,
    });
    expect(b.store.sync.getStatus().pendingCount).toBe(0);
  });

  it('überträgt mehr als 500 Datensätze in Seiten', async () => {
    const s = await server();
    const a = await pairedDevice(s);
    const total = 620;
    await a.store.repository.write(
      Array.from({ length: total }, (_, i) => makeTask(`t${String(i).padStart(4, '0')}`, { sortOrder: i })),
    );
    expect(status(a).pendingCount).toBe(total);
    await a.store.syncNow();
    expect(status(a).pendingCount).toBe(0);
    // Erster Abgleich nach dem Koppeln, dann Uploads zu je höchstens 200.
    expect(syncRequests(a).map((r) => r.changes)).toEqual([0, 200, 200, 200, 20]);

    const b = await pairedDevice(s);
    // Der Server liefert höchstens 500 je Antwort und meldet `more`.
    expect(syncRequests(b).map((r) => r.cursor)).toEqual([0, 500]);
    expect(b.tasks()).toHaveLength(total);
    expect(b.tasks()).toEqual(a.tasks());
    expect(status(b).pendingCount).toBe(0);
  });

  it('lädt nach neu aufgesetztem Server (neue epoch) alles erneut hoch', async () => {
    const first = await server();
    // Fremde Inhalte, die die App nicht kennt: unbekannte Art und ungültige Aufgabe.
    const future = { id: 'f1', type: 'kommtNoch', updatedAt: '2026-11-01T08:00:00.000Z', deleted: false, inhalt: { tief: [1, 2] } };
    const broken = { id: 'k1', type: 'task', updatedAt: '2026-11-01T08:00:00.000Z', deleted: false, title: '' };
    expect((await rawSync(first.url, [future, broken])).ok).toBe(true);

    const a = await pairedDevice(first);
    const b = await pairedDevice(first);
    await a.store.repository.write([makeTask('a'), makeTask('b')]);
    await a.store.syncNow();
    await b.store.syncNow();
    // Gespeichert, aber nicht angezeigt.
    expect(a.tasks().map((t) => t.id)).toEqual(['a', 'b']);
    expect(status(a).pendingCount).toBe(0);

    await first.stop();
    const second = await server({ port: first.port });
    expect(await serverRecords(second.url)).toEqual(new Map());

    const before = a.store.repository.getSnapshot();
    await a.store.syncNow();
    expect(status(a)).toMatchObject({ state: 'idle', pendingCount: 0 });
    const stored = await serverRecords(second.url);
    expect([...stored.keys()].sort()).toEqual(['a', 'b', 'f1', 'k1']);
    expect(stored.get('f1')).toEqual(future);
    expect(stored.get('k1')).toEqual(broken);
    expect(stored.get('a')).toMatchObject({ title: 'a', updatedAt: a.task('a')!.updatedAt });
    // Am sichtbaren Bestand hat sich nichts geändert.
    expect(a.store.repository.getSnapshot()).toBe(before);

    await b.store.syncNow();
    expect(status(b)).toMatchObject({ state: 'idle', pendingCount: 0 });
    expect(b.tasks()).toEqual(a.tasks());
  });

  it('setzt den Stand zurück, wenn mit einem anderen Server gekoppelt wird', async () => {
    const first = await server();
    const a = await pairedDevice(first);
    await a.store.repository.write([makeTask('a')]);
    await a.store.syncNow();
    expect(status(a).pendingCount).toBe(0);

    const second = await server();
    expect(await a.store.sync.pair(second.url, TEST_KEY)).toEqual({ ok: true });
    await a.store.syncNow();
    expect(status(a)).toMatchObject({ state: 'idle', pendingCount: 0 });
    expect((await serverRecords(second.url)).has('a')).toBe(true);
    expect(syncRequests(a)).toContainEqual(expect.objectContaining({ cursor: 0, changes: 1 }));
  });

  it('erhält unbekannte Felder über Server → lokal → Änderung → Server', async () => {
    const s = await server();
    const seeded = {
      ...makeTask('u1', { title: 'vom neueren Gerät' }),
      updatedAt: '2026-11-01T08:00:00.000Z',
      recurrence: { freq: 'weekly', interval: 1, weekdays: [1], monthDay: null, basis: 'deadline', ausnahmen: ['2026-12-24'] },
      zukunft: { a: [1, 2, { b: null }] },
      nochEins: 7,
    };
    expect((await rawSync(s.url, [seeded])).ok).toBe(true);

    const d = await pairedDevice(s);
    const local = d.task('u1')!;
    expect(local.title).toBe('vom neueren Gerät');
    expect(local).not.toHaveProperty('zukunft');
    expect(local.recurrence).not.toHaveProperty('ausnahmen');

    await d.store.repository.write([{ ...local, title: 'hier geändert', priority: 2 }]);
    await d.store.syncNow();

    const stored = (await serverRecords(s.url)).get('u1');
    expect(stored).toEqual({
      ...seeded,
      title: 'hier geändert',
      priority: 2,
      updatedAt: d.task('u1')!.updatedAt,
    });
    expect(stored?.updatedAt).toBe(new Date(d.clock.now()).toISOString());
  });

  it('behält eine Änderung, die während des Abgleichs entsteht, und lädt sie danach hoch', async () => {
    const s = await server();
    let editDuringUpload: (() => Promise<void>) | null = null;
    const d = await pairedDevice(s, {
      intercept: async (body) => {
        if (body.action === 'sync' && Array.isArray(body.changes) && body.changes.length > 0 && editDuringUpload) {
          const edit = editDuringUpload;
          editDuringUpload = null;
          await edit();
        }
        return undefined;
      },
    });
    await d.store.repository.write([makeTask('a', { title: 'erste Fassung' })]);
    editDuringUpload = async () => {
      d.clock.tick(500);
      await d.store.repository.write([makeTask('a', { title: 'zweite Fassung' })]);
    };
    await d.store.syncNow();

    expect(d.task('a')?.title).toBe('zweite Fassung');
    expect(status(d).pendingCount).toBe(0);
    expect(syncRequests(d).map((r) => r.changes)).toEqual([0, 1, 1]);
    expect((await serverRecords(s.url)).get('a')).toMatchObject({ title: 'zweite Fassung' });
  });

  it('hält den Rumpf unter der Größengrenze', async () => {
    const s = await server();
    const limit = 2_000;
    const d = await pairedDevice(s, { maxBodyBytes: limit });
    await d.store.repository.write(Array.from({ length: 12 }, (_, i) => makeTask(`t${i}`, { description: 'ä'.repeat(100) })));
    await d.store.syncNow();

    const uploads = syncRequests(d).filter((r) => r.changes > 0);
    expect(uploads.length).toBeGreaterThan(2);
    expect(uploads.every((r) => r.bytes < limit)).toBe(true);
    expect(uploads.reduce((sum, r) => sum + r.changes, 0)).toBe(12);
    expect((await serverRecords(s.url)).size).toBe(12);
  });

  it('gleicht alle 30 s ab, solange sichtbar, und ändert ohne Neues keine Referenz', async () => {
    const s = await server();
    const a = await pairedDevice(s);
    const b = await pairedDevice(s);
    await a.store.repository.write([makeTask('a')]);
    await a.store.syncNow();

    const snapshot = a.store.repository.getSnapshot();
    expect(b.clock.pending()).toEqual([30_000]);
    b.clock.advance(30_000);
    await vi.waitFor(() => expect(b.task('a')).toBeDefined());
    await vi.waitFor(() => expect(status(b).state).toBe('idle'));
    expect(b.clock.pending()).toEqual([30_000]);

    const before = syncRequests(a).length;
    a.clock.advance(30_000);
    await vi.waitFor(() => expect(syncRequests(a)).toHaveLength(before + 1));
    await vi.waitFor(() => expect(status(a).lastSyncAt).toBe(new Date(a.clock.now()).toISOString()));
    expect(a.store.repository.getSnapshot()).toBe(snapshot);
  });

  it('gleicht im Hintergrund nicht regelmäßig ab, aber nach Änderungen und beim Sichtbarwerden', async () => {
    const s = await server();
    let visible = true;
    let becomeVisible = (): void => undefined;
    const d = await pairedDevice(s, {
      environment: {
        isVisible: () => visible,
        onVisible: (listener) => {
          becomeVisible = listener;
          return () => undefined;
        },
        onOnline: () => () => undefined,
      },
    });
    const count = () => syncRequests(d).length;
    const sent = count();

    visible = false;
    d.clock.advance(30_000);
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(count()).toBe(sent);
    expect(d.clock.pending()).toEqual([]);

    // Eine Änderung wird auch im Hintergrund hochgeladen; danach kein neuer Takt.
    await d.store.repository.write([makeTask('a')]);
    expect(d.clock.pending()).toEqual([2_000]);
    d.clock.advance(2_000);
    await vi.waitFor(() => expect(status(d)).toMatchObject({ state: 'idle', pendingCount: 0 }));
    await vi.waitFor(() => expect(d.clock.pending()).toEqual([]));
    const afterUpload = count();

    visible = true;
    becomeVisible();
    expect(d.clock.pending()).toEqual([0]);
    d.clock.advance(0);
    await vi.waitFor(() => expect(count()).toBe(afterUpload + 1));
    await vi.waitFor(() => expect(d.clock.pending()).toEqual([30_000]));
  });
});

describe('Fehler', () => {
  it('hält bei falschem Schlüssel an, bis neu gekoppelt wird', async () => {
    const first = await server();
    const d = await pairedDevice(first);
    await first.stop();
    // Derselbe Server, aber der Schlüssel wurde neu erzeugt.
    const second = await server({ port: first.port, key: OTHER_TEST_KEY });

    await d.store.repository.write([makeTask('a')]);
    d.clock.advance(2_000);
    await vi.waitFor(() => expect(status(d)).toMatchObject({ state: 'error', lastError: 'auth', pendingCount: 1 }));

    // Kein Endlos-Wiederholen: kein Zeitgeber, und weder Änderungen noch der Knopf senden etwas.
    await vi.waitFor(() => expect(d.clock.pending()).toEqual([]));
    const sent = d.requests.length;
    await d.store.repository.write([makeTask('b')]);
    expect(d.clock.pending()).toEqual([]);
    await d.store.syncNow();
    d.store.sync.requestSync();
    d.clock.advance(3_600_000);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(d.requests).toHaveLength(sent);

    // Auch nach einem Neustart der App bleibt es dabei.
    const tab = d.openTab();
    devices.push(tab);
    await tab.store.ready;
    expect(status(tab)).toMatchObject({ state: 'error', lastError: 'auth', pendingCount: 2 });
    expect(tab.clock.pending()).toEqual([]);
    expect(tab.requests).toEqual([]);

    // Neu koppeln hebt den Halt auf und lädt alles hoch.
    expect(await d.store.sync.pair(second.url, OTHER_TEST_KEY)).toEqual({ ok: true });
    await d.store.syncNow();
    expect(status(d)).toMatchObject({ state: 'idle', lastError: null, pendingCount: 0 });
    expect([...(await serverRecords(second.url, OTHER_TEST_KEY)).keys()].sort()).toEqual(['a', 'b']);
    await vi.waitFor(() => expect(status(tab)).toMatchObject({ state: 'idle', lastError: null, pendingCount: 0 }));
  });

  it('wartet nach Fehlern 5 s, 15 s, 60 s, dann 5 min, wenn der Server nicht erreichbar ist', async () => {
    const first = await server({ epoch: 'e-fest' });
    // Eigenes Zeitlimit, damit dessen Zeitgeber nicht mit einer Wartezeit verwechselt wird.
    const d = await pairedDevice(first, { requestTimeoutMs: 7_777 });
    await first.stop();

    await d.store.repository.write([makeTask('a')]);
    expect(d.clock.pending()[0]).toBe(2_000);
    let attempts = syncRequests(d).length;
    let wait = 2_000;
    for (const expected of [5_000, 15_000, 60_000, 300_000, 300_000]) {
      d.clock.advance(wait - 1);
      expect(syncRequests(d)).toHaveLength(attempts);
      d.clock.advance(1);
      attempts += 1;
      await vi.waitFor(() => expect(syncRequests(d)).toHaveLength(attempts));
      await vi.waitFor(() => expect(d.clock.pending()).toEqual([expected]));
      expect(status(d)).toMatchObject({ state: 'error', lastError: 'network', pendingCount: 1 });
      wait = expected;
    }

    // Eine weitere Änderung verkürzt die Wartezeit nicht.
    await d.store.repository.write([makeTask('b')]);
    expect(d.clock.pending()).toEqual([300_000]);

    // Server wieder da: der nächste Versuch gelingt, danach gilt wieder der normale Takt.
    await server({ port: first.port, epoch: 'e-fest' });
    d.clock.advance(300_000);
    await vi.waitFor(() => expect(status(d)).toMatchObject({ state: 'idle', lastError: null, pendingCount: 0 }));
    await vi.waitFor(() => expect(d.clock.pending()).toEqual([30_000]));

    // Und die Wartezeiten beginnen beim nächsten Ausfall wieder bei 5 s.
    await servers.at(-1)!.stop();
    d.clock.advance(30_000);
    await vi.waitFor(() => expect(d.clock.pending()).toEqual([5_000]));
  });

  it('bricht einen hängenden Aufruf nach dem Zeitlimit ab', async () => {
    const s = await server();
    let hang = false;
    const d = await pairedDevice(s, {
      requestTimeoutMs: 20_000,
      intercept: (_body, init) => {
        if (!hang) return undefined;
        return new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        });
      },
    });
    hang = true;
    const run = d.store.syncNow();
    await vi.waitFor(() => expect(d.clock.pending()).toEqual([20_000]));
    expect(status(d).state).toBe('syncing');
    d.clock.advance(20_000);
    await run;
    expect(status(d)).toMatchObject({ state: 'error', lastError: 'network' });
    expect(d.clock.pending()).toEqual([5_000]);
  });

  it.each(['bad_request', 'version'] as const)('wiederholt %s nicht von selbst', async (error) => {
    const s = await server();
    let broken = false;
    const d = await pairedDevice(s, {
      intercept: () => (broken ? jsonResponse({ ok: false, error }) : undefined),
    });
    broken = true;
    await d.store.repository.write([makeTask('a')]);
    d.clock.advance(2_000);
    await vi.waitFor(() => expect(status(d)).toMatchObject({ state: 'error', lastError: error, pendingCount: 1 }));
    await vi.waitFor(() => expect(d.clock.pending()).toEqual([]));
    const sent = d.requests.length;
    // Weder der Takt noch das Sichtbarwerden lösen einen neuen Versuch aus.
    d.clock.advance(3_600_000);
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(d.requests).toHaveLength(sent);

    // Eine neue lokale Änderung versucht es genau einmal, 2 s später (SYNC.md, Festlegungen).
    await d.store.repository.write([makeTask('b')]);
    expect(d.clock.pending()).toEqual([2_000]);
    d.clock.advance(2_000);
    await vi.waitFor(() => expect(d.requests).toHaveLength(sent + 1));
    await vi.waitFor(() => expect(status(d)).toMatchObject({ state: 'error', lastError: error, pendingCount: 2 }));
    await vi.waitFor(() => expect(d.clock.pending()).toEqual([]));
    d.clock.advance(3_600_000);
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(d.requests).toHaveLength(sent + 1);

    // Ausdrücklicher Anstoß versucht es genau einmal.
    await d.store.syncNow();
    expect(d.requests).toHaveLength(sent + 2);
    expect(d.clock.pending()).toEqual([]);

    broken = false;
    await d.store.syncNow();
    expect(status(d)).toMatchObject({ state: 'idle', lastError: null, pendingCount: 0 });
  });

  it.each([
    ['busy', () => jsonResponse({ ok: false, error: 'busy' }), 'busy'],
    ['server', () => jsonResponse({ ok: false, error: 'server' }), 'server'],
    ['unbekannter Fehlertext', () => jsonResponse({ ok: false, error: '<b>x</b>' }), 'server'],
    ['Antwort ohne Pflichtfelder', () => jsonResponse({ ok: true, epoch: 'e', cursor: 'viel' }), 'server'],
    ['HTTP 500', () => new Response('kaputt', { status: 500 }), 'server'],
    ['kein JSON (Anmeldeseite)', () => new Response('<html>Anmelden</html>', { status: 200 }), 'network'],
    ['HTTP 404', () => new Response('nichts', { status: 404 }), 'network'],
  ] as const)('behandelt %s als vorübergehend und ändert nichts', async (_name, reply, expected) => {
    const s = await server();
    let broken = false;
    const d = await pairedDevice(s, { intercept: () => (broken ? reply() : undefined) });
    await d.store.repository.write([makeTask('a')]);
    const snapshot = d.store.repository.getSnapshot();
    const last = status(d).lastSyncAt;
    broken = true;
    await d.store.syncNow();
    expect(status(d)).toMatchObject({ state: 'error', lastError: expected, pendingCount: 1, lastSyncAt: last });
    expect(d.store.repository.getSnapshot()).toBe(snapshot);
    expect(d.clock.pending()).toEqual([5_000]);

    broken = false;
    d.clock.advance(5_000);
    await vi.waitFor(() => expect(status(d)).toMatchObject({ state: 'idle', lastError: null, pendingCount: 0 }));
  });

  it('übergeht Datensätze ohne gültigen Umschlag und prüft den Rest', async () => {
    const s = await server();
    let reply: unknown = null;
    const d = await pairedDevice(s, { intercept: () => (reply ? jsonResponse(reply) : undefined) });
    const epoch = ((await (await fetch(s.url, {
      method: 'POST',
      body: JSON.stringify({ v: 1, key: TEST_KEY, action: 'ping' }),
    })).json()) as { epoch: string }).epoch;
    reply = {
      ok: true,
      epoch,
      cursor: 7,
      more: false,
      changes: [
        null,
        'text',
        { id: 'ohne-zeit', type: 'task', deleted: false },
        { id: 'falsche-zeit', type: 'task', updatedAt: 'gestern', deleted: false },
        { id: '', type: 'task', updatedAt: '2026-11-01T08:00:00.000Z', deleted: false },
        { ...makeTask('<img src=x onerror=alert(1)>', { title: '<script>alert(1)</script>' }) },
        { ...makeTask('proto'), ...(JSON.parse('{"__proto__":{"polluted":true},"constructor":"x"}') as object) },
        { ...makeTask('kaputt'), priority: 99 },
      ],
    };
    await d.store.syncNow();
    expect(status(d)).toMatchObject({ state: 'idle', lastError: null, pendingCount: 0 });
    // Text bleibt Text; angezeigt wird nur, was `parseRecord` als gültig liest.
    expect(d.tasks().map((t) => t.id)).toEqual(['<img src=x onerror=alert(1)>', 'proto']);
    expect(d.tasks()[0]?.title).toBe('<script>alert(1)</script>');
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe('Mehrere Tabs', () => {
  it.each([
    ['mit Web Locks', undefined],
    ['ohne Web Locks (Rückfall)', null],
  ] as const)('nie zwei Abgleiche gleichzeitig – %s', async (_name, locks) => {
    const s = await server();
    const slow: DeviceOptions = {
      ...(locks === null ? { locks } : {}),
      intercept: async () => {
        await new Promise((resolve) => setTimeout(resolve, 15));
        return undefined;
      },
    };
    const one = await pairedDevice(s, slow);
    const two = one.openTab();
    devices.push(two);
    // Die Kopplung steht in der gemeinsamen Datenbank.
    await two.store.ready;
    expect(status(two).state).not.toBe('unpaired');
    expect(await two.store.sync.getPairing()).toEqual({ url: s.url, key: TEST_KEY });

    await one.store.repository.write([makeTask('a')]);
    await two.store.repository.write([makeTask('b')]);
    await Promise.all([one.store.syncNow(), two.store.syncNow(), one.store.syncNow(), two.store.syncNow()]);
    await Promise.all([one.store.syncNow(), two.store.syncNow()]);

    expect(status(one)).toMatchObject({ state: 'idle', lastError: null, pendingCount: 0 });
    await vi.waitFor(() => expect(status(two)).toMatchObject({ state: 'idle', lastError: null, pendingCount: 0 }));
    expect(one.maxConcurrent()).toBe(1);
    expect(two.maxConcurrent()).toBe(1);
    expect(overlap(one, two)).toBe(false);
    expect([...(await serverRecords(s.url)).keys()].sort()).toEqual(['a', 'b']);
    await vi.waitFor(() => expect(two.tasks()).toEqual(one.tasks()));
  });

  it('übernimmt Entkoppeln und Abgleich-Ergebnisse aus dem anderen Tab', async () => {
    const s = await server();
    const one = await pairedDevice(s);
    const two = one.openTab();
    devices.push(two);
    await two.store.ready;
    await vi.waitFor(() => expect(status(two).state).toBe('idle'));

    const other = await pairedDevice(s);
    await other.store.repository.write([makeTask('fern')]);
    await other.store.syncNow();
    await one.store.syncNow();
    await vi.waitFor(() => expect(two.task('fern')).toBeDefined());

    await one.store.sync.unpair();
    await vi.waitFor(() => expect(status(two).state).toBe('unpaired'));
    expect(two.clock.pending()).toEqual([]);
  });
});

describe('Weiterleitung wie bei Apps Script', () => {
  it('folgt dem 302 auf eine zweite Adresse, die per GET abgeholt wird', async () => {
    const s = await server();
    const results = new Map<string, string>();
    const seen: string[] = [];

    // Zweite Adresse (bei Google: script.googleusercontent.com): liefert das Ergebnis per GET.
    const content = createServer((req, res) => {
      seen.push(`content ${req.method ?? ''}`);
      const token = new URL(req.url ?? '/', 'http://127.0.0.1').searchParams.get('token') ?? '';
      const body = results.get(token);
      if (req.method !== 'GET' || body === undefined) {
        res.writeHead(404).end();
        return;
      }
      results.delete(token);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
      res.end(body);
    });
    // Erste Adresse (…/exec): führt die Anfrage aus und antwortet mit 302.
    const exec = createServer((req, res) => {
      seen.push(`exec ${req.method ?? ''} ${req.headers['content-type'] ?? ''}`);
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        void fetch(s.url, { method: 'POST', body: Buffer.concat(chunks) }).then(async (upstream) => {
          const token = crypto.randomUUID();
          results.set(token, await upstream.text());
          const port = (content.address() as AddressInfo).port;
          res.writeHead(302, { Location: `http://127.0.0.1:${port}/echo?token=${token}` }).end();
        });
      });
    });
    httpServers.push(content, exec);
    await Promise.all([content, exec].map((h) => new Promise<void>((resolve) => h.listen(0, '127.0.0.1', resolve))));
    const execUrl = `http://127.0.0.1:${(exec.address() as AddressInfo).port}/macros/s/test/exec`;

    const viaRedirect = device();
    expect(await viaRedirect.store.sync.pair(execUrl, TEST_KEY)).toEqual({ ok: true });
    await viaRedirect.store.repository.write([makeTask('a', { title: 'über die Weiterleitung' })]);
    await viaRedirect.store.syncNow();
    expect(status(viaRedirect)).toMatchObject({ state: 'idle', lastError: null, pendingCount: 0 });

    const direct = await pairedDevice(s);
    expect(direct.task('a')?.title).toBe('über die Weiterleitung');
    await direct.store.repository.write([makeTask('b')]);
    await direct.store.syncNow();
    await viaRedirect.store.syncNow();
    expect(viaRedirect.tasks().map((t) => t.id)).toEqual(['a', 'b']);

    expect(seen.filter((line) => line.startsWith('exec'))).toContain('exec POST text/plain;charset=utf-8');
    expect(seen.filter((line) => line.startsWith('content')).every((line) => line === 'content GET')).toBe(true);
    expect(seen.filter((line) => line.startsWith('content')).length).toBeGreaterThanOrEqual(3);
    expect(viaRedirect.urls.every((url) => url === execUrl)).toBe(true);
  });
});

/** Ob sich Anfragen der beiden Tabs zeitlich überschnitten haben. */
function overlap(one: Device, two: Device): boolean {
  return one.spans.some((a) => two.spans.some((b) => a.start < b.end && b.start < a.end));
}

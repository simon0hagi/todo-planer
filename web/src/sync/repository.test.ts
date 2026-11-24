import { afterEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_SNAPSHOT, type AppRecord, type Project, type Task } from '../core';
import { InvalidRecordError } from './store';
import { createDevice, makeTask, type Device } from './testing/helpers';

/** Vertrag von `Repository` (web/src/core/repository.ts) ohne Server. */
const devices: Device[] = [];
function device(...args: Parameters<typeof createDevice>): Device {
  const d = createDevice(...args);
  devices.push(d);
  return d;
}

afterEach(async () => {
  await Promise.all(devices.splice(0).map((d) => d.store.close()));
});

const project = (id: string): Project => ({
  type: 'project',
  id,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  deleted: false,
  name: id,
  color: 'blue',
  sortOrder: 0,
  archived: false,
  viewMode: 'list',
});

describe('Repository', () => {
  it('ist vor dem Laden leer und danach ungekoppelt', async () => {
    const d = device();
    expect(d.store.repository.getSnapshot()).toBe(EMPTY_SNAPSHOT);
    await d.store.ready;
    expect(d.store.sync.getStatus()).toEqual({ state: 'unpaired', lastSyncAt: null, pendingCount: 0, lastError: null, purgedBefore: null });
    expect(await d.store.sync.getPairing()).toBeNull();
  });

  it('setzt updatedAt auf jetzt, mindestens 1 ms nach dem bisherigen Wert', async () => {
    const d = device();
    const t0 = d.clock.now();
    await d.store.repository.write([makeTask('a')]);
    expect(d.task('a')?.updatedAt).toBe(new Date(t0).toISOString());
    // Der übergebene Wert zählt nicht, auch nicht für createdAt-fremde Felder.
    expect(d.task('a')?.createdAt).toBe('2026-01-01T00:00:00.000Z');

    // Uhr steht: 1 ms weiter.
    await d.store.repository.write([makeTask('a', { title: 'zwei' })]);
    expect(d.task('a')?.updatedAt).toBe(new Date(t0 + 1).toISOString());

    // Uhr läuft rückwärts: trotzdem 1 ms nach dem bisherigen Wert.
    d.clock.tick(-60_000);
    await d.store.repository.write([makeTask('a', { title: 'drei' })]);
    expect(d.task('a')?.updatedAt).toBe(new Date(t0 + 2).toISOString());

    // Uhr läuft vor: jetzt.
    d.clock.tick(120_000);
    await d.store.repository.write([makeTask('a', { title: 'vier' })]);
    expect(d.task('a')).toMatchObject({ title: 'vier', updatedAt: new Date(t0 + 60_000).toISOString() });
  });

  it('liefert dieselbe Referenz, solange sich nichts ändert, und meldet jede Änderung einmal', async () => {
    const d = device();
    await d.store.ready;
    const { repository } = d.store;
    const listener = vi.fn();
    const unsubscribe = repository.subscribe(listener);

    const before = repository.getSnapshot();
    expect(repository.getSnapshot()).toBe(before);

    await repository.write([makeTask('a'), makeTask('b')]);
    const first = repository.getSnapshot();
    expect(first).not.toBe(before);
    expect(repository.getSnapshot()).toBe(first);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(first.tasks.map((t) => t.id)).toEqual(['a', 'b']);

    // Nur die betroffene Liste wird neu gebaut.
    await repository.write([project('p')]);
    const second = repository.getSnapshot();
    expect(second).not.toBe(first);
    expect(second.tasks).toBe(first.tasks);
    expect(second.projects).not.toBe(first.projects);
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
    await repository.write([makeTask('c')]);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('schreibt alle Datensätze oder keinen', async () => {
    const d = device();
    const { repository } = d.store;
    await repository.write([makeTask('a', { title: 'alt' })]);
    const before = repository.getSnapshot();

    const invalid = makeTask('x', { title: '' });
    await expect(repository.write([makeTask('a', { title: 'neu' }), makeTask('b'), invalid])).rejects.toBeInstanceOf(
      InvalidRecordError,
    );
    expect(repository.getSnapshot()).toBe(before);
    expect(d.store.sync.getStatus().pendingCount).toBe(1);

    // Auch in der Datenbank steht nichts davon: ein zweites Tab liest den alten Stand.
    const tab = d.openTab();
    devices.push(tab);
    await tab.store.ready;
    expect(tab.tasks().map((t) => [t.id, t.title])).toEqual([['a', 'alt']]);
  });

  it('lehnt Datensätze ab, die der Server nie annehmen würde', async () => {
    const d = device();
    const { repository } = d.store;
    // 10 000 Zeichen zu je 4 Bytes sind gültig laut Datenmodell, aber größer als 32 KiB.
    await expect(repository.write([makeTask('big', { description: '😀'.repeat(10_000) })])).rejects.toBeInstanceOf(
      InvalidRecordError,
    );
    await expect(repository.write([makeTask('i'.repeat(65))])).rejects.toBeInstanceOf(InvalidRecordError);
    await expect(repository.write([{ ...makeTask('u'), type: 'nope' } as unknown as AppRecord])).rejects.toThrow();
    expect(repository.getSnapshot().tasks).toEqual([]);
  });

  it('zählt offene Uploads und behält gelöschte Datensätze als Markierung', async () => {
    const d = device();
    const { repository, sync } = d.store;
    const statusListener = vi.fn();
    sync.subscribe(statusListener);
    await repository.write([makeTask('a'), makeTask('b')]);
    expect(sync.getStatus().pendingCount).toBe(2);
    expect(statusListener).toHaveBeenCalledTimes(1);
    const status = sync.getStatus();
    expect(sync.getStatus()).toBe(status);

    await repository.write([makeTask('a', { deleted: true })]);
    expect(sync.getStatus().pendingCount).toBe(2);
    expect(sync.getStatus()).toBe(status);
    expect(d.task('a')?.deleted).toBe(true);
    // Ohne Kopplung wird kein Abgleich vorgemerkt.
    expect(d.clock.pending()).toEqual([]);
    expect(d.requests).toEqual([]);
  });

  it('macht gelöschte Datensätze in einem Schritt zu Grabsteinen, die im Schnappschuss fehlen (AP20)', async () => {
    const d = device();
    const { repository, sync } = d.store;
    await repository.write([makeTask('a', { deleted: true, deletedWith: 'a' }), makeTask('b', { deleted: true, deletedWith: 'a' }), makeTask('c')]);
    const t0 = d.clock.now();
    d.clock.tick(1000);
    const listener = vi.fn();
    repository.subscribe(listener);

    await repository.writeTombstones([
      { type: 'task', id: 'a' },
      { type: 'task', id: 'b' },
      { type: 'task', id: 'unbekannt' },
    ]);
    expect(d.tasks().map((t) => t.id)).toEqual(['c']);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(sync.getStatus().pendingCount).toBe(3);

    // Nicht Gelöschtes wird nie zum Grabstein; dann wird gar nichts geschrieben.
    const before = repository.getSnapshot();
    await expect(repository.writeTombstones([{ type: 'task', id: 'c' }])).rejects.toBeInstanceOf(InvalidRecordError);
    expect(repository.getSnapshot()).toBe(before);

    // Ein zweites Tab liest denselben Stand aus der Datenbank.
    const tab = d.openTab();
    devices.push(tab);
    await tab.store.ready;
    expect(tab.tasks().map((t) => t.id)).toEqual(['c']);
    expect(tab.store.sync.getStatus().pendingCount).toBe(3);
    expect(d.clock.now()).toBe(t0 + 1000);
  });

  it('verarbeitet dieselbe id mehrfach in einem Aufruf der Reihe nach', async () => {
    const d = device();
    const t0 = d.clock.now();
    await d.store.repository.write([makeTask('a', { title: 'eins' }), makeTask('a', { title: 'zwei' })]);
    expect(d.task('a')).toMatchObject({ title: 'zwei', updatedAt: new Date(t0 + 1).toISOString() });
    expect(d.store.sync.getStatus().pendingCount).toBe(1);
  });

  it('übersteht Schließen und erneutes Öffnen', async () => {
    const d = device();
    await d.store.repository.write([makeTask('a'), project('p')]);
    const saved: Task | undefined = d.task('a');
    await d.store.close();

    const again = d.openTab();
    devices.push(again);
    await again.store.ready;
    expect(again.task('a')).toEqual(saved);
    expect(again.store.repository.getSnapshot().projects.map((p) => p.id)).toEqual(['p']);
    expect(again.store.sync.getStatus().pendingCount).toBe(2);
  });

  it('zeigt Änderungen aus einem anderen Tab desselben Browsers', async () => {
    const one = device();
    const two = one.openTab();
    devices.push(two);
    await Promise.all([one.store.ready, two.store.ready]);
    const listener = vi.fn();
    two.store.repository.subscribe(listener);

    await one.store.repository.write([makeTask('a', { title: 'aus Tab 1' })]);
    await vi.waitFor(() => expect(two.task('a')?.title).toBe('aus Tab 1'));
    expect(listener).toHaveBeenCalledTimes(1);
    expect(two.store.sync.getStatus().pendingCount).toBe(1);

    // Und zurück; beide Tabs schreiben auf demselben Stand weiter (updatedAt steigt).
    await two.store.repository.write([makeTask('a', { title: 'aus Tab 2' })]);
    await vi.waitFor(() => expect(one.task('a')?.title).toBe('aus Tab 2'));
    expect(one.task('a')).toEqual(two.task('a'));
  });
});

import { describe, expect, it, vi } from 'vitest';
import type { Project, Task } from '../../core';
import { MemoryRepository, WriteRejectedError } from './MemoryRepository';
import { MemorySyncControl } from './MemorySyncControl';

const T0 = '2026-01-01T00:00:00.000Z';

function task(id: string, patch: Partial<Task> = {}): Task {
  return {
    type: 'task',
    id,
    createdAt: T0,
    updatedAt: T0,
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
    sortOrder: 1024,
    ...patch,
  };
}

function project(id: string): Project {
  return { type: 'project', id, createdAt: T0, updatedAt: T0, deleted: false, name: id, color: 'teal', sortOrder: 1024, archived: false, viewMode: 'list' };
}

function clockAt(iso: string) {
  let ms = Date.parse(iso);
  return {
    now: () => ms,
    set: (v: string) => {
      ms = Date.parse(v);
    },
  };
}

describe('MemoryRepository', () => {
  it('setzt updatedAt auf jetzt', async () => {
    const clock = clockAt('2026-11-15T10:00:00.000Z');
    const repo = new MemoryRepository({ now: clock.now });
    await repo.write([task('t1')]);
    expect(repo.getSnapshot().tasks[0]?.updatedAt).toBe('2026-11-15T10:00:00.000Z');
  });

  it('setzt updatedAt mindestens 1 ms nach dem bisherigen Wert', async () => {
    const clock = clockAt('2026-11-15T10:00:00.000Z');
    const repo = new MemoryRepository({ now: clock.now });
    await repo.write([task('t1')]);
    await repo.write([task('t1', { title: 'neu' })]);
    expect(repo.getSnapshot().tasks[0]?.updatedAt).toBe('2026-11-15T10:00:00.001Z');
    // Uhr läuft rückwärts: trotzdem größer als bisher.
    clock.set('2026-11-15T09:00:00.000Z');
    await repo.write([task('t1', { title: 'noch neuer' })]);
    expect(repo.getSnapshot().tasks[0]?.updatedAt).toBe('2026-11-15T10:00:00.002Z');
  });

  it('liefert dieselbe Snapshot-Referenz, solange nichts geändert wurde', async () => {
    const repo = new MemoryRepository();
    const a = repo.getSnapshot();
    expect(repo.getSnapshot()).toBe(a);
    await repo.write([task('t1')]);
    const b = repo.getSnapshot();
    expect(b).not.toBe(a);
    expect(repo.getSnapshot()).toBe(b);
    // Nicht betroffene Listen behalten ihre Referenz.
    expect(b.projects).toBe(a.projects);
    await repo.write([project('p1')]);
    expect(repo.getSnapshot().tasks).toBe(b.tasks);
  });

  it('meldet Änderungen an Abonnenten und lässt sich abmelden', async () => {
    const repo = new MemoryRepository();
    const listener = vi.fn();
    const off = repo.subscribe(listener);
    await repo.write([task('t1')]);
    expect(listener).toHaveBeenCalledTimes(1);
    off();
    await repo.write([task('t2')]);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('schreibt atomar: ein ungültiger Datensatz verhindert alle', async () => {
    const repo = new MemoryRepository();
    await repo.write([task('t1')]);
    const before = repo.getSnapshot();
    const listener = vi.fn();
    repo.subscribe(listener);
    await expect(repo.write([task('t1', { title: 'geändert' }), task('t2', { title: '' })])).rejects.toBeInstanceOf(
      WriteRejectedError,
    );
    expect(repo.getSnapshot()).toBe(before);
    expect(repo.getSnapshot().tasks[0]?.title).toBe('t1');
    expect(listener).not.toHaveBeenCalled();
    expect(repo.pendingCount).toBe(1);
  });

  it('erhält unbekannte Felder der gespeicherten Rohfassung', async () => {
    const repo = new MemoryRepository({ initial: [{ ...task('t1'), futureField: { x: 1 } }] });
    await repo.write([{ ...repo.getSnapshot().tasks[0]!, title: 'neu' }]);
    const raw = repo.rawRecords().find((r) => r.id === 't1');
    expect(raw?.futureField).toEqual({ x: 1 });
    expect(raw?.title).toBe('neu');
  });

  it('lehnt Datensätze über 32 KiB ab und schreibt dann nichts', async () => {
    const repo = new MemoryRepository();
    // 8200 Zeichen zu je 4 Bytes: gültig laut Schema (≤ 10 000 Zeichen), aber als JSON größer als 32 KiB.
    const big = task('big', { description: '😀'.repeat(8200) });
    await expect(repo.write([task('t1'), big])).rejects.toBeInstanceOf(WriteRejectedError);
    expect(repo.getSnapshot().tasks).toHaveLength(0);
    expect(repo.pendingCount).toBe(0);
    // Knapp darunter geht.
    await repo.write([task('ok', { description: '😀'.repeat(8000) })]);
    expect(repo.getSnapshot().tasks).toHaveLength(1);
  });

  it('führt Datensätze allein über die id', async () => {
    const repo = new MemoryRepository();
    await repo.write([task('x1')]);
    await repo.write([task('x1', { title: 'neu' })]);
    expect(repo.rawRecords()).toHaveLength(1);
  });

  it('speichert unbekannte und ungültige Datensätze, zeigt sie aber nicht', () => {
    const repo = new MemoryRepository({
      initial: [{ type: 'whatever', id: 'w1' }, { ...task('bad'), priority: 9 }, task('ok')],
    });
    expect(repo.getSnapshot().tasks.map((t) => t.id)).toEqual(['ok']);
    expect(repo.rawRecords()).toHaveLength(3);
  });

  it('zählt ausstehende Datensätze und stößt den Abgleich an', async () => {
    const onWrite = vi.fn();
    const repo = new MemoryRepository({ onWrite });
    const sync = new MemorySyncControl(repo);
    await repo.write([task('t1'), task('t2')]);
    await repo.write([task('t1', { title: 'x' })]);
    expect(repo.pendingCount).toBe(2);
    expect(sync.getStatus().pendingCount).toBe(2);
    expect(onWrite).toHaveBeenCalledTimes(2);
  });
});

describe('MemoryRepository: Grabsteine (AP20)', () => {
  it('ersetzt die Rohfassung samt unbekannter Felder und nimmt den Datensatz aus dem Schnappschuss', async () => {
    const clock = clockAt('2026-11-24T10:00:00.000Z');
    const onWrite = vi.fn();
    const repo = new MemoryRepository({
      now: clock.now,
      onWrite,
      initial: [
        { ...task('t1', { deleted: true, deletedWith: 't1', updatedAt: '2026-11-24T09:00:00.000Z' }), zukunft: 1 },
        { ...task('s1', { parentId: 't1', deleted: true, deletedWith: 't1', updatedAt: '2026-11-24T09:00:00.000Z' }) },
        task('bleibt'),
      ],
    });
    const before = repo.getSnapshot();
    expect(before.tasks.map((t) => t.id)).toEqual(['t1', 's1', 'bleibt']);

    await repo.writeTombstones([
      { type: 'task', id: 't1' },
      { type: 'task', id: 's1' },
      { type: 'task', id: 'gibt-es-nicht' },
    ]);
    const raw = repo.rawRecords();
    expect(raw.find((r) => r.id === 't1')).toEqual({
      type: 'task',
      id: 't1',
      createdAt: T0,
      updatedAt: '2026-11-24T10:00:00.000Z',
      deleted: true,
    });
    expect(raw.find((r) => r.id === 's1')).toEqual({
      type: 'task',
      id: 's1',
      createdAt: T0,
      updatedAt: '2026-11-24T10:00:00.000Z',
      deleted: true,
    });
    expect(raw.some((r) => r.id === 'gibt-es-nicht')).toBe(false);
    expect(repo.getSnapshot().tasks.map((t) => t.id)).toEqual(['bleibt']);
    expect(repo.getSnapshot().projects).toBe(before.projects);
    expect(repo.pendingCount).toBe(2);
    expect(onWrite).toHaveBeenCalledTimes(1);
  });

  it('setzt updatedAt mindestens 1 ms nach dem bisherigen Wert', async () => {
    const clock = clockAt('2026-11-24T10:00:00.000Z');
    const repo = new MemoryRepository({
      now: clock.now,
      initial: [task('t1', { deleted: true, updatedAt: '2026-11-25T00:00:00.000Z' })],
    });
    await repo.writeTombstones([{ type: 'task', id: 't1' }]);
    expect(repo.rawRecords()[0]?.updatedAt).toBe('2026-11-25T00:00:00.001Z');
  });

  it('lehnt nicht gelöschte Datensätze ab und schreibt dann gar nichts', async () => {
    const repo = new MemoryRepository({ initial: [task('weg', { deleted: true }), task('offen')] });
    const before = repo.getSnapshot();
    await expect(
      repo.writeTombstones([
        { type: 'task', id: 'weg' },
        { type: 'task', id: 'offen' },
      ]),
    ).rejects.toBeInstanceOf(WriteRejectedError);
    await expect(repo.writeTombstones([{ type: 'project', id: 'weg' }])).rejects.toBeInstanceOf(WriteRejectedError);
    expect(repo.getSnapshot()).toBe(before);
    expect(repo.pendingCount).toBe(0);
  });

  it('ein zweites Endgültig-Löschen bleibt ein Grabstein', async () => {
    const repo = new MemoryRepository({ initial: [task('t1', { deleted: true })] });
    await repo.writeTombstones([{ type: 'task', id: 't1' }]);
    await repo.writeTombstones([{ type: 'task', id: 't1' }]);
    expect(Object.keys(repo.rawRecords()[0] ?? {}).sort()).toEqual(['createdAt', 'deleted', 'id', 'type', 'updatedAt']);
  });
});

describe('MemorySyncControl', () => {
  it('ist nicht gekoppelt und meldet beim Koppeln einen Netzfehler', async () => {
    const sync = new MemorySyncControl();
    const status = sync.getStatus();
    expect(status.state).toBe('unpaired');
    expect(sync.getStatus()).toBe(status);
    expect(await sync.pair('https://example.invalid/exec', 'k'.repeat(43))).toEqual({ ok: false, error: 'network' });
    expect(await sync.getPairing()).toBeNull();
    // Wie bei der echten Umsetzung ändert ein gescheitertes Koppeln den Status nicht.
    expect(sync.getStatus()).toBe(status);
  });

  it('kann eine gelungene Kopplung nachstellen', async () => {
    const sync = new MemorySyncControl(null, { pairResult: { ok: true } });
    expect(await sync.pair('https://example.invalid/exec', 'abc')).toEqual({ ok: true });
    expect(sync.getStatus().state).toBe('idle');
    expect(await sync.getPairing()).toEqual({ url: 'https://example.invalid/exec', key: 'abc' });
    await sync.unpair();
    expect(sync.getStatus().state).toBe('unpaired');
    expect(await sync.getPairing()).toBeNull();
  });
});

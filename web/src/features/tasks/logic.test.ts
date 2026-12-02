import { describe, expect, it } from 'vitest';
import type { Task } from '../../core';
import { formatDeadline, formatDuration, formatRelativeDate } from '../shared/format';
import { draftToRecords, emptyDraft, validateDraft, type TaskDraft } from './editor/validation';
import { reorderChanges, sortTasks } from './ordering';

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
    sortOrder: 0,
    ...patch,
  };
}

describe('reorderChanges', () => {
  const list = [task('a', { sortOrder: 1024 }), task('b', { sortOrder: 2048 }), task('c', { sortOrder: 3072 })];

  it('setzt den Mittelwert der neuen Nachbarn', () => {
    expect(reorderChanges(list, 'c', 0)).toEqual([{ ...list[2], sortOrder: 0 }]);
    expect(reorderChanges(list, 'a', 1)).toEqual([{ ...list[0], sortOrder: 2560 }]);
    expect(reorderChanges(list, 'a', 2)).toEqual([{ ...list[0], sortOrder: 4096 }]);
  });

  it('ändert nichts, wenn die Stelle gleich bleibt', () => {
    expect(reorderChanges(list, 'b', 1)).toEqual([]);
  });

  it('nummeriert neu, wenn die Nachbarn zu dicht liegen', () => {
    const tight = [task('a', { sortOrder: 0 }), task('b', { sortOrder: 0 }), task('c', { sortOrder: 0 })];
    const changes = reorderChanges(tight, 'c', 1);
    const order = new Map(tight.map((t) => [t.id, t.sortOrder]));
    for (const c of changes) order.set(c.id, c.sortOrder);
    expect([...order.entries()].sort((x, y) => x[1] - y[1]).map(([id]) => id)).toEqual(['a', 'c', 'b']);
    expect(order.get('a')).toBe(1024);
  });
});

describe('sortTasks', () => {
  it('sortiert nach Priorität bzw. Deadline', () => {
    const tasks = [
      task('x', { priority: 3, deadlineDate: '2026-11-20' }),
      task('y', { priority: 1 }),
      task('z', { priority: 3, deadlineDate: '2026-11-16', deadlineTime: '10:00' }),
    ];
    expect(sortTasks(tasks, 'priority').map((t) => t.id)).toEqual(['y', 'z', 'x']);
    expect(sortTasks(tasks, 'deadline').map((t) => t.id)).toEqual(['z', 'x', 'y']);
    expect(sortTasks(tasks, 'manual').map((t) => t.id)).toEqual(['x', 'y', 'z']);
  });
});

describe('Format', () => {
  const today = '2026-11-15'; // Sonntag
  it('formatiert relativ nach Leitfaden', () => {
    expect(formatRelativeDate('2026-11-15', today, 'de')).toBe('Heute');
    expect(formatRelativeDate('2026-11-16', today, 'de')).toBe('Morgen');
    expect(formatRelativeDate('2026-11-14', today, 'de')).toBe('Gestern');
    expect(formatRelativeDate('2026-11-18', today, 'de')).toBe('Mittwoch');
    expect(formatRelativeDate('2026-11-25', today, 'de')).toBe('Mi., 25. Nov.');
    expect(formatRelativeDate('2027-11-18', today, 'de')).toBe('18. Nov. 2027');
    expect(formatDeadline('2026-11-16', '14:30', today, 'de')).toBe('Morgen 14:30');
  });
  it('formatiert Dauer', () => {
    expect(formatDuration(45)).toBe('45 min');
    expect(formatDuration(90)).toBe('1 h 30 min');
    expect(formatDuration(120)).toBe('2 h');
  });
});

describe('Editor-Entwurf', () => {
  const ctx = (tasks: Task[] = [], existing: Task | null = null) => {
    let n = 0;
    return {
      existing,
      tasks,
      existingReminders: [],
      now: '2026-11-15T10:00:00.000Z',
      zone: 'Europe/Berlin',
      newId: () => `id${++n}`,
    };
  };
  const draft = (patch: Partial<TaskDraft>) => emptyDraft({ title: 'X', ...patch });

  it('verlangt einen Titel und prüft Längen und Abhängigkeiten', () => {
    expect(validateDraft(emptyDraft()).title).toBeDefined();
    expect(validateDraft(draft({ title: 'a'.repeat(501) })).title).toBeDefined();
    expect(validateDraft(draft({ title: '😀'.repeat(500) })).title).toBeUndefined();
    expect(validateDraft(draft({ deadlineTime: '10:00' })).deadline).toBeDefined();
    expect(validateDraft(draft({ deadlineDate: '2026-02-30' })).deadline).toBeDefined();
    expect(validateDraft(draft({ durationMin: '3' })).duration).toBeDefined();
    expect(
      validateDraft(draft({ recurrence: { kind: 'daily', interval: '1', weekdays: [], basis: 'deadline', original: null } })).recurrence,
    ).toBeDefined();
    expect(validateDraft(draft({ labelIds: Array.from({ length: 21 }, (_, i) => `l${i}`) })).labels).toBeDefined();
    expect(validateDraft(draft({ deadlineDate: '2026-11-15', deadlineTime: '10:00', durationMin: '30' }))).toEqual({});
  });

  it('setzt monthDay bei monatlicher Wiederholung auf den Tag der Deadline', () => {
    const [t] = draftToRecords(
      draft({ deadlineDate: '2026-01-31', recurrence: { kind: 'monthly', interval: '1', weekdays: [], basis: 'deadline', original: null } }),
      ctx(),
    );
    expect(t).toMatchObject({ type: 'task', recurrence: { freq: 'monthly', monthDay: 31, weekdays: [] } });
  });

  it('legt werktags als wöchentlich Mo–Fr an', () => {
    const [t] = draftToRecords(
      draft({ deadlineDate: '2026-11-16', recurrence: { kind: 'weekdays', interval: '5', weekdays: [], basis: 'deadline', original: null } }),
      ctx(),
    );
    expect(t).toMatchObject({ recurrence: { freq: 'weekly', interval: 1, weekdays: [1, 2, 3, 4, 5], monthDay: null } });
  });

  it('hängt neue Aufgaben ans Ende und zieht Unteraufgaben beim Verschieben mit', () => {
    const parent = task('p', { sortOrder: 2048 });
    const child = task('c', { parentId: 'p' });
    const other = task('o', { projectId: 'P2', sortOrder: 5000 });
    const records = draftToRecords(
      { ...emptyDraft({ title: 'p', projectId: 'P2' }) },
      ctx([parent, child, other], parent),
    );
    expect(records.find((r) => r.id === 'p')).toMatchObject({ projectId: 'P2', sortOrder: 6024 });
    expect(records.find((r) => r.id === 'c')).toMatchObject({ projectId: 'P2', sectionId: null });
  });

  it('legt Erinnerungen und Unteraufgaben an', () => {
    const records = draftToRecords(
      draft({
        deadlineDate: '2026-11-20',
        reminders: [{ id: 'r1', kind: 'absolute', at: '2026-11-19T08:30', offsetMin: '0', existing: null }],
        newSubtasks: ['Teil 1', ' '],
      }),
      ctx(),
    );
    const reminder = records.find((r) => r.type === 'reminder');
    expect(reminder).toMatchObject({ id: 'r1', taskId: 'id1', at: '2026-11-19T07:30:00.000Z', offsetMin: null });
    const subs = records.filter((r) => r.type === 'task' && r.parentId === 'id1');
    expect(subs).toHaveLength(1);
  });
});

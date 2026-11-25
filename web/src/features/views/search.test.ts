import { describe, expect, it } from 'vitest';
import type { Task } from '../../core';
import { indexTasks } from '../../core/views';
import { searchTasks } from './ListPages';

const T0 = '2026-01-01T00:00:00.000Z';
const DONE = '2026-11-01T00:00:00.000Z';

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

// Dieselben Fälle wie android/app/src/test/.../domain/SearchTest.kt (Vorgaben für AP22).
const tasks = [
  task('a', { title: 'Brot a', sortOrder: 3 }),
  task('b', { title: 'Brot b', sortOrder: 1, priority: 1, deadlineDate: '2026-12-01' }),
  task('c', { title: 'Brot c', sortOrder: 0, completedAt: DONE }),
  task('d', { title: 'Brot d', sortOrder: 2, completedAt: DONE, priority: 1 }),
  task('sub', { title: 'Brot sub', sortOrder: 5, parentId: 'a' }),
  task('hidden', { title: 'Brot hidden', sortOrder: -1, parentId: 'c' }),
  task('gone', { title: 'Brot gone', deleted: true }),
  task('orphan', { title: 'Brot orphan', parentId: 'nope' }),
  task('delParent', { title: 'Brot parent', completedAt: DONE, deleted: true }),
  task('underDeleted', { title: 'Brot under', parentId: 'delParent' }),
  task('other', { title: 'Milch' }),
];
const all = indexTasks(tasks);
const ids = (list: Task[]) => list.map((t) => t.id);

describe('searchTasks', () => {
  it('ohne Erledigte nur sichtbare Aufgaben, nach sortOrder und id', () => {
    expect(ids(searchTasks(tasks, 'brot', false, all))).toEqual(['b', 'a', 'sub']);
  });

  it('mit Erledigten folgen die übrigen Treffer den offenen', () => {
    expect(ids(searchTasks(tasks, 'BROT', true, all))).toEqual(['b', 'a', 'sub', 'hidden', 'c', 'd']);
  });

  it('die gewählte Sortierung gilt in beiden Teilen', () => {
    expect(ids(searchTasks(tasks, 'brot', false, all, 'priority'))).toEqual(['b', 'a', 'sub']);
    expect(ids(searchTasks(tasks, 'brot', true, all, 'priority'))).toEqual(['b', 'a', 'sub', 'd', 'hidden', 'c']);
  });

  it('die Liste ohne Erledigte ist der Anfang der Liste mit Erledigten', () => {
    const without = ids(searchTasks(tasks, 'brot', false, all, 'deadline'));
    const withDone = ids(searchTasks(tasks, 'brot', true, all, 'deadline'));
    expect(withDone.slice(0, without.length)).toEqual(without);
  });

  it('leere Suche findet nichts, auch mit Erledigten', () => {
    expect(searchTasks(tasks, '   ', true, all)).toEqual([]);
    expect(searchTasks(tasks, 'gibtsnicht', true, all)).toEqual([]);
  });
});

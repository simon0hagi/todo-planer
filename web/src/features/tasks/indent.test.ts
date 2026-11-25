import { describe, expect, it } from 'vitest';
import type { DataSnapshot, Task } from '../../core';
import { task } from '../planner/logic/fixtures';
import { canIndent, dragLevel, INDENT_PX, makeMainTaskChanges, makeSubtaskChanges, parentCandidates, parentFor } from './indent';

const snap = (tasks: Task[]): DataSnapshot =>
  ({ tasks, projects: [], sections: [], labels: [], reminders: [], timeBlocks: [], filters: [], templates: [], settings: [] }) as unknown as DataSnapshot;

describe('W14: Ebene beim Ziehen', () => {
  it('rechts ab 32 px wird Unteraufgabe, links ab 32 px Hauptaufgabe', () => {
    expect(INDENT_PX).toBe(32);
    expect(dragLevel(31, false, true)).toBe('same');
    expect(dragLevel(32, false, true)).toBe('child');
    expect(dragLevel(80, false, false)).toBe('same');
    expect(dragLevel(-32, true, false)).toBe('main');
    expect(dragLevel(-31, true, false)).toBe('same');
    expect(dragLevel(50, true, false)).toBe('same');
  });

  it('Aufgaben mit eigenen Unteraufgaben lassen sich nicht einrücken', () => {
    const data = snap([task('a'), task('b'), task('s', { parentId: 'b' })]);
    expect(canIndent(data, 'a')).toBe(true);
    expect(canIndent(data, 'b')).toBe(false);
    expect(canIndent(data, 's')).toBe(false);
    expect(parentCandidates(data, 'b')).toEqual([]);
  });

  it('Elternaufgabe: die Zeile darüber bzw. deren Elternaufgabe', () => {
    const data = snap([task('a'), task('s', { parentId: 'a' })]);
    expect(parentFor(data, 'a')?.id).toBe('a');
    expect(parentFor(data, 's')?.id).toBe('a');
  });
});

describe('W14: Änderungen', () => {
  it('Einrücken übernimmt Projekt und Abschnitt der Elternaufgabe und kommt ans Ende ihrer Unteraufgaben', () => {
    const data = snap([
      task('p', { projectId: 'P', sectionId: 'S', sortOrder: 1 }),
      task('c', { projectId: 'P', sectionId: 'S', parentId: 'p', sortOrder: 5 }),
      task('x', { projectId: 'P', sectionId: 'T', sortOrder: 3, deadlineDate: '2026-12-01' }),
    ]);
    const [moved] = makeSubtaskChanges(data, 'x', 'p');
    expect(moved).toMatchObject({ id: 'x', parentId: 'p', projectId: 'P', sectionId: 'S', sortOrder: 5 + 1024, deadlineDate: '2026-12-01' });
  });

  it('nicht erlaubt: eigene Unteraufgaben, Unteraufgabe als Eltern, sich selbst', () => {
    const data = snap([task('a'), task('b'), task('s', { parentId: 'b' })]);
    expect(makeSubtaskChanges(data, 'b', 'a')).toEqual([]);
    expect(makeSubtaskChanges(data, 'a', 's')).toEqual([]);
    expect(makeSubtaskChanges(data, 'a', 'a')).toEqual([]);
  });

  it('Ausrücken: direkt hinter der bisherigen Elternaufgabe, Projekt und Abschnitt bleiben', () => {
    const data = snap([
      task('p', { projectId: 'P', sectionId: 'S', sortOrder: 1 }),
      task('q', { projectId: 'P', sectionId: 'S', sortOrder: 3 }),
      task('s', { projectId: 'P', sectionId: 'S', parentId: 'p', sortOrder: 10 }),
    ]);
    expect(makeMainTaskChanges(data, 's')).toEqual([{ ...data.tasks[2], parentId: null, sortOrder: 2 }]);
    expect(makeMainTaskChanges(data, 'p')).toEqual([]);
  });

  it('Ausrücken ohne Platz nummeriert neu', () => {
    const data = snap([
      task('p', { sortOrder: 1 }),
      task('q', { sortOrder: 1 + 1e-12 }),
      task('s', { parentId: 'p', sortOrder: 1 }),
    ]);
    const orders = Object.fromEntries(makeMainTaskChanges(data, 's').map((t) => [t.id, t.sortOrder]));
    expect(orders).toEqual({ p: 1024, s: 2048, q: 3072 });
  });

  it('„Unteraufgabe von …“: offene Hauptaufgaben desselben Ordners', () => {
    const data = snap([
      task('x', { projectId: 'P', sortOrder: 1 }),
      task('b', { projectId: 'P', sortOrder: 3 }),
      task('a', { projectId: 'P', sortOrder: 2 }),
      task('done', { projectId: 'P', completedAt: '2026-11-01T00:00:00.000Z' }),
      task('other', { projectId: 'Q' }),
      task('inbox', {}),
      task('sub', { projectId: 'P', parentId: 'a' }),
    ]);
    expect(parentCandidates(data, 'x').map((t) => t.id)).toEqual(['a', 'b']);
  });
});

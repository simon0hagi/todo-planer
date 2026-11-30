import { describe, expect, it } from 'vitest';
import type { DataSnapshot, Task } from '../../core';
import { task } from '../planner/logic/fixtures';
import { duplicateChanges } from './duplicate';

const NOW = '2026-11-25T10:00:00.000Z';
const snap = (tasks: Task[]): DataSnapshot =>
  ({ tasks, projects: [], sections: [], labels: [], reminders: [], timeBlocks: [], filters: [], templates: [], settings: [] }) as unknown as DataSnapshot;
const ids = () => {
  let n = 0;
  return () => `n${++n}`;
};

describe('duplicateChanges (W9)', () => {
  it('liefert die id der Kopie und legt sie zwischen Original und Nachbarn', () => {
    const result = duplicateChanges(snap([task('a', { sortOrder: 1 }), task('b', { sortOrder: 2 })]), 'a', NOW, ids());
    expect(result?.copyId).toBe('n1');
    const copy = result?.changes.find((r) => r.id === 'n1') as Task;
    expect(copy.sortOrder).toBe(1.5);
    expect(result?.changes).toHaveLength(1);
  });

  it('nummeriert die Gruppe neu, wenn kein Platz mehr ist', () => {
    const tiny = 1 + 1e-12;
    const result = duplicateChanges(
      snap([task('a', { sortOrder: 1 }), task('b', { sortOrder: tiny }), task('c', { sortOrder: 5 })]),
      'a',
      NOW,
      ids(),
    );
    const byId = new Map((result?.changes as Task[]).map((t) => [t.id, t.sortOrder] as const));
    // Reihenfolge danach: a, Kopie, b, c – neu durchnummeriert (LOGIC.md 6)
    expect(Object.fromEntries(byId)).toEqual({ a: 1024, n1: 2048, b: 3072, c: 4096 });
    expect(result?.copyId).toBe('n1');
  });

  it('unbekannte oder gelöschte Aufgabe: nichts', () => {
    expect(duplicateChanges(snap([task('a', { deleted: true })]), 'a', NOW, ids())).toBeNull();
    expect(duplicateChanges(snap([]), 'x', NOW, ids())).toBeNull();
  });
});

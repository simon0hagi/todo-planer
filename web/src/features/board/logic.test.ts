/** Board-Logik: Spalten, Verschieben (Abschnitt, Reihenfolge, Unteraufgaben), Ziel unter dem Zeiger. */
import { describe, expect, it } from 'vitest';
import type { DataSnapshot, Section, Task } from '../../core';
import { buildTaskIndex } from '../tasks/taskIndex';
import { project, snapshot, T0, task } from '../planner/logic/fixtures';
import { buildBoard, isNoOp, moveCardChanges, moveMessage, stepTarget, targetAt, type BoardColumn } from './logic';

function section(id: string, sortOrder: number, patch: Partial<Section> = {}): Section {
  return { type: 'section', id, createdAt: T0, updatedAt: T0, deleted: false, projectId: 'P', name: `Abschnitt ${id}`, sortOrder, ...patch };
}

function data(tasks: Task[], sections: Section[] = [section('A', 1024), section('B', 2048)]): DataSnapshot {
  return snapshot({ projects: [project('P')], sections, tasks });
}

function board(d: DataSnapshot, showEmptyUnsectioned = false): BoardColumn[] {
  return buildBoard(d, buildTaskIndex(d), 'P', { showEmptyUnsectioned });
}

const ids = (c: BoardColumn | undefined) => c?.tasks.map((t) => t.id);

describe('buildBoard', () => {
  it('orders columns by section sortOrder and cards by sortOrder, id; only open top-level tasks', () => {
    const d = data(
      [
        task('a2', { projectId: 'P', sectionId: 'A', sortOrder: 2048 }),
        task('a1', { projectId: 'P', sectionId: 'A', sortOrder: 1024 }),
        task('a0', { projectId: 'P', sectionId: 'A', sortOrder: 1024 }),
        task('done', { projectId: 'P', sectionId: 'A', completedAt: T0 }),
        task('sub', { projectId: 'P', sectionId: 'A', parentId: 'a1' }),
        task('gone', { projectId: 'P', sectionId: 'B', deleted: true }),
        task('other', { projectId: 'Q', sectionId: 'B' }),
      ],
      [section('B', 1024), section('A', 512)],
    );
    const cols = board(d);
    expect(cols.map((c) => c.sectionId)).toEqual(['A', 'B']);
    expect(cols.map((c) => c.name)).toEqual(['Abschnitt A', 'Abschnitt B']);
    expect(ids(cols[0])).toEqual(['a0', 'a1', 'a2']);
    expect(ids(cols[1])).toEqual([]);
  });

  it('shows „Ohne Abschnitt“ first only with tasks, without sections or while dragging', () => {
    const withTask = board(data([task('x', { projectId: 'P' }), task('y', { projectId: 'P', sectionId: 'unknown' })]));
    expect(withTask.map((c) => c.name)).toEqual(['Ohne Abschnitt', 'Abschnitt A', 'Abschnitt B']);
    // Unbekannter Abschnitt zählt als „ohne Abschnitt“ (wie projectView).
    expect(ids(withTask[0])).toEqual(['x', 'y']);
    expect(board(data([])).map((c) => c.sectionId)).toEqual(['A', 'B']);
    expect(board(data([]), true).map((c) => c.sectionId)).toEqual([null, 'A', 'B']);
    expect(board(data([], [])).map((c) => c.sectionId)).toEqual([null]);
  });
});

describe('moveCardChanges', () => {
  const base = () =>
    data([
      task('u1', { projectId: 'P', sortOrder: 1024 }),
      task('a1', { projectId: 'P', sectionId: 'A', sortOrder: 1024 }),
      task('a2', { projectId: 'P', sectionId: 'A', sortOrder: 2048 }),
      task('a3', { projectId: 'P', sectionId: 'A', sortOrder: 3072 }),
      task('b1', { projectId: 'P', sectionId: 'B', sortOrder: 1024 }),
      task('b2', { projectId: 'P', sectionId: 'B', sortOrder: 2048 }),
      task('s1', { projectId: 'P', sectionId: 'A', parentId: 'a1', sortOrder: 1024 }),
      task('s2', { projectId: 'P', sectionId: 'A', parentId: 'a1', sortOrder: 2048, completedAt: T0 }),
      task('s3', { projectId: 'P', sectionId: 'A', parentId: 'a1', deleted: true }),
    ]);

  it('reorders within a column like the list (only the moved card)', () => {
    const d = base();
    const changes = moveCardChanges(d, board(d, true), 'a3', { sectionId: 'A', index: 0 });
    expect(changes).toEqual([expect.objectContaining({ id: 'a3', sectionId: 'A', sortOrder: 0 })]);
  });

  it('moves into another column between neighbours; open and completed subtasks follow', () => {
    const d = base();
    const changes = moveCardChanges(d, board(d, true), 'a1', { sectionId: 'B', index: 1 });
    expect(changes.map((t) => [t.id, t.sectionId, t.sortOrder])).toEqual([
      ['a1', 'B', 1536],
      ['s1', 'B', 1024],
      ['s2', 'B', 2048],
    ]);
  });

  it('moves to the start, the end and into „Ohne Abschnitt“', () => {
    const d = base();
    const cols = board(d, true);
    expect(moveCardChanges(d, cols, 'b2', { sectionId: 'A', index: 0 })[0]).toMatchObject({ sectionId: 'A', sortOrder: 0 });
    expect(moveCardChanges(d, cols, 'b2', { sectionId: 'A', index: 'end' })[0]).toMatchObject({ sectionId: 'A', sortOrder: 4096 });
    expect(moveCardChanges(d, cols, 'a2', { sectionId: null, index: 'end' })[0]).toMatchObject({ sectionId: null, sortOrder: 2048 });
    // In eine leere Spalte: sortOrderBetween(keiner, keiner) = 1024.
    const empty = data([task('a1', { projectId: 'P', sectionId: 'A', sortOrder: 7 })]);
    expect(moveCardChanges(empty, board(empty, true), 'a1', { sectionId: 'B', index: 0 })[0]).toMatchObject({ sectionId: 'B', sortOrder: 1024 });
  });

  it('renumbers the target column when the gap is too small', () => {
    const d = data([
      task('a1', { projectId: 'P', sectionId: 'A', sortOrder: 1 }),
      task('b1', { projectId: 'P', sectionId: 'B', sortOrder: 1 }),
      task('b2', { projectId: 'P', sectionId: 'B', sortOrder: 1.0000000001 }),
    ]);
    const changes = moveCardChanges(d, board(d), 'a1', { sectionId: 'B', index: 1 });
    expect(changes.map((t) => [t.id, t.sectionId, t.sortOrder])).toEqual([
      ['b1', 'B', 1024],
      ['a1', 'B', 2048],
      ['b2', 'B', 3072],
    ]);
  });

  it('nothing for unknown cards, unknown columns or no change', () => {
    const d = base();
    const cols = board(d, true);
    expect(moveCardChanges(d, cols, 'nope', { sectionId: 'A', index: 0 })).toEqual([]);
    expect(moveCardChanges(d, cols, 'a1', { sectionId: 'Z', index: 0 })).toEqual([]);
    expect(moveCardChanges(d, cols, 'a1', { sectionId: 'A', index: 0 })).toEqual([]);
    expect(isNoOp(cols, 'a1', { sectionId: 'A', index: 0 })).toBe(true);
    expect(isNoOp(cols, 'a3', { sectionId: 'A', index: 'end' })).toBe(true);
    expect(isNoOp(cols, 'a1', { sectionId: 'B', index: 0 })).toBe(false);
  });
});

describe('stepTarget and moveMessage', () => {
  const d = data([
    task('a1', { projectId: 'P', sectionId: 'A', sortOrder: 1 }),
    task('a2', { projectId: 'P', sectionId: 'A', sortOrder: 2 }),
    task('b1', { projectId: 'P', sectionId: 'B', sortOrder: 1 }),
  ]);
  const cols = board(d, true);

  it('steps up and down within the column, not past the edges', () => {
    expect(stepTarget(cols, 'a1', 1)).toEqual({ sectionId: 'A', index: 1 });
    expect(stepTarget(cols, 'a2', -1)).toEqual({ sectionId: 'A', index: 0 });
    expect(stepTarget(cols, 'a1', -1)).toBeNull();
    expect(stepTarget(cols, 'b1', 1)).toBeNull();
  });

  it('describes the new place', () => {
    expect(moveMessage(cols, 'a1', { sectionId: 'B', index: 0 })).toBe('Verschoben nach „Abschnitt B“, Platz 1 von 2');
    expect(moveMessage(cols, 'a1', { sectionId: 'B', index: 'end' })).toBe('Verschoben nach „Abschnitt B“, Platz 2 von 2');
    expect(moveMessage(cols, 'a1', { sectionId: 'A', index: 1 })).toBe('Verschoben, Platz 2 von 2');
    expect(moveMessage(cols, 'b1', { sectionId: null, index: 'end' })).toBe('Verschoben nach „Ohne Abschnitt“, Platz 1 von 1');
  });
});

describe('targetAt', () => {
  const rect = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom });
  const geometry = [
    { sectionId: null, rect: rect(0, 0, 280, 500), cards: [] },
    {
      sectionId: 'A',
      rect: rect(300, 0, 580, 500),
      cards: [
        { id: 'a1', rect: rect(300, 50, 580, 100) },
        { id: 'a2', rect: rect(300, 110, 580, 160) },
        { id: 'a3', rect: rect(300, 170, 580, 220) },
      ],
    },
  ];

  it('picks the nearest column horizontally and counts card centres above the pointer', () => {
    expect(targetAt(geometry, { x: 10, y: 300 }, 'a1')).toEqual({ sectionId: null, index: 0 });
    expect(targetAt(geometry, { x: 400, y: 10 }, 'a1')).toEqual({ sectionId: 'A', index: 0 });
    expect(targetAt(geometry, { x: 400, y: 140 }, 'x')).toEqual({ sectionId: 'A', index: 2 });
    // Die gezogene Karte zählt nicht mit.
    expect(targetAt(geometry, { x: 400, y: 140 }, 'a1')).toEqual({ sectionId: 'A', index: 1 });
    expect(targetAt(geometry, { x: 295, y: 400 }, 'a1')).toEqual({ sectionId: 'A', index: 2 });
    expect(targetAt(geometry, { x: 2000, y: 400 }, 'x')).toEqual({ sectionId: 'A', index: 3 });
    expect(targetAt([], { x: 0, y: 0 }, 'x')).toBeNull();
  });
});

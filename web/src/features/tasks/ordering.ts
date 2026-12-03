/** Umsortieren (S9) und Sortierung als Ansichtsoption. */
import { needsRenumber, renumber, sortOrderBetween, type Id, type Task } from '../../core';

/**
 * Änderungen, wenn `movedId` innerhalb von `list` (in Anzeige-Reihenfolge) an die Stelle
 * `toIndex` der Liste **ohne** das verschobene Element rückt. Ist der Abstand zwischen den neuen
 * Nachbarn zu klein, wird die ganze Liste neu nummeriert (LOGIC.md Abschnitt 6).
 */
export function reorderChanges(list: readonly Task[], movedId: Id, toIndex: number): Task[] {
  const from = list.findIndex((t) => t.id === movedId);
  if (from === -1) return [];
  const moved = list[from] as Task;
  const rest = list.filter((t) => t.id !== movedId);
  const index = Math.max(0, Math.min(rest.length, toIndex));
  if (index === from) return [];
  const before = index > 0 ? (rest[index - 1] as Task).sortOrder : null;
  const after = index < rest.length ? (rest[index] as Task).sortOrder : null;

  if (needsRenumber(before, after)) {
    const ordered = [...rest.slice(0, index), moved, ...rest.slice(index)];
    const values = renumber(ordered.length);
    return ordered
      .map((t, i) => ({ ...t, sortOrder: values[i] as number }))
      .filter((t, i) => t.sortOrder !== (ordered[i] as Task).sortOrder);
  }
  return [{ ...moved, sortOrder: sortOrderBetween(before, after) }];
}

/** `sortOrder` für ein neues Element am Ende einer Liste. */
export function sortOrderAtEnd(siblings: readonly { sortOrder: number }[]): number {
  if (siblings.length === 0) return sortOrderBetween(null, null);
  return sortOrderBetween(Math.max(...siblings.map((s) => s.sortOrder)), null);
}

export type SortMode = 'manual' | 'priority' | 'deadline';

/** Sort modes in menu order; their labels are in the i18n catalogs (`sort`). */
export const SORT_MODES: readonly SortMode[] = ['manual', 'priority', 'deadline'];

function deadlineKey(t: Task): string {
  // Ohne Deadline zuletzt; ohne Uhrzeit nach den Uhrzeiten desselben Tages.
  if (t.deadlineDate === null) return '￿';
  return `${t.deadlineDate} ${t.deadlineTime ?? '99:99'}`;
}

function cmp(a: string | number, b: string | number): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** `sortOrder`, dann `id` – die Reihenfolge der Ansichten ohne gewählte Sortierung. */
export function bySortOrderId(a: Task, b: Task): number {
  return cmp(a.sortOrder, b.sortOrder) || cmp(a.id, b.id);
}

/** Sortiert eine Kopie; `manual` behält die übergebene Reihenfolge. */
export function sortTasks(tasks: readonly Task[], mode: SortMode): Task[] {
  const list = [...tasks];
  if (mode === 'priority') {
    list.sort((a, b) => cmp(a.priority, b.priority) || cmp(deadlineKey(a), deadlineKey(b)) || cmp(a.sortOrder, b.sortOrder) || cmp(a.id, b.id));
  } else if (mode === 'deadline') {
    list.sort((a, b) => cmp(deadlineKey(a), deadlineKey(b)) || cmp(a.priority, b.priority) || cmp(a.sortOrder, b.sortOrder) || cmp(a.id, b.id));
  }
  return list;
}

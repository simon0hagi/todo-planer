/**
 * Zur Unteraufgabe bzw. Hauptaufgabe machen (AP27, W14) – reine Funktionen.
 *
 * Nur eine Ebene (DATENMODELL): Eine Aufgabe mit eigenen Unteraufgaben lässt sich nicht einrücken,
 * Elternaufgabe kann nur eine Hauptaufgabe sein. Beim Einrücken übernimmt die Aufgabe `projectId`
 * und `sectionId` der neuen Elternaufgabe und kommt ans Ende ihrer Unteraufgaben; beim Ausrücken
 * bleiben Projekt und Abschnitt, sie steht direkt hinter der bisherigen Elternaufgabe (LOGIC.md 6).
 */
import { needsRenumber, renumber, sortOrderBetween, type DataSnapshot, type Id, type Task } from '../../core';

/** So weit (px) muss man über die Startposition hinaus nach rechts bzw. links ziehen. */
export const INDENT_PX = 32;

export type DragLevel = 'same' | 'child' | 'main';

const byOrder = (a: Task, b: Task): number => a.sortOrder - b.sortOrder || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

const live = (data: DataSnapshot, id: Id | null): Task | undefined =>
  id === null ? undefined : data.tasks.find((t) => t.id === id && !t.deleted);

function hasChildren(data: DataSnapshot, id: Id): boolean {
  return data.tasks.some((t) => !t.deleted && t.parentId === id);
}

/** Ebene beim Ziehen aus der waagerechten Verschiebung `dx` (px). */
export function dragLevel(dx: number, isSubtask: boolean, canIndent: boolean): DragLevel {
  if (!isSubtask && canIndent && dx >= INDENT_PX) return 'child';
  if (isSubtask && dx <= -INDENT_PX) return 'main';
  return 'same';
}

/** Darf `id` eingerückt werden? Nur Hauptaufgaben ohne eigene (nicht gelöschte) Unteraufgaben. */
export function canIndent(data: DataSnapshot, id: Id): boolean {
  const task = live(data, id);
  return task !== undefined && task.parentId === null && !hasChildren(data, id);
}

/**
 * Mögliche Elternaufgaben für „Unteraufgabe von …“: offene Hauptaufgaben desselben Ordners
 * (gleiches Projekt bzw. Eingang), ohne die Aufgabe selbst, nach Reihenfolge. Leer, wenn die
 * Aufgabe nicht eingerückt werden darf.
 */
export function parentCandidates(data: DataSnapshot, id: Id): Task[] {
  const task = live(data, id);
  if (task === undefined || !canIndent(data, id)) return [];
  return data.tasks
    .filter((t) => !t.deleted && t.id !== id && t.parentId === null && t.completedAt === null && t.projectId === task.projectId)
    .sort(byOrder);
}

/** Elternaufgabe für das Einrücken unter `aboveId` (Zeile direkt über der Linie). */
export function parentFor(data: DataSnapshot, aboveId: Id): Task | undefined {
  const above = live(data, aboveId);
  if (above === undefined) return undefined;
  return above.parentId === null ? above : live(data, above.parentId);
}

/** Änderungen: `id` wird letzte Unteraufgabe von `parentId`; leer, wenn nicht erlaubt. */
export function makeSubtaskChanges(data: DataSnapshot, id: Id, parentId: Id): Task[] {
  const task = live(data, id);
  const parent = live(data, parentId);
  if (task === undefined || parent === undefined || parent.id === id || parent.parentId !== null) return [];
  if (!canIndent(data, id)) return [];
  const last = data.tasks.filter((t) => !t.deleted && t.parentId === parent.id).sort(byOrder).at(-1);
  return [
    {
      ...task,
      parentId: parent.id,
      projectId: parent.projectId,
      sectionId: parent.sectionId,
      sortOrder: sortOrderBetween(last?.sortOrder ?? null, null),
    },
  ];
}

/** Änderungen: Unteraufgabe `id` wird Hauptaufgabe direkt hinter ihrer bisherigen Elternaufgabe. */
export function makeMainTaskChanges(data: DataSnapshot, id: Id): Task[] {
  const task = live(data, id);
  if (task === undefined || task.parentId === null) return [];
  const parent = live(data, task.parentId);
  const group = data.tasks
    .filter((t) => !t.deleted && t.id !== id && t.parentId === null && t.projectId === task.projectId && t.sectionId === task.sectionId)
    .sort(byOrder);
  const at = parent ? group.findIndex((t) => t.id === parent.id) : group.length - 1;
  const before = group[at];
  const after = group[at + 1];
  const moved: Task = { ...task, parentId: null };
  if (!needsRenumber(before?.sortOrder ?? null, after?.sortOrder ?? null)) {
    return [{ ...moved, sortOrder: sortOrderBetween(before?.sortOrder ?? null, after?.sortOrder ?? null) }];
  }
  const ordered = [...group.slice(0, at + 1), moved, ...group.slice(at + 1)];
  const values = renumber(ordered.length);
  return ordered
    .map((t, i) => ({ ...t, sortOrder: values[i] as number }))
    .filter((t, i) => t.id === id || t.sortOrder !== (ordered[i] as Task).sortOrder);
}

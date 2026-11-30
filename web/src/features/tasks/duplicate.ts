/**
 * Kopie einer Aufgabe für die Oberfläche (AP27, W9): `duplicateTask` aus dem Kern, dazu die id der
 * Kopie und – falls zwischen Original und Nachbar kein Platz mehr ist – die Neunummerierung der
 * Gruppe (LOGIC.md 6). Alles in einem Schreibvorgang, also ein Rückgängig-Schritt.
 */
import { duplicateTask, needsRenumber, renumber, type AppRecord, type DataSnapshot, type Id, type Instant, type Task } from '../../core';

export interface Duplicate {
  copyId: Id;
  changes: AppRecord[];
}

/** Gleiche Gruppe wie in `duplicateTask`. */
function sameGroup(a: Task, b: Task): boolean {
  if (a.parentId !== null || b.parentId !== null) return a.parentId === b.parentId;
  return a.projectId === b.projectId && a.sectionId === b.sectionId;
}

const byOrder = (a: Task, b: Task): number => a.sortOrder - b.sortOrder || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function duplicateChanges(data: DataSnapshot, id: Id, now: Instant, newId: () => string): Duplicate | null {
  let copyId: Id | null = null;
  const changes = duplicateTask(data, id, now, () => {
    const next = newId();
    copyId ??= next;
    return next;
  });
  if (copyId === null || changes.length === 0) return null;
  const original = data.tasks.find((t) => t.id === id && !t.deleted) as Task;
  const group = data.tasks.filter((t) => !t.deleted && sameGroup(t, original)).sort(byOrder);
  const at = group.findIndex((t) => t.id === id);
  const next = group[at + 1];
  if (!needsRenumber(original.sortOrder, next?.sortOrder ?? null)) return { copyId, changes };

  // Kein Platz mehr: Gruppe mit der Kopie hinter dem Original neu nummerieren.
  const copy = changes.find((r) => r.id === copyId) as Task;
  const ordered = [...group.slice(0, at + 1), copy, ...group.slice(at + 1)];
  const values = renumber(ordered.length);
  const byId = new Map<Id, AppRecord>(changes.map((r) => [r.id, r]));
  ordered.forEach((t, i) => {
    const value = values[i] as number;
    if (t.id === copyId) byId.set(t.id, { ...copy, sortOrder: value });
    else if (t.sortOrder !== value) byId.set(t.id, { ...t, sortOrder: value, updatedAt: now });
  });
  return { copyId, changes: [...byId.values()] };
}

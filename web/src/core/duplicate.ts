/** Kopie einer Aufgabe – LOGIC.md Abschnitt 17 (W9, AP27). */
import type { AppRecord, DataSnapshot, Id, Instant, Reminder, Task } from './model';
import { sortChanges } from './mutations';
import { compareNumber, compareText, sortOrderBetween } from './order';

const byOrder = (a: Task, b: Task): number => compareNumber(a.sortOrder, b.sortOrder) || compareText(a.id, b.id);

/** Gleiche Gruppe wie in `projectView`: gleiche `parentId`, ohne Elternaufgabe gleiches Projekt und gleicher Abschnitt. */
function sameGroup(a: Task, b: Task): boolean {
  if (a.parentId !== null || b.parentId !== null) return a.parentId === b.parentId;
  return a.projectId === b.projectId && a.sectionId === b.sectionId;
}

/** Entfernt Lösch-Spuren, die eine Kopie nicht erben soll. */
function fresh<T extends AppRecord>(record: T, id: Id, now: Instant): T {
  const copy = { ...record, id, createdAt: now, updatedAt: now, deleted: false } as T & { deletedWith?: Id };
  delete copy.deletedWith;
  return copy;
}

/**
 * Legt eine Kopie der Aufgabe `id` samt offener Kopien ihrer nicht gelöschten Unteraufgaben und
 * Erinnerungen an. Zeitblöcke und Verlaufseinträge werden nicht kopiert. Unbekannte oder gelöschte
 * `id` → leere Liste. Ergebnis sortiert nach `type`, dann `id`.
 *
 * Die `sortOrder` der Kopie liegt zwischen Original und nächstem Nachbarn derselben Gruppe; meldet
 * `needsRenumber` für dieses Paar, nummeriert der Aufrufer die Gruppe neu (LOGIC.md 6).
 */
export function duplicateTask(data: DataSnapshot, id: Id, now: Instant, newId: () => string): AppRecord[] {
  const original = data.tasks.find((t) => t.id === id && !t.deleted);
  if (original === undefined) return [];

  const next = data.tasks
    .filter((t) => !t.deleted && t.id !== original.id && sameGroup(t, original) && t.sortOrder > original.sortOrder)
    .sort(byOrder)[0];
  const copyId = newId();
  const copy: Task = {
    ...fresh(original, copyId, now),
    completedAt: null,
    sortOrder: sortOrderBetween(original.sortOrder, next?.sortOrder ?? null),
  };

  const children =
    original.parentId === null
      ? data.tasks.filter((t) => !t.deleted && t.parentId === original.id).sort(byOrder)
      : [];
  const childCopies: [Task, Task][] = children.map((child) => [
    child,
    {
      ...fresh(child, newId(), now),
      parentId: copyId,
      projectId: copy.projectId,
      sectionId: copy.sectionId,
      completedAt: null,
    },
  ]);

  const reminders: Reminder[] = [];
  const copyReminders = (from: Id, to: Id): void => {
    const own = data.reminders.filter((r) => !r.deleted && r.taskId === from).sort((a, b) => compareText(a.id, b.id));
    for (const r of own) reminders.push({ ...fresh(r, newId(), now), taskId: to });
  };
  copyReminders(original.id, copyId);
  for (const [child, childCopy] of childCopies) copyReminders(child.id, childCopy.id);

  return sortChanges<AppRecord>([copy, ...childCopies.map(([, c]) => c), ...reminders]);
}

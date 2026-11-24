/**
 * Erledigen, Wiederöffnen, Löschen mit Folgen – LOGIK.md Abschnitte 2 und 5.
 *
 * Alle Funktionen liefern nur die **geänderten** Datensätze in ihrer neuen Fassung, sortiert nach
 * `type`, dann `id` (Textvergleich nach Codeeinheiten). `updatedAt` setzen sie laut Vertrag nicht:
 * Geänderte Datensätze behalten ihr bisheriges `updatedAt` (die Datenhaltung setzt es beim
 * Speichern); neue Datensätze bekommen `updatedAt = createdAt = jetzt`.
 */
import type { AppRecord, Completion, DataSnapshot, Id, Instant, Task } from './model';
import { compareText } from './order';
import { nextOccurrence } from './recurrence';
import { addDays, localDate, toEpochDay } from './time';

export function sortChanges<T extends AppRecord>(records: T[]): T[] {
  return records.sort((a, b) => compareText(a.type, b.type) || compareText(a.id, b.id));
}

/**
 * Hakt eine Aufgabe ab.
 *
 * - Ist die Aufgabe schon erledigt oder gelöscht, ändert sich nichts (leere Liste; LOGIK.md 9).
 * - Ohne Wiederholung: `completedAt = now` bei der Aufgabe und allen offenen Unteraufgaben.
 * - Mit Wiederholung (und `deadlineDate`): neue Deadline nach `nextOccurrence` mit
 *   C = lokales Datum von `now` in `zone`; `completedAt` bleibt bzw. wird `null`; erledigte
 *   Unteraufgaben werden wieder geöffnet; dazu ein neuer `completion`-Datensatz mit der bisherigen
 *   Deadline (id von `newId`, `createdAt = updatedAt = now`). Ein gesetztes `startDate` rückt um
 *   denselben Abstand in Tagen wie die Deadline (LOGIK.md 16); ohne Wiederholung bleibt es.
 * - Wiederholung ohne `deadlineDate` (laut Datenmodell unzulässig) zählt als „ohne Wiederholung“.
 * - Unteraufgabe (`parentId` gesetzt): `subtasks` wird nicht beachtet.
 *
 * `subtasks` darf beliebige Aufgaben enthalten; berücksichtigt werden nur nicht gelöschte mit
 * `parentId === task.id`.
 */
export function completeTask(
  task: Task,
  subtasks: readonly Task[],
  now: Instant,
  zone: string,
  newId: () => string,
): AppRecord[] {
  // LOGIK.md 9: schon erledigte oder gelöschte Aufgabe → keine Änderung.
  if (task.deleted || task.completedAt !== null) return [];
  const children = task.parentId === null ? subtasks.filter((s) => s.parentId === task.id && !s.deleted) : [];

  if (task.recurrence !== null && task.deadlineDate !== null) {
    const next = nextOccurrence(task.recurrence, task.deadlineDate, localDate(now, zone));
    const completion: Completion = {
      type: 'completion',
      id: newId(),
      createdAt: now,
      updatedAt: now,
      deleted: false,
      taskId: task.id,
      completedAt: now,
      deadlineDate: task.deadlineDate,
    };
    // LOGIK.md 16: Der Start rückt um denselben Abstand wie die Deadline.
    const startDate =
      task.startDate === null ? null : addDays(task.startDate, toEpochDay(next) - toEpochDay(task.deadlineDate));
    const changes: AppRecord[] = [{ ...task, deadlineDate: next, startDate, completedAt: null }, completion];
    for (const s of children) if (s.completedAt !== null) changes.push({ ...s, completedAt: null });
    return sortChanges(changes);
  }

  const changes: AppRecord[] = [{ ...task, completedAt: now }];
  for (const s of children) if (s.completedAt === null) changes.push({ ...s, completedAt: now });
  return sortChanges(changes);
}

/** Öffnet nur die Aufgabe selbst wieder; ist sie schon offen, ändert sich nichts. */
export function reopenTask(task: Task): AppRecord[] {
  return task.completedAt === null ? [] : [{ ...task, completedAt: null }];
}

/**
 * Löschen mit Folgen (DATENMODELL.md „Löschen mit Folgen“):
 *
 * | gelöscht wird | Folgen |
 * |---|---|
 * | Projekt | seine Abschnitte und Aufgaben (mit deren Folgen) |
 * | Abschnitt | seine Aufgaben bekommen `sectionId: null` |
 * | Aufgabe | ihre Unteraufgaben, Erinnerungen, Zeitblöcke (Unteraufgaben mit deren Folgen) |
 * | Label | die id wird aus `labelIds` der Aufgaben entfernt |
 * | alles andere | nur der Datensatz selbst |
 *
 * Jeder gelöschte Datensatz im Ergebnis trägt `deletedWith` = `id` (seit AP20).
 *
 * Schon gelöschte Datensätze werden weder erneut geliefert noch weiter geändert
 * (auch kein `sectionId`/`labelIds`-Aufräumen bei gelöschten Aufgaben). Verlaufseinträge
 * (`completion`) bleiben unberührt. Unbekannte oder schon gelöschte `id` → leere Liste.
 */
export function deleteCascade(data: DataSnapshot, id: Id): AppRecord[] {
  const target = findRecord(data, id);
  if (target === undefined || target.deleted) return [];

  const changed = new Map<string, AppRecord>();
  // Jeder auf `deleted: true` gesetzte Datensatz merkt sich, wessen Löschen ihn mitnahm (LOGIK.md 5, 14).
  const put = (r: AppRecord): void => {
    changed.set(`${r.type}\u0000${r.id}`, r.deleted ? ({ ...r, deletedWith: id } as AppRecord) : r);
  };
  const isChanged = (r: AppRecord): boolean => changed.has(`${r.type}\u0000${r.id}`);

  const deleteTask = (task: Task): void => {
    if (task.deleted || isChanged(task)) return;
    put({ ...task, deleted: true });
    for (const r of data.reminders) if (!r.deleted && r.taskId === task.id) put({ ...r, deleted: true });
    for (const b of data.timeBlocks) if (!b.deleted && b.taskId === task.id) put({ ...b, deleted: true });
    for (const s of data.tasks) if (s.parentId === task.id) deleteTask(s);
  };

  switch (target.type) {
    case 'project':
      put({ ...target, deleted: true });
      for (const s of data.sections) if (!s.deleted && s.projectId === id) put({ ...s, deleted: true });
      for (const t of data.tasks) if (t.projectId === id) deleteTask(t);
      break;

    case 'section':
      put({ ...target, deleted: true });
      for (const t of data.tasks) if (!t.deleted && t.sectionId === id) put({ ...t, sectionId: null });
      break;

    case 'task':
      deleteTask(target);
      break;

    case 'label':
      put({ ...target, deleted: true });
      for (const t of data.tasks) {
        if (!t.deleted && t.labelIds.includes(id)) put({ ...t, labelIds: t.labelIds.filter((l) => l !== id) });
      }
      break;

    default:
      put({ ...target, deleted: true } as AppRecord);
      break;
  }

  return sortChanges([...changed.values()]);
}

/** Sucht einen Datensatz beliebiger Art; bei gleicher id in mehreren Arten gilt die erste Fundstelle. */
export function findRecord(data: DataSnapshot, id: Id): AppRecord | undefined {
  const lists: readonly (readonly AppRecord[])[] = [
    data.projects,
    data.sections,
    data.tasks,
    data.labels,
    data.reminders,
    data.timeBlocks,
    data.completions,
    data.filters,
    data.templates,
    data.settings === null ? [] : [data.settings],
  ];
  for (const list of lists) {
    // Bei doppelter id in einer Liste: bevorzugt die nicht gelöschte Fassung.
    const matches = list.filter((r) => r.id === id);
    const live = matches.find((r) => !r.deleted);
    if (live !== undefined) return live;
    if (matches[0] !== undefined) return matches[0];
  }
  return undefined;
}

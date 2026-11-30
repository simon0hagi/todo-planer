/**
 * Papierkorb (O18) – LOGIC.md Abschnitt 14.
 *
 * Eine **Wurzel** ist eine gelöschte Aufgabe oder ein gelöschtes Projekt, die der Nutzer selbst
 * gelöscht hat; was sie dabei mitnahm, ist ihre **Gruppe**. Seit AP20 erkennt man die Gruppe an
 * `deletedWith`. Ältere Löschungen (ohne `deletedWith`) erkennt man an den Folgen nach
 * „Löschen mit Folgen“ mit genau demselben `updatedAt`. Grabsteine sind ungültig und kommen in
 * `data` nicht vor.
 *
 * Wie die übrigen Funktionen setzen diese hier `updatedAt` nicht (LOGIC.md 7).
 */
import type { AppRecord, DataSnapshot, Id, Instant, Project, RecordRef, Task, TrashEntry } from './model';
import { compareText } from './order';
import { sortChanges } from './mutations';
import { instantToMs } from './time';

/** Gelöschtes bleibt so lange im Papierkorb. */
export const TRASH_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

const sameInstant = (a: Instant, b: Instant): boolean => instantToMs(a) === instantToMs(b);

/** Erste Fundstelle je id; bei doppelter id bevorzugt die nicht gelöschte (wie `deleteCascade`). */
function pick<T extends AppRecord>(list: readonly T[], id: Id): T | undefined {
  let first: T | undefined;
  for (const r of list) {
    if (r.id !== id) continue;
    if (!r.deleted) return r;
    first ??= r;
  }
  return first;
}

/** Die gelöschte Aufgabe bzw. das gelöschte Projekt `id`; sonst `undefined`. */
function deletedRoot(data: DataSnapshot, id: Id): Project | Task | undefined {
  const found = pick(data.projects, id) ?? pick(data.tasks, id);
  return found !== undefined && found.deleted ? found : undefined;
}

/** Alle Listen des Bestands (für „gelöschte Datensätze jeder Art mit `deletedWith` = id“). */
function allRecords(data: DataSnapshot): (readonly AppRecord[])[] {
  return [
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
}

/** Die Datensätze der Gruppe von `id` (unsortiert, jeder höchstens einmal). */
function groupRecords(data: DataSnapshot, id: Id): AppRecord[] {
  const root = deletedRoot(data, id);
  if (root === undefined) return [];

  const found = new Map<string, AppRecord>();
  const add = (r: AppRecord): void => {
    const key = `${r.type}\u0000${r.id}`;
    if (!found.has(key)) found.set(key, r);
  };
  add(root);

  if (root.deletedWith !== undefined) {
    for (const list of allRecords(data)) for (const r of list) if (r.deleted && r.deletedWith === id) add(r);
    return [...found.values()];
  }

  // Altbestand: Folgen, die gelöscht sind, kein `deletedWith` haben und genau dasselbe `updatedAt`.
  const same = (r: AppRecord): boolean =>
    r.deleted && r.deletedWith === undefined && sameInstant(r.updatedAt, root.updatedAt);
  const tasks: Task[] = [];
  if (root.type === 'project') {
    for (const s of data.sections) if (s.projectId === id && same(s)) add(s);
    for (const t of data.tasks) if (t.projectId === id && same(t)) tasks.push(t);
  } else {
    tasks.push(root);
    for (const t of data.tasks) if (t.parentId === id && same(t)) tasks.push(t);
  }
  for (const t of tasks) add(t);
  const taskIds = new Set(tasks.map((t) => t.id));
  for (const r of data.reminders) if (taskIds.has(r.taskId) && same(r)) add(r);
  for (const b of data.timeBlocks) if (taskIds.has(b.taskId) && same(b)) add(b);
  return [...found.values()];
}

/**
 * Die Gruppe des gelöschten Datensatzes `id`, er selbst eingeschlossen, sortiert nach `type`,
 * dann `id`. Unbekannt, nicht gelöscht oder weder Aufgabe noch Projekt → leere Liste.
 */
export function deletionGroup(data: DataSnapshot, id: Id): RecordRef[] {
  return sortChanges(groupRecords(data, id)).map((r) => ({ type: r.type, id: r.id }));
}

/** Kopie mit `deleted: false` und ohne `deletedWith`. */
function undeleted<T extends AppRecord>(r: T): T {
  const copy = { ...r, deleted: false };
  delete copy.deletedWith;
  return copy;
}

/**
 * Holt alles zurück, was mit demselben Löschen verschwunden ist (LOGIC.md 14):
 * - die ganze Gruppe von `id` (`deleted: false`, ohne `deletedWith`),
 * - bei einer Unteraufgabe mit gelöschter Elternaufgabe auch deren Gruppe; fehlt die
 *   Elternaufgabe ganz, wird die Unteraufgabe eigenständig (`parentId: null`).
 * Gelöschte Projekte und Abschnitte einer wiederhergestellten Aufgabe bleiben gelöscht.
 * Sortiert nach `type`, dann `id`; jeder Datensatz höchstens einmal.
 */
export function restoreCascade(data: DataSnapshot, id: Id): AppRecord[] {
  const changed = new Map<string, AppRecord>();
  const visited = new Set<Id>();

  const restore = (rootId: Id): void => {
    if (visited.has(rootId)) return; // schützt vor Zyklen in parentId
    visited.add(rootId);
    const group = groupRecords(data, rootId);
    for (const r of group) {
      const key = `${r.type}\u0000${r.id}`;
      if (!changed.has(key)) changed.set(key, undeleted(r));
    }
    const root = group.find((r): r is Task => r.type === 'task' && r.id === rootId);
    if (root === undefined || root.parentId === null) return;
    const parent = pick(data.tasks, root.parentId);
    if (parent === undefined) {
      const key = `task\u0000${root.id}`;
      changed.set(key, { ...(changed.get(key) as Task), parentId: null });
    } else if (parent.deleted) {
      restore(parent.id);
    }
  };

  restore(id);
  return sortChanges([...changed.values()]);
}

/** Wurzel nach LOGIC.md 14: selbst gelöscht, nicht von Elternaufgabe oder Projekt mitgenommen. */
function isRoot(r: Project | Task, tasks: ReadonlyMap<Id, Task>, projects: ReadonlyMap<Id, Project>): boolean {
  if (r.deletedWith !== undefined) return r.deletedWith === r.id;
  if (r.type === 'project') return true;
  const tookIt = (owner: Project | Task | undefined): boolean =>
    owner !== undefined && owner.deleted && owner.deletedWith === undefined && sameInstant(owner.updatedAt, r.updatedAt);
  const parent = r.parentId === null ? undefined : tasks.get(r.parentId);
  const project = r.projectId === null ? undefined : projects.get(r.projectId);
  return !tookIt(parent) && !tookIt(project);
}

function firstById<T extends AppRecord>(list: readonly T[]): Map<Id, T> {
  const map = new Map<Id, T>();
  for (const r of list) if (!map.has(r.id)) map.set(r.id, r);
  return map;
}

/**
 * Einträge des Papierkorbs: Wurzeln mit `updatedAt` ≥ jetzt − 30 × 24 h (Zukunft zählt mit),
 * sortiert nach `deletedAt` absteigend, dann `id` aufsteigend.
 */
export function trashView(data: DataSnapshot, now: Instant): TrashEntry[] {
  const cutoff = instantToMs(now) - TRASH_DAYS * DAY_MS;
  const tasks = firstById(data.tasks);
  const projects = firstById(data.projects);
  const entries: (TrashEntry & { ms: number })[] = [];
  const consider = (r: Project | Task): void => {
    if (!r.deleted) return;
    const ms = instantToMs(r.updatedAt);
    if (ms < cutoff || !isRoot(r, tasks, projects)) return;
    entries.push({ kind: r.type, id: r.id, deletedAt: r.updatedAt, ms });
  };
  data.projects.forEach(consider);
  data.tasks.forEach(consider);
  return entries
    .sort((a, b) => b.ms - a.ms || compareText(a.id, b.id))
    .map(({ kind, id, deletedAt }) => ({ kind, id, deletedAt }));
}

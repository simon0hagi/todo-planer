/**
 * Ansichten – LOGIK.md Abschnitt 4. Alle Ansichten liefern ids **sichtbarer** Aufgaben:
 * offen (nicht gelöscht, nicht erledigt) und, falls Unteraufgabe, mit vorhandener, offener
 * Elternaufgabe (Robustheit laut DATENMODELL.md).
 */
import type {
  DataSnapshot,
  Id,
  LocalDate,
  ProjectView,
  ProjectViewSection,
  Task,
  TodayView,
  UpcomingDay,
} from './model';
import { compareNumber, compareText } from './order';
import { addDays, localDate, localTimeOfDayMs, timeToMs } from './time';

/** Offen = nicht gelöscht und nicht erledigt. */
export function isOpen(task: Task): boolean {
  return !task.deleted && task.completedAt === null;
}

/** Aufgaben nach id; bei doppelten ids gewinnt die erste. */
export function indexTasks(tasks: readonly Task[]): Map<Id, Task> {
  const map = new Map<Id, Task>();
  for (const t of tasks) if (!map.has(t.id)) map.set(t.id, t);
  return map;
}

/** Sichtbar = offen und, falls Unteraufgabe, die Elternaufgabe existiert und ist offen. */
export function isVisible(task: Task, byId: ReadonlyMap<Id, Task>): boolean {
  if (!isOpen(task)) return false;
  if (task.parentId === null) return true;
  const parent = byId.get(task.parentId);
  return parent !== undefined && isOpen(parent);
}

/**
 * Gestartet am Tag `day` (LOGIK.md 16): `startDate` fehlt oder ist ≤ `day`, und bei einer
 * Unteraufgabe ist auch die Elternaufgabe gestartet (fehlt sie, entscheidet allein die Aufgabe).
 */
export function isStarted(task: Task, byId: ReadonlyMap<Id, Task>, day: LocalDate): boolean {
  if (!startedOwn(task, day)) return false;
  if (task.parentId === null) return true;
  const parent = byId.get(task.parentId);
  return parent === undefined || startedOwn(parent, day);
}

function startedOwn(task: Task, day: LocalDate): boolean {
  // `?? null`: Datensätze aus älteren Fassungen im Speicher können das Feld noch nicht haben.
  const start = task.startDate ?? null;
  return start === null || start <= day;
}

export function visibleTasks(data: DataSnapshot): Task[] {
  const byId = indexTasks(data.tasks);
  return data.tasks.filter((t) => isVisible(t, byId));
}

/** Sichtbare Aufgaben, die am Tag `day` gestartet sind (LOGIK.md 16). */
export function visibleStartedTasks(data: DataSnapshot, day: LocalDate): Task[] {
  const byId = indexTasks(data.tasks);
  return data.tasks.filter((t) => isVisible(t, byId) && isStarted(t, byId, day));
}

/** Sortierung nach `sortOrder`, dann `id`. */
function bySortOrder(a: Task, b: Task): number {
  return compareNumber(a.sortOrder, b.sortOrder) || compareText(a.id, b.id);
}

// ---------------------------------------------------------------------------
// Tagesansichten
// ---------------------------------------------------------------------------

interface BlockStart {
  date: LocalDate;
  /** UTC-Millisekunden des Blockbeginns. */
  startMs: number;
  /** Lokale Uhrzeit als Millisekunden seit Mitternacht. */
  timeOfDayMs: number;
}

/**
 * Vorberechnung für eine oder mehrere Tagesansichten: sichtbare Aufgaben und die lokalen
 * Daten ihrer (nicht gelöschten) Zeitblöcke.
 */
interface DayIndex {
  tasks: Task[];
  blocksByTask: Map<Id, BlockStart[]>;
}

/** `startedOn`: nur Aufgaben, die an diesem Tag gestartet sind (LOGIK.md 16); `null` = alle. */
function buildDayIndex(data: DataSnapshot, zone: string, startedOn: LocalDate | null = null): DayIndex {
  const tasks = startedOn === null ? visibleTasks(data) : visibleStartedTasks(data, startedOn);
  const visibleIds = new Set(tasks.map((t) => t.id));
  const blocksByTask = new Map<Id, BlockStart[]>();
  for (const b of data.timeBlocks) {
    if (b.deleted || !visibleIds.has(b.taskId)) continue;
    const startMs = Date.parse(b.startAt);
    if (Number.isNaN(startMs)) continue;
    const entry: BlockStart = {
      date: localDate(b.startAt, zone),
      startMs,
      timeOfDayMs: localTimeOfDayMs(b.startAt, zone),
    };
    const list = blocksByTask.get(b.taskId);
    if (list) list.push(entry);
    else blocksByTask.set(b.taskId, [entry]);
  }
  return { tasks, blocksByTask };
}

interface DayEntry {
  task: Task;
  /** Uhrzeit an diesem Tag (ms seit Mitternacht) oder `null`. */
  time: number | null;
}

function dayEntries(index: DayIndex, date: LocalDate): DayEntry[] {
  const entries: DayEntry[] = [];
  for (const task of index.tasks) {
    // Frühester Blockbeginn an diesem Tag (nach Zeitpunkt), davon die lokale Uhrzeit.
    let earliest: BlockStart | null = null;
    for (const b of index.blocksByTask.get(task.id) ?? []) {
      if (b.date === date && (earliest === null || b.startMs < earliest.startMs)) earliest = b;
    }
    const dueToday = task.deadlineDate === date;
    if (!dueToday && earliest === null) continue;

    let time: number | null = null;
    if (earliest !== null) time = earliest.timeOfDayMs;
    else if (task.deadlineTime !== null) time = timeToMs(task.deadlineTime);
    entries.push({ task, time });
  }
  entries.sort(
    (a, b) =>
      compareTime(a.time, b.time) ||
      compareNumber(a.task.priority, b.task.priority) ||
      bySortOrder(a.task, b.task),
  );
  return entries;
}

/** Uhrzeit aufsteigend, ohne Uhrzeit zuletzt. */
function compareTime(a: number | null, b: number | null): number {
  if (a === null) return b === null ? 0 : 1;
  if (b === null) return -1;
  return compareNumber(a, b);
}

/** Aufgaben, die am Tag `date` fällig sind oder an diesem Tag einen Zeitblock haben. */
export function dayView(data: DataSnapshot, date: LocalDate, zone: string): Id[] {
  return dayEntries(buildDayIndex(data, zone), date).map((e) => e.task.id);
}

/** Überfällig und heute; nur am Tag `today` gestartete Aufgaben (LOGIK.md 16). */
export function todayView(data: DataSnapshot, today: LocalDate, zone: string): TodayView {
  const index = buildDayIndex(data, zone, today);
  const overdueTasks = index.tasks
    .filter((t) => t.deadlineDate !== null && t.deadlineDate < today)
    .sort(
      (a, b) =>
        compareText(a.deadlineDate as string, b.deadlineDate as string) ||
        compareNumber(a.priority, b.priority) ||
        bySortOrder(a, b),
    );
  const overdueIds = new Set(overdueTasks.map((t) => t.id));
  return {
    overdue: overdueTasks.map((t) => t.id),
    today: dayEntries(index, today)
      .filter((e) => !overdueIds.has(e.task.id))
      .map((e) => e.task.id),
  };
}

/**
 * `days` aufeinander folgende Tage ab `from`, je `dayView`; leere Tage sind enthalten. Nur am Tag
 * `from` gestartete Aufgaben (LOGIK.md 16): Demnächst zeigt, was jetzt schon dran ist.
 */
export function upcomingView(data: DataSnapshot, from: LocalDate, days: number, zone: string): UpcomingDay[] {
  const count = Number.isFinite(days) && days > 0 ? Math.floor(days) : 0;
  const index = buildDayIndex(data, zone, from);
  const result: UpcomingDay[] = [];
  for (let i = 0; i < count; i++) {
    const date = addDays(from, i);
    result.push({ date, taskIds: dayEntries(index, date).map((e) => e.task.id) });
  }
  return result;
}

// ---------------------------------------------------------------------------
// Eingang und Projekt
// ---------------------------------------------------------------------------

/**
 * Sichtbare, am Tag `today` gestartete Aufgaben ohne (gültiges) Projekt, ohne Unteraufgaben, nach
 * `sortOrder`, `id` (LOGIK.md 4 und 16).
 */
export function inboxView(data: DataSnapshot, today: LocalDate): Id[] {
  const liveProjects = new Set(data.projects.filter((p) => !p.deleted).map((p) => p.id));
  return visibleStartedTasks(data, today)
    .filter((t) => t.parentId === null && (t.projectId === null || !liveProjects.has(t.projectId)))
    .sort(bySortOrder)
    .map((t) => t.id);
}

/**
 * Projektansicht: zuerst „ohne Abschnitt“ (`sectionId: null`, immer vorhanden), dann die nicht
 * gelöschten Abschnitte des Projekts nach `sortOrder`, `id`. Je Abschnitt die sichtbaren
 * Aufgaben ohne Elternaufgabe nach `sortOrder`, `id`, darunter ihre sichtbaren Unteraufgaben.
 *
 * - Aufgaben mit unbekanntem/gelöschtem Abschnitt oder einem Abschnitt eines anderen Projekts
 *   stehen unter „ohne Abschnitt“.
 * - Unteraufgaben folgen ihrer Elternaufgabe, unabhängig von ihrem eigenen `projectId`.
 * - Unbekanntes oder gelöschtes Projekt → nur der leere Bereich „ohne Abschnitt“ (die Aufgaben
 *   erscheinen dann im Eingang).
 */
export function projectView(data: DataSnapshot, projectId: Id): ProjectView {
  const project = data.projects.find((p) => p.id === projectId && !p.deleted);
  if (project === undefined) return { sections: [{ sectionId: null, tasks: [] }] };

  const sections = data.sections
    .filter((s) => s.projectId === projectId && !s.deleted)
    .sort((a, b) => compareNumber(a.sortOrder, b.sortOrder) || compareText(a.id, b.id));
  const sectionIds = new Set(sections.map((s) => s.id));

  const visible = visibleTasks(data);
  const subtasksByParent = new Map<Id, Task[]>();
  for (const t of visible) {
    if (t.parentId === null) continue;
    const list = subtasksByParent.get(t.parentId);
    if (list) list.push(t);
    else subtasksByParent.set(t.parentId, [t]);
  }

  const groups = new Map<Id | null, Task[]>();
  groups.set(null, []);
  for (const s of sections) groups.set(s.id, []);
  for (const t of visible) {
    if (t.parentId !== null || t.projectId !== projectId) continue;
    const key = t.sectionId !== null && sectionIds.has(t.sectionId) ? t.sectionId : null;
    groups.get(key)?.push(t);
  }

  const result: ProjectViewSection[] = [];
  for (const [sectionId, tasks] of groups) {
    result.push({
      sectionId,
      tasks: tasks.sort(bySortOrder).map((t) => ({
        taskId: t.id,
        subtaskIds: (subtasksByParent.get(t.id) ?? []).sort(bySortOrder).map((s) => s.id),
      })),
    });
  }
  return { sections: result };
}

// ---------------------------------------------------------------------------
// Zähler je Ordner
// ---------------------------------------------------------------------------

/** Schlüssel des Eingangs in `folderCounts`. */
export const INBOX_COUNT_KEY = 'inbox';

/**
 * Zahl offener Aufgaben je Ordner (LOGIK.md 20, W19): sichtbare, am Tag `today` gestartete Aufgaben
 * ohne Elternaufgabe. Schlüssel `inbox` (ohne bzw. mit unbekanntem/gelöschtem Projekt, wie
 * `inboxView`) oder die Projekt-id; archivierte Projekte zählen für sich. Ordner mit 0 fehlen.
 */
export function folderCounts(data: DataSnapshot, today: LocalDate): Record<string, number> {
  const liveProjects = new Set(data.projects.filter((p) => !p.deleted).map((p) => p.id));
  const counts: Record<string, number> = {};
  for (const t of visibleStartedTasks(data, today)) {
    if (t.parentId !== null) continue;
    const key = t.projectId !== null && liveProjects.has(t.projectId) ? t.projectId : INBOX_COUNT_KEY;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

/**
 * Erledigt-Ansicht (O17) – LOGIC.md Abschnitt 13.
 *
 * Einträge sind erledigte Aufgaben (auch Unteraufgaben und Aufgaben in archivierten Projekten) und
 * nicht gelöschte `completion`-Datensätze vorhandener Aufgaben. Eine Unteraufgabe zählt nur, wenn
 * ihre Elternaufgabe vorhanden und nicht gelöscht ist. Sortiert nach `at` absteigend, dann `id`.
 */
import type { CompletedEntry, CompletedGroup, DataSnapshot, Instant, LocalDate, Task } from './model';
import { compareText } from './order';
import { INBOX_CRITERION } from './filter';
import { addDays, instantToMs, isoWeekday, localDate } from './time';
import { indexTasks } from './views';

/** Wochenanfang = der letzte Tag ≤ `today` mit dem ISO-Wochentag `weekStart` (1 = Mo, 7 = So). */
export function weekStartOf(today: LocalDate, weekStart: number): LocalDate {
  return addDays(today, -((((isoWeekday(today) - weekStart) % 7) + 7) % 7));
}

/** Gruppe zu einem Zeitpunkt (LOGIC.md 13, Tabelle „Gruppe“). */
export function completedGroup(at: Instant, today: LocalDate, zone: string, weekStart: number): CompletedGroup {
  const d = localDate(at, zone);
  if (d >= today) return 'today';
  if (d === addDays(today, -1)) return 'yesterday';
  if (d >= weekStartOf(today, weekStart)) return 'week';
  return 'older';
}

export function completedView(
  data: DataSnapshot,
  today: LocalDate,
  zone: string,
  weekStart: number,
  projectFilter: string | null,
): CompletedEntry[] {
  const byId = indexTasks(data.tasks);
  const liveProjects = new Set(data.projects.filter((p) => !p.deleted).map((p) => p.id));

  /** Aufgabe nicht gelöscht und – bei Unteraufgaben – Elternaufgabe vorhanden und nicht gelöscht. */
  const counts = (t: Task): boolean => {
    if (t.deleted) return false;
    if (t.parentId === null) return true;
    const parent = byId.get(t.parentId);
    return parent !== undefined && !parent.deleted;
  };
  const matchesProject = (t: Task): boolean => {
    if (projectFilter === null) return true;
    if (projectFilter === INBOX_CRITERION) return t.projectId === null || !liveProjects.has(t.projectId);
    return t.projectId === projectFilter;
  };

  const raw: { kind: CompletedEntry['kind']; id: string; taskId: string; at: Instant; ms: number }[] = [];
  for (const t of data.tasks) {
    if (t.completedAt === null || !counts(t) || !matchesProject(t)) continue;
    raw.push({ kind: 'task', id: t.id, taskId: t.id, at: t.completedAt, ms: instantToMs(t.completedAt) });
  }
  for (const c of data.completions) {
    if (c.deleted) continue;
    const t = byId.get(c.taskId);
    if (t === undefined || !counts(t) || !matchesProject(t)) continue;
    raw.push({ kind: 'completion', id: c.id, taskId: c.taskId, at: c.completedAt, ms: instantToMs(c.completedAt) });
  }

  return raw
    .sort((a, b) => b.ms - a.ms || compareText(a.id, b.id))
    .map(({ kind, id, taskId, at }) => ({ kind, id, taskId, at, group: completedGroup(at, today, zone, weekStart) }));
}

/**
 * Gespeicherte Filter (O6) – LOGIC.md Abschnitt 11.
 *
 * Kandidaten sind alle sichtbaren, am Tag `today` gestarteten Aufgaben (LOGIC.md 16; auch Unteraufgaben und Aufgaben in archivierten
 * Projekten). Jedes vorhandene Feld von `criteria` schränkt ein (UND); ein fehlendes Feld und eine
 * leere Liste schränken nicht ein. Ergebnis nach `sortOrder`, dann `id`.
 */
import type { DataSnapshot, FilterCriteria, Id, Instant, LocalDate, Task } from './model';
import { compareNumber, compareText } from './order';
import { addDays } from './time';
import { visibleStartedTasks } from './views';

/** Der Text in `projectIds`, der für den Eingang steht. */
export const INBOX_CRITERION = 'inbox';

function deadlineMatches(task: Task, mode: NonNullable<FilterCriteria['deadline']>, today: LocalDate): boolean {
  const d = task.deadlineDate;
  switch (mode) {
    case 'none':
      return d === null;
    case 'any':
      return d !== null;
    case 'overdue':
      return d !== null && d < today;
    case 'today':
      return d === today;
    case 'next7':
      return d !== null && d >= today && d <= addDays(today, 6);
    case 'next30':
      return d !== null && d >= today && d <= addDays(today, 29);
    default:
      // Unbekannter Wert (neuere Version): schränkt nicht ein.
      return true;
  }
}

export function filterView(data: DataSnapshot, criteria: FilterCriteria, today: LocalDate, now: Instant): Id[] {
  const priorities = criteria.priorities?.length ? new Set<number>(criteria.priorities) : null;
  const projectIds = criteria.projectIds?.length ? new Set(criteria.projectIds) : null;
  const labelIds = criteria.labelIds?.length ? criteria.labelIds : null;
  const labelAll = criteria.labelMode === 'all';
  const deadline = criteria.deadline;
  const scheduled = criteria.scheduled;

  const liveProjects = new Set(data.projects.filter((p) => !p.deleted).map((p) => p.id));
  const inInbox = (t: Task) => t.projectId === null || !liveProjects.has(t.projectId);

  let scheduledIds: Set<Id> | null = null;
  if (scheduled === 'yes' || scheduled === 'no') {
    const nowMs = Date.parse(now);
    scheduledIds = new Set();
    for (const b of data.timeBlocks) {
      // LOGIC.md 21: a checked-off block does not count as scheduled.
      if (!b.deleted && b.doneAt == null && Date.parse(b.endAt) > nowMs) scheduledIds.add(b.taskId);
    }
  }

  // LOGIC.md 16: Kandidaten sind nur am Tag `today` gestartete sichtbare Aufgaben.
  return visibleStartedTasks(data, today)
    .filter((t) => {
      if (priorities && !priorities.has(t.priority)) return false;
      if (projectIds) {
        const match = (t.projectId !== null && projectIds.has(t.projectId)) || (projectIds.has(INBOX_CRITERION) && inInbox(t));
        if (!match) return false;
      }
      if (labelIds) {
        const match = labelAll ? labelIds.every((l) => t.labelIds.includes(l)) : labelIds.some((l) => t.labelIds.includes(l));
        if (!match) return false;
      }
      if (deadline !== undefined && !deadlineMatches(t, deadline, today)) return false;
      if (scheduledIds) {
        const has = scheduledIds.has(t.id);
        if (scheduled === 'yes' ? !has : has) return false;
      }
      return true;
    })
    .sort((a, b) => compareNumber(a.sortOrder, b.sortOrder) || compareText(a.id, b.id))
    .map((t) => t.id);
}

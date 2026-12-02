/**
 * Gespeicherte Filter (O6): Entwurf im Editor ↔ `criteria`, Vorbelegung neuer Aufgaben,
 * Kurzbeschreibung. Rein, ohne React.
 *
 * Regeln (AP15):
 * - Nicht gesetzte Kriterien werden weggelassen, leere Listen nie gespeichert.
 * - `labelMode` steht genau dann in `criteria`, wenn Labels gewählt sind.
 * - ids werden wörtlich übernommen; gelöschte Projekte/Labels bleiben, bis man sie entfernt.
 */
import { INBOX_CRITERION, type Filter, type FilterCriteria, type Id, type Priority } from '../../core';
import type { NewTaskPrefill } from '../tasks/editorNav';
import { codePointLength } from '../tasks/editor/validation';
import type { TaskIndex } from '../tasks/taskIndex';
import { currentTexts, type Catalog } from '../../app/i18n';

export type DeadlineCriterion = NonNullable<FilterCriteria['deadline']>;
export type ScheduledCriterion = NonNullable<FilterCriteria['scheduled']>;

export const NAME_MAX = 60;
export const PRIORITIES: readonly Priority[] = [1, 2, 3, 4];

export const DEADLINE_OPTIONS: readonly DeadlineCriterion[] = ['overdue', 'today', 'next7', 'next30', 'any', 'none'];


export interface FilterDraft {
  name: string;
  color: string;
  priorities: Priority[];
  /** Projekt-ids und `inbox`. */
  projectIds: string[];
  labelIds: Id[];
  labelMode: 'any' | 'all';
  /** `''` = egal. */
  deadline: DeadlineCriterion | '';
  /** `''` = egal. */
  scheduled: ScheduledCriterion | '';
}

export function draftFromFilter(filter: Filter | null): FilterDraft {
  const c = filter?.criteria ?? {};
  return {
    name: filter?.name ?? '',
    color: filter?.color ?? 'violet',
    priorities: [...(c.priorities ?? [])],
    projectIds: [...(c.projectIds ?? [])],
    labelIds: [...(c.labelIds ?? [])],
    labelMode: c.labelMode === 'all' ? 'all' : 'any',
    deadline: c.deadline ?? '',
    scheduled: c.scheduled ?? '',
  };
}

const unique = <T,>(list: readonly T[]): T[] => [...new Set(list)];

/** Nur gesetzte Kriterien; Prioritäten aufsteigend, Listen ohne Doppel. */
export function criteriaFromDraft(draft: FilterDraft): FilterCriteria {
  const criteria: FilterCriteria = {};
  if (draft.priorities.length > 0) criteria.priorities = unique(draft.priorities).sort((a, b) => a - b);
  if (draft.projectIds.length > 0) criteria.projectIds = unique(draft.projectIds);
  if (draft.labelIds.length > 0) {
    criteria.labelIds = unique(draft.labelIds);
    criteria.labelMode = draft.labelMode;
  }
  if (draft.deadline !== '') criteria.deadline = draft.deadline;
  if (draft.scheduled !== '') criteria.scheduled = draft.scheduled;
  return criteria;
}

/** Error text for the name or `null` (1–60 code points after trimming). */
export function nameError(name: string, t: Catalog = currentTexts()): string | null {
  const len = codePointLength(name.trim());
  if (len === 0) return t.dialog.nameMissing;
  if (len > NAME_MAX) return t.dialog.nameTooLong(NAME_MAX);
  return null;
}

export function toggle<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

/**
 * Vorbelegung für „Aufgabe hinzufügen“ aus einem Filter: nur eindeutige Angaben (genau ein
 * Projekt bzw. Eingang, genau ein Label, genau eine Priorität). Ein archiviertes, gelöschtes oder
 * unbekanntes Projekt bzw. Label wird nicht vorbelegt.
 */
export function prefillFromCriteria(criteria: FilterCriteria, index: TaskIndex): NewTaskPrefill {
  const prefill: NewTaskPrefill = {};
  const projects = criteria.projectIds ?? [];
  if (projects.length === 1) {
    const id = projects[0] as string;
    if (id !== INBOX_CRITERION) {
      const project = index.projects.get(id);
      if (project && !project.archived) prefill.projectId = id;
    }
  }
  const labels = criteria.labelIds ?? [];
  if (labels.length === 1 && index.labels.has(labels[0] as string)) prefill.labelId = labels[0] as string;
  const priorities = criteria.priorities ?? [];
  if (priorities.length === 1) prefill.priority = priorities[0] as Priority;
  return prefill;
}

/** Short description, e.g. "P1 · Next 7 days · 2 projects". Empty → "All open tasks". */
export function describeCriteria(criteria: FilterCriteria, t: Catalog = currentTexts()): string {
  const parts: string[] = [];
  if (criteria.priorities?.length) parts.push(criteria.priorities.map((p) => `P${p}`).join(', '));
  const projects = criteria.projectIds ?? [];
  if (projects.length === 1 && projects[0] === INBOX_CRITERION) parts.push(t.nav.inbox);
  else if (projects.length > 0) parts.push(t.filters.projectsCount(projects.length));
  const labels = criteria.labelIds ?? [];
  if (labels.length > 0) parts.push(t.filters.labelsCount(labels.length, criteria.labelMode === 'all'));
  if (criteria.deadline) parts.push((t.filters.deadline as Partial<Record<string, string>>)[criteria.deadline] ?? criteria.deadline);
  if (criteria.scheduled) parts.push((t.filters.scheduled as Partial<Record<string, string>>)[criteria.scheduled] ?? criteria.scheduled);
  return parts.length > 0 ? parts.join(' · ') : t.filters.allOpen;
}

/** Nicht gelöschte Filter nach `sortOrder`, dann `id`. */
export function sortedFilters(filters: readonly Filter[]): Filter[] {
  const seen = new Set<Id>();
  const live: Filter[] = [];
  for (const f of filters) {
    if (f.deleted || seen.has(f.id)) continue;
    seen.add(f.id);
    live.push(f);
  }
  return live.sort((a, b) => a.sortOrder - b.sortOrder || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

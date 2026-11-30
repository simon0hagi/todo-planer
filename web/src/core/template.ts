/**
 * Vorlagen (O15) – LOGIC.md Abschnitt 12.
 *
 * `templateFromProject` hält die Struktur eines Projekts als `template.content` (Version 1) fest,
 * `instantiateTemplate` legt daraus ein neues Projekt an. `content` ist im Datenmodell ein freies
 * JSON-Objekt (es kann von einem anderen Gerät oder einer neueren Version stammen); es wird deshalb
 * tolerant gelesen: unbekannte Felder werden ignoriert, unpassende Einträge übersprungen, unpassende
 * Einzelwerte durch die Vorgabe ersetzt.
 */
import type { AppRecord, DataSnapshot, Id, Instant, Label, Priority, Project, Section, Task } from './model';
import { sortChanges } from './mutations';
import { SORT_STEP } from './order';
import { indexTasks, projectView } from './views';

export const TEMPLATE_VERSION = 1;

export interface TemplateSection {
  key: string;
  name: string;
}

export interface TemplateTask {
  key: string;
  sectionKey: string | null;
  parentKey: string | null;
  title: string;
  description: string;
  priority: Priority;
  labelIds: Id[];
  durationMin: number | null;
}

export interface TemplateContent {
  version: typeof TEMPLATE_VERSION;
  project: { color: string; viewMode: 'list' | 'board' };
  sections: TemplateSection[];
  tasks: TemplateTask[];
}

/** Liefert `null` für ein unbekanntes oder gelöschtes Projekt. */
export function templateFromProject(data: DataSnapshot, projectId: Id): TemplateContent | null {
  const project = data.projects.find((p) => p.id === projectId && !p.deleted);
  if (project === undefined) return null;

  const view = projectView(data, projectId);
  const byId = indexTasks(data.tasks);
  const sectionsById = new Map(data.sections.map((s) => [s.id, s]));

  const sections: TemplateSection[] = [];
  const sectionKeys = new Map<Id, string>();
  for (const group of view.sections) {
    if (group.sectionId === null) continue;
    const section = sectionsById.get(group.sectionId);
    if (section === undefined) continue;
    const key = `s${sections.length + 1}`;
    sectionKeys.set(section.id, key);
    sections.push({ key, name: section.name });
  }

  const tasks: TemplateTask[] = [];
  const entry = (t: Task, sectionKey: string | null, parentKey: string | null): string => {
    const key = `t${tasks.length + 1}`;
    tasks.push({
      key,
      sectionKey,
      parentKey,
      title: t.title,
      description: t.description,
      priority: t.priority,
      labelIds: [...t.labelIds],
      durationMin: t.durationMin,
    });
    return key;
  };
  for (const group of view.sections) {
    const sectionKey = group.sectionId === null ? null : (sectionKeys.get(group.sectionId) ?? null);
    for (const item of group.tasks) {
      const task = byId.get(item.taskId);
      if (task === undefined) continue;
      const parentKey = entry(task, sectionKey, null);
      for (const subId of item.subtaskIds) {
        const sub = byId.get(subId);
        if (sub !== undefined) entry(sub, null, parentKey);
      }
    }
  }

  return {
    version: TEMPLATE_VERSION,
    project: { color: project.color, viewMode: project.viewMode },
    sections,
    tasks,
  };
}

// ---------------------------------------------------------------------------
// Tolerantes Lesen von `content`
// ---------------------------------------------------------------------------

type Raw = Record<string, unknown>;

const isObject = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const codePoints = (s: string): number => [...s].length;
const textIn = (v: unknown, min: number, max: number): v is string =>
  typeof v === 'string' && codePoints(v) >= min && codePoints(v) <= max;
const intIn = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const keyOf = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** Ist `content` eine Vorlage, die diese Version lesen kann? */
export function isReadableTemplate(content: unknown): boolean {
  return isObject(content) && content.version === TEMPLATE_VERSION;
}

/** Anzahl lesbarer Abschnitte und Aufgaben (für die Vorlagen-Liste); `null` bei anderer Version. */
export function templateStats(content: unknown): { sections: number; tasks: number } | null {
  if (!isObject(content) || !isReadableTemplate(content)) return null;
  return { sections: readSections(content).length, tasks: readTasks(content).length };
}

/** Abschnitte mit gültigem Namen; doppelte Schlüssel: der erste gewinnt. */
function readSections(content: Raw): TemplateSection[] {
  const seen = new Set<string>();
  const result: TemplateSection[] = [];
  for (const raw of list(content.sections)) {
    if (!isObject(raw)) continue;
    const key = keyOf(raw.key);
    if (key === null || seen.has(key) || !textIn(raw.name, 1, 120)) continue;
    seen.add(key);
    result.push({ key, name: raw.name });
  }
  return result;
}

/** Aufgaben mit gültigem Titel; unpassende Einzelwerte → Vorgabe. Doppelte Schlüssel: der erste gewinnt. */
function readTasks(content: Raw): TemplateTask[] {
  const seen = new Set<string>();
  const result: TemplateTask[] = [];
  for (const raw of list(content.tasks)) {
    if (!isObject(raw)) continue;
    const key = keyOf(raw.key);
    if (key === null || seen.has(key) || !textIn(raw.title, 1, 500)) continue;
    seen.add(key);
    const labelIds = list(raw.labelIds).filter((l): l is string => typeof l === 'string');
    result.push({
      key,
      sectionKey: keyOf(raw.sectionKey),
      parentKey: keyOf(raw.parentKey),
      title: raw.title,
      description: textIn(raw.description, 0, 10_000) ? raw.description : '',
      priority: intIn(raw.priority, 1, 4) ? (raw.priority as Priority) : 4,
      labelIds: [...new Set(labelIds)],
      durationMin: intIn(raw.durationMin, 5, 1440) ? raw.durationMin : null,
    });
  }
  return result;
}

/**
 * Neue Datensätze aus einer Vorlage, sortiert nach `type`, dann `id` wie bei `completeTask`.
 *
 * - `version` ≠ 1 (oder `content` kein Objekt) → leere Liste.
 * - ids aus `newId` nacheinander: Projekt, Abschnitte, Aufgaben in Listenreihenfolge (übersprungene
 *   Einträge verbrauchen keine id).
 * - `parentKey` gilt nur, wenn er auf eine **frühere** Aufgabe ohne Elternaufgabe zeigt; sonst wird
 *   die Aufgabe eine ohne Elternaufgabe (`sectionKey` gilt dann).
 * - `labelIds`: nur vorhandene, nicht gelöschte Labels, Reihenfolge bleibt, höchstens 20.
 */
export function instantiateTemplate(
  content: unknown,
  name: string,
  projectSortOrder: number,
  labels: readonly Label[],
  now: Instant,
  newId: () => string,
): AppRecord[] {
  if (!isObject(content) || content.version !== TEMPLATE_VERSION) return [];
  const rawProject = isObject(content.project) ? content.project : {};
  const stamp = { createdAt: now, updatedAt: now, deleted: false };

  const project: Project = {
    type: 'project',
    id: newId(),
    ...stamp,
    name,
    color: textIn(rawProject.color, 1, 20) ? rawProject.color : 'gray',
    sortOrder: projectSortOrder,
    archived: false,
    viewMode: rawProject.viewMode === 'board' ? 'board' : 'list',
  };

  const sectionIds = new Map<string, Id>();
  const sections: Section[] = readSections(content).map((s, i) => {
    const section: Section = {
      type: 'section',
      id: newId(),
      ...stamp,
      projectId: project.id,
      name: s.name,
      sortOrder: (i + 1) * SORT_STEP,
    };
    sectionIds.set(s.key, section.id);
    return section;
  });

  const liveLabels = new Set(labels.filter((l) => !l.deleted).map((l) => l.id));
  /** Schlüssel früherer Aufgaben ohne Elternaufgabe → neue Aufgabe. */
  const topLevel = new Map<string, Task>();
  /** Nächste `sortOrder` je Geschwistergruppe. */
  const counters = new Map<string, number>();
  const nextSortOrder = (group: string): number => {
    const n = (counters.get(group) ?? 0) + 1;
    counters.set(group, n);
    return n * SORT_STEP;
  };

  const tasks: Task[] = [];
  for (const t of readTasks(content)) {
    const parent = t.parentKey === null ? undefined : topLevel.get(t.parentKey);
    const sectionId = parent ? parent.sectionId : t.sectionKey === null ? null : (sectionIds.get(t.sectionKey) ?? null);
    // Gruppenschlüssel: Elternaufgabe bzw. Abschnitt; die Präfixe trennen beide Arten.
    const group = parent ? `p:${parent.id}` : `s:${sectionId ?? ''}`;
    const task: Task = {
      type: 'task',
      id: newId(),
      ...stamp,
      title: t.title,
      description: t.description,
      priority: t.priority,
      projectId: project.id,
      sectionId,
      parentId: parent ? parent.id : null,
      labelIds: t.labelIds.filter((l) => liveLabels.has(l)).slice(0, 20),
      deadlineDate: null,
      deadlineTime: null,
      startDate: null,
      durationMin: t.durationMin,
      recurrence: null,
      completedAt: null,
      sortOrder: nextSortOrder(group),
    };
    if (!parent) topLevel.set(t.key, task);
    tasks.push(task);
  }

  return sortChanges<AppRecord>([project, ...sections, ...tasks]);
}

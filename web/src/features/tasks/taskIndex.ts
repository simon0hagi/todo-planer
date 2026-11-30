/** Nachschlage-Tabellen über dem Snapshot, einmal je Snapshot berechnet. */
import { useMemo } from 'react';
import {
  COLOR_KEYS,
  EMPTY_SNAPSHOT,
  effectiveDuration,
  type DataSnapshot,
  type Id,
  type Label,
  type Project,
  type Reminder,
  type Section,
  type Task,
  type TimeBlock,
} from '../../core';
import { useSnapshot } from '../../app/data/context';

export interface TaskIndex {
  snapshot: DataSnapshot;
  tasks: Map<Id, Task>;
  projects: Map<Id, Project>;
  sections: Map<Id, Section>;
  labels: Map<Id, Label>;
  /** Nicht gelöschte Unteraufgaben je Elternaufgabe (auch erledigte). */
  subtasks: Map<Id, Task[]>;
  /** Nicht gelöschte Zeitblöcke je Aufgabe, nach Beginn. */
  blocks: Map<Id, TimeBlock[]>;
  /** Nicht gelöschte Erinnerungen je Aufgabe. */
  reminders: Map<Id, Reminder[]>;
  /** Nicht gelöschte, nicht archivierte Projekte nach `sortOrder`. */
  activeProjects: Project[];
  /** Nicht gelöschte Labels nach Name. */
  activeLabels: Label[];
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

function byOrder<T extends { sortOrder: number; id: string }>(a: T, b: T): number {
  return a.sortOrder - b.sortOrder || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

export function buildTaskIndex(snapshot: DataSnapshot): TaskIndex {
  const live = <T extends { deleted: boolean; id: Id }>(list: readonly T[]) => {
    const map = new Map<Id, T>();
    for (const r of list) if (!r.deleted && !map.has(r.id)) map.set(r.id, r);
    return map;
  };
  const tasks = live(snapshot.tasks);
  const subtasks = new Map<Id, Task[]>();
  for (const t of tasks.values()) if (t.parentId !== null) push(subtasks, t.parentId, t);
  for (const list of subtasks.values()) list.sort(byOrder);
  const blocks = new Map<Id, TimeBlock[]>();
  for (const b of snapshot.timeBlocks) if (!b.deleted) push(blocks, b.taskId, b);
  for (const list of blocks.values()) list.sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt));
  const reminders = new Map<Id, Reminder[]>();
  for (const r of snapshot.reminders) if (!r.deleted) push(reminders, r.taskId, r);
  const projects = live(snapshot.projects);
  const labels = live(snapshot.labels);
  return {
    snapshot,
    tasks,
    projects,
    sections: live(snapshot.sections),
    labels,
    subtasks,
    blocks,
    reminders,
    activeProjects: [...projects.values()].filter((p) => !p.archived).sort(byOrder),
    activeLabels: [...labels.values()].sort((a, b) => a.name.localeCompare(b.name, 'de')),
  };
}

/**
 * Wirksame Dauer einer Aufgabe (LOGIC.md 18, W16): eigene Dauer, sonst die Summe der offenen
 * Unteraufgaben. Rechnet nur über die Aufgabe und ihre Unteraufgaben aus dem Index.
 */
export function effectiveDurationOf(index: TaskIndex, task: Task): number | null {
  const subtasks = task.parentId === null ? (index.subtasks.get(task.id) ?? []) : [];
  return effectiveDuration({ ...EMPTY_SNAPSHOT, tasks: [task, ...subtasks] }, task.id);
}

export function useTaskIndex(): TaskIndex {
  const snapshot = useSnapshot();
  return useMemo(() => buildTaskIndex(snapshot), [snapshot]);
}

/** CSS-Farbe zu einem Farbschlüssel; unbekannte Schlüssel → `gray`. */
export function colorVar(key: string): string {
  return (COLOR_KEYS as readonly string[]).includes(key) ? `var(--c-${key})` : 'var(--c-gray)';
}

export const COLOR_NAMES: Record<(typeof COLOR_KEYS)[number], string> = {
  red: 'Rot',
  orange: 'Orange',
  yellow: 'Gelb',
  green: 'Grün',
  teal: 'Petrol',
  blue: 'Blau',
  violet: 'Violett',
  pink: 'Pink',
  gray: 'Grau',
};

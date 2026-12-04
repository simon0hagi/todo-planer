/** Testdaten für den Planer (nur in Tests verwendet), angelehnt an android/.../TestSupport.kt. */
import { EMPTY_SNAPSHOT, type DataSnapshot, type Project, type Section, type Settings, type Task, type TimeBlock } from '../../../core/model';

export const T0 = '2026-01-01T00:00:00.000Z';
export const BERLIN = 'Europe/Berlin';

/** ISO ohne Millisekunden → mit Millisekunden, wie es `msToInstant` liefert. */
export function iso(text: string): string {
  return new Date(text).toISOString();
}

export function task(id: string, patch: Partial<Task> = {}): Task {
  return {
    type: 'task',
    id,
    createdAt: T0,
    updatedAt: T0,
    deleted: false,
    title: id,
    description: '',
    priority: 4,
    projectId: null,
    sectionId: null,
    parentId: null,
    labelIds: [],
    deadlineDate: null,
    deadlineTime: null,
    startDate: null,
    durationMin: null,
    recurrence: null,
    completedAt: null,
    sortOrder: 0,
    ...patch,
  };
}

export function project(id: string): Project {
  return { type: 'project', id, createdAt: T0, updatedAt: T0, deleted: false, name: id, color: 'teal', sortOrder: 1024, archived: false, viewMode: 'list' };
}

export function section(id: string, projectId: string, sortOrder = 1024): Section {
  return { type: 'section', id, createdAt: T0, updatedAt: T0, deleted: false, projectId, name: id, sortOrder };
}

export function block(id: string, start: string, end: string, taskId = 't', deleted = false, doneAt: string | null = null): TimeBlock {
  return { type: 'timeBlock', id, createdAt: T0, updatedAt: T0, deleted, taskId, startAt: iso(start), endAt: iso(end), doneAt: doneAt === null ? null : iso(doneAt) };
}

export function settings(patch: Partial<Settings> = {}): Settings {
  return { type: 'settings', id: 'settings', createdAt: T0, updatedAt: T0, deleted: false, ...patch };
}

export function snapshot(patch: Partial<DataSnapshot> = {}): DataSnapshot {
  return { ...EMPTY_SNAPSHOT, ...patch };
}

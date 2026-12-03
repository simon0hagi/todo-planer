/**
 * Verbindliche Typen zum Datenmodell (docs/DATA-MODEL.md, spec/schema/records.schema.json).
 * Änderungen nur durch den Orchestrator.
 */

/** Zeitpunkt, ISO 8601 in UTC mit Millisekunden: `2026-11-15T14:30:00.000Z`. */
export type Instant = string;
/** Lokales Datum `JJJJ-MM-TT`. */
export type LocalDate = string;
/** Lokale Uhrzeit `HH:mm`. */
export type LocalTime = string;
export type Id = string;

export const COLOR_KEYS = ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'violet', 'pink', 'gray'] as const;
export type ColorKey = (typeof COLOR_KEYS)[number];

/** 1 ist die höchste Priorität, 4 der Normalfall. */
export type Priority = 1 | 2 | 3 | 4;

interface RecordBase<T extends string> {
  type: T;
  id: Id;
  createdAt: Instant;
  updatedAt: Instant;
  deleted: boolean;
  /**
   * Nur bei gelöschten Datensätzen: id des Datensatzes, dessen Löschen diesen mitgenommen hat;
   * beim selbst gelöschten die eigene id (seit AP20, LOGIC.md 5 und 14). Fehlt bei nicht gelöschten
   * und bei älteren Löschungen.
   */
  deletedWith?: Id;
}

export interface Project extends RecordBase<'project'> {
  name: string;
  /** Farbschlüssel; unbekannte Werte werden wie `gray` dargestellt. */
  color: string;
  sortOrder: number;
  archived: boolean;
  viewMode: 'list' | 'board';
}

export interface Section extends RecordBase<'section'> {
  projectId: Id;
  name: string;
  sortOrder: number;
}

export interface Recurrence {
  freq: 'daily' | 'weekly' | 'monthly' | 'yearly';
  interval: number;
  /** 1 = Montag … 7 = Sonntag; nur bei `weekly`. */
  weekdays: number[];
  monthDay: number | null;
  basis: 'deadline' | 'completion';
}

export interface Task extends RecordBase<'task'> {
  title: string;
  description: string;
  priority: Priority;
  /** `null` = Eingang. */
  projectId: Id | null;
  sectionId: Id | null;
  /** Unteraufgabe von …; nur eine Ebene. */
  parentId: Id | null;
  labelIds: Id[];
  deadlineDate: LocalDate | null;
  deadlineTime: LocalTime | null;
  /** „Sichtbar ab“ (W5, seit 1.1.0): vor diesem Tag fehlt die Aufgabe in den Arbeitslisten (LOGIC.md 16). */
  startDate: LocalDate | null;
  durationMin: number | null;
  recurrence: Recurrence | null;
  completedAt: Instant | null;
  sortOrder: number;
}

export interface Label extends RecordBase<'label'> {
  name: string;
  color: string;
}

export type ReminderKind = 'absolute' | 'beforeDeadline' | 'beforeBlock';

export interface Reminder extends RecordBase<'reminder'> {
  taskId: Id;
  kind: ReminderKind;
  at: Instant | null;
  offsetMin: number | null;
}

export interface TimeBlock extends RecordBase<'timeBlock'> {
  taskId: Id;
  startAt: Instant;
  endAt: Instant;
  /** Block checked off (W25, since 1.7.0) or `null`; does not affect the task (LOGIC.md 21). */
  doneAt: Instant | null;
}

export interface Completion extends RecordBase<'completion'> {
  taskId: Id;
  completedAt: Instant;
  deadlineDate: LocalDate | null;
}

export interface FilterCriteria {
  priorities?: Priority[];
  /** Projekt-ids; der Text `inbox` steht für den Eingang. */
  projectIds?: string[];
  labelIds?: Id[];
  labelMode?: 'any' | 'all';
  deadline?: 'none' | 'overdue' | 'today' | 'next7' | 'next30' | 'any';
  scheduled?: 'yes' | 'no';
}

export interface Filter extends RecordBase<'filter'> {
  name: string;
  color: string;
  sortOrder: number;
  criteria: FilterCriteria;
}

export interface Template extends RecordBase<'template'> {
  name: string;
  content: Record<string, unknown>;
}

/** Die tatsächlich wirksamen Einstellungen (Vorgaben eingesetzt). */
export interface SettingsValues {
  dailyCapacityMin: number;
  defaultBlockMin: number;
  weekStart: 1 | 7;
  defaultReminderTime: LocalTime;
  plannerStartHour: number;
  /** Frist fürs Aufräumen in Monaten zu 30 Tagen (AP21, SYNC.md „Aufräumen“). */
  purgeMonths: number;
  /** Standard-Erinnerung bei Deadline ohne Uhrzeit, Minuten vor `defaultReminderTime` am Deadline-Tag; −1 = aus (W17, LOGIC.md 19). */
  defaultReminderAllDayMin: number;
  /** Standard-Erinnerung bei Deadline mit Uhrzeit, Minuten vorher; −1 = aus (W17). */
  defaultReminderTimedMin: number;
}

export const DEFAULT_SETTINGS: SettingsValues = {
  dailyCapacityMin: 480,
  defaultBlockMin: 60,
  weekStart: 1,
  defaultReminderTime: '09:00',
  plannerStartHour: 6,
  purgeMonths: 6,
  defaultReminderAllDayMin: 1440,
  defaultReminderTimedMin: 60,
};

export const SETTINGS_ID = 'settings';

/** Der eine Einstellungs-Datensatz; fehlende Felder bedeuten „Vorgabe“. */
export interface Settings extends RecordBase<'settings'>, Partial<SettingsValues> {
  id: typeof SETTINGS_ID;
}

export type AppRecord =
  | Project
  | Section
  | Task
  | Label
  | Reminder
  | TimeBlock
  | Completion
  | Filter
  | Template
  | Settings;

export type RecordType = AppRecord['type'];

export const RECORD_TYPES: readonly RecordType[] = [
  'project',
  'section',
  'task',
  'label',
  'reminder',
  'timeBlock',
  'completion',
  'filter',
  'template',
  'settings',
];

/**
 * Der gesamte Datenbestand im Arbeitsspeicher, **einschließlich gelöschter Datensätze**
 * (`deleted: true`) – die Logik filtert selbst. `settings` ist `null`, solange es den Datensatz
 * nicht gibt.
 */
export interface DataSnapshot {
  projects: Project[];
  sections: Section[];
  tasks: Task[];
  labels: Label[];
  reminders: Reminder[];
  timeBlocks: TimeBlock[];
  completions: Completion[];
  filters: Filter[];
  templates: Template[];
  settings: Settings | null;
}

export const EMPTY_SNAPSHOT: DataSnapshot = {
  projects: [],
  sections: [],
  tasks: [],
  labels: [],
  reminders: [],
  timeBlocks: [],
  completions: [],
  filters: [],
  templates: [],
  settings: null,
};

/** Ergebnis von `computeNotifications`. */
export interface NotificationEntry {
  key: string;
  taskId: Id;
  fireAt: Instant;
}

export interface TodayView {
  overdue: Id[];
  today: Id[];
}

export interface UpcomingDay {
  date: LocalDate;
  taskIds: Id[];
}

export interface ProjectViewTask {
  taskId: Id;
  subtaskIds: Id[];
}

export interface ProjectViewSection {
  /** `null` = Aufgaben ohne Abschnitt (steht immer an erster Stelle, auch wenn leer). */
  sectionId: Id | null;
  tasks: ProjectViewTask[];
}

export interface ProjectView {
  sections: ProjectViewSection[];
}

/** Gruppe eines Eintrags der Erledigt-Ansicht (LOGIC.md 13). */
export type CompletedGroup = 'today' | 'yesterday' | 'week' | 'older';

/**
 * Eintrag der Erledigt-Ansicht (`completedView`, LOGIC.md 13): eine erledigte Aufgabe
 * (`kind: 'task'`, `id` = `taskId`) oder ein Verlaufseintrag einer wiederkehrenden Aufgabe
 * (`kind: 'completion'`, `id` = id des `completion`-Datensatzes).
 */
export interface CompletedEntry {
  kind: 'task' | 'completion';
  id: Id;
  taskId: Id;
  at: Instant;
  group: CompletedGroup;
}

/** Eintrag des Papierkorbs (`trashView`, LOGIC.md 14): eine gelöschte Wurzel. */
export interface TrashEntry {
  kind: 'task' | 'project';
  id: Id;
  /** `updatedAt` der Wurzel. */
  deletedAt: Instant;
}

/** Glied einer Löschgruppe (`deletionGroup`, LOGIC.md 14). */
export interface RecordRef {
  type: RecordType;
  id: Id;
}

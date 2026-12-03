/**
 * Zustand des Planers aus dem Datenbestand – Gegenstück zu `buildPlannerState` in
 * android/.../ui/planner/PlannerModels.kt.
 */
import type { DataSnapshot, Id, LocalDate, LocalTime, Priority, Project, Section, Task } from '../../../core/model';
import { dayLoad, type DayLoad } from '../../../core/dayload';
import { resolveSettings } from '../../../core/settings';
import { instantToMs, localDate, msToInstant, timeToMs } from '../../../core/time';
import { indexTasks } from '../../../core/views';
import {
  daySegments,
  gridStartHour,
  groupCandidates,
  isBlockDone,
  minuteOfDay,
  newBlockMinutes,
  planningCandidates,
  visibleDays,
  type BlockSegment,
  type Candidate,
  type PlannerMode,
  type TrayGroup,
  type TraySort,
} from './planner';

/** Ein Stück eines Zeitblocks an einem Tag, mit dem, was der Block von seiner Aufgabe zeigt. */
export interface BlockUi {
  segment: BlockSegment;
  blockId: Id;
  taskId: Id;
  title: string;
  priority: Priority;
  completed: boolean;
  /** W25: the block itself is checked off (`doneAt` set); the task is not affected. */
  done: boolean;
  /** First displayed segment of the block (carries the check-off circle, W25). */
  primary: boolean;
  /** W27: where the task comes from (its own project and section, or the Inbox). */
  origin: BlockOrigin;
  /** Lokale Uhrzeit des Blockbeginns (auch wenn dieses Segment die Fortsetzung am Folgetag ist). */
  blockStartMin: number;
  /** Echte Dauer des ganzen Blocks in Minuten. */
  blockDurationMin: number;
  /** Schlüssel: ein Block kann an zwei Tagen je ein Segment haben. */
  key: string;
}

/**
 * W27: origin of a block's task. Names are user data as stored; the Inbox is a display text only.
 * A project that no longer exists counts as the Inbox (like the views); a section that no longer
 * exists or belongs to another project is left out.
 */
export type BlockOrigin =
  | { kind: 'inbox' }
  | { kind: 'project'; projectName: string; sectionName: string | null; color: string };

export function blockOrigin(task: Pick<Task, 'projectId' | 'sectionId'>, projects: ReadonlyMap<Id, Project>, sections: ReadonlyMap<Id, Section>): BlockOrigin {
  const project = task.projectId === null ? undefined : projects.get(task.projectId);
  if (project === undefined || project.deleted) return { kind: 'inbox' };
  const section = task.sectionId === null ? undefined : sections.get(task.sectionId);
  const sectionName = section !== undefined && !section.deleted && section.projectId === project.id ? section.name : null;
  return { kind: 'project', projectName: project.name, sectionName, color: project.color };
}

/** W24: start of the missed block in local date and time (for the tray hint). */
export interface MissedUi {
  date: LocalDate;
  time: LocalTime;
}

/** Deadline einer offenen Aufgabe an einem angezeigten Tag; `minute` `null` = ohne Uhrzeit. */
export interface DeadlineUi {
  taskId: Id;
  title: string;
  priority: Priority;
  dayIndex: number;
  minute: number | null;
}

/** Zeile der Einplan-Liste. */
export interface CandidateUi {
  taskId: Id;
  title: string;
  priority: Priority;
  /** Unteraufgabe direkt unter ihrer Elternaufgabe (eingerückt, W7). */
  indent: boolean;
  /** Titel der fehlenden Elternaufgabe als Vorsatz („Umzug › Kartons“). */
  parentTitle: string | null;
  /** Ordner: Projektname, `null` = Eingang. */
  folderName: string | null;
  /** Farbe des Projekts, `null` beim Eingang. */
  folderColor: string | null;
  /** Restzeit in Minuten (W10), `null` ohne `durationMin`. */
  remainingMin: number | null;
  deadlineDate: LocalDate | null;
  deadlineTime: LocalTime | null;
  overdue: boolean;
  /** Länge eines neuen Blocks für diese Aufgabe. */
  blockMin: number;
  /** W24: the task is missed; start of its missed block. */
  missed: MissedUi | null;
}

export interface PlannerState {
  mode: PlannerMode;
  days: LocalDate[];
  today: LocalDate;
  /** Lokale Uhrzeit von „jetzt“ als Minute des Tages (Jetzt-Linie, erstes Scrollen). */
  nowMinute: number;
  /** Erste Stunde des Rasters. */
  startHour: number;
  blocks: BlockUi[];
  /** Deadlines mit Uhrzeit: Linie im Raster. */
  timedDeadlines: DeadlineUi[];
  /** Deadlines ohne Uhrzeit je Tag: Markierung im Tageskopf. */
  dayDeadlines: DeadlineUi[][];
  /** Verplante Zeit und Kapazität je angezeigtem Tag (LOGIC.md 10). */
  dayLoads: DayLoad[];
  candidates: CandidateUi[];
  /** Ablage in Gruppen nach Ordner und Abschnitt (AP28); `null` bei Suche (flache Liste). */
  trayGroups: TrayGroup<CandidateUi>[] | null;
  /** Sortierung der Ablage (W7). */
  traySort: TraySort;
  query: string;
  defaultBlockMin: number;
  weekStart: 1 | 7;
  plannerStartHour: number;
  /** Spalte des heutigen Tages, falls er angezeigt wird, sonst `null`. */
  todayIndex: number | null;
}

function hhmm(minute: number): LocalTime {
  return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Gezeigt werden Blöcke, deren Aufgabe es gibt (nicht gelöscht; Unteraufgabe: Elternaufgabe
 * nicht gelöscht) – Blöcke erledigter Aufgaben blasser (UI-LEITFADEN „Planer“). Deadlines nur
 * von offenen Aufgaben.
 */
export function buildPlannerState(
  data: DataSnapshot,
  today: LocalDate,
  nowMs: number,
  zone: string,
  mode: PlannerMode,
  anchor: LocalDate,
  query: string,
  traySort: TraySort = 'deadline',
): PlannerState {
  const settings = resolveSettings(data.settings);
  const days = visibleDays(anchor, mode, settings.weekStart);
  const tasks = indexTasks(data.tasks);

  const exists = (task: Task): boolean => {
    if (task.deleted) return false;
    if (task.parentId === null) return true;
    return tasks.get(task.parentId)?.deleted === false;
  };
  const open = (task: Task): boolean => {
    if (!exists(task) || task.completedAt !== null) return false;
    if (task.parentId === null) return true;
    return tasks.get(task.parentId)?.completedAt === null;
  };

  const liveBlocks = data.timeBlocks.filter((b) => {
    const t = tasks.get(b.taskId);
    return t !== undefined && exists(t);
  });
  const projectsById = new Map(data.projects.map((p) => [p.id, p]));
  const sectionsById = new Map(data.sections.map((s) => [s.id, s]));
  const segments = daySegments(liveBlocks, days, zone);
  // First displayed segment per block (a block across midnight can have two).
  const firstDay = new Map<Id, number>();
  for (const s of segments) firstDay.set(s.block.id, Math.min(firstDay.get(s.block.id) ?? s.dayIndex, s.dayIndex));
  const blocks: BlockUi[] = segments.map((segment) => {
    const task = tasks.get(segment.block.taskId) as Task;
    return {
      segment,
      blockId: segment.block.id,
      taskId: segment.block.taskId,
      title: task.title,
      priority: task.priority,
      completed: task.completedAt !== null,
      done: isBlockDone(segment.block),
      primary: firstDay.get(segment.block.id) === segment.dayIndex,
      origin: blockOrigin(task, projectsById, sectionsById),
      blockStartMin: minuteOfDay(segment.block.startAt, zone),
      blockDurationMin: Math.trunc((instantToMs(segment.block.endAt) - instantToMs(segment.block.startAt)) / 60_000),
      key: `${segment.block.id}@${segment.dayIndex}`,
    };
  });

  const deadlines: DeadlineUi[] = [...tasks.values()]
    .filter((t) => open(t) && t.deadlineDate !== null && days.includes(t.deadlineDate))
    .sort(
      (a, b) =>
        compareText(a.deadlineTime ?? '￿', b.deadlineTime ?? '￿') ||
        a.priority - b.priority ||
        a.sortOrder - b.sortOrder ||
        compareText(a.id, b.id),
    )
    .map((t) => ({
      taskId: t.id,
      title: t.title,
      priority: t.priority,
      dayIndex: days.indexOf(t.deadlineDate as LocalDate),
      minute: t.deadlineTime === null ? null : timeToMs(t.deadlineTime) / 60_000,
    }));
  const timed = deadlines.filter((d) => d.minute !== null);

  const projects = new Map(data.projects.filter((p) => !p.deleted).map((p) => [p.id, p]));
  const raw = planningCandidates(data, today, days, zone, query, traySort, nowMs);
  const candidates: CandidateUi[] = raw.map(
    ({ task, indent, parentTitle, remainingMin, missed }) => {
      const project = task.projectId !== null ? projects.get(task.projectId) : undefined;
      return {
        taskId: task.id,
        title: task.title,
        priority: task.priority,
        indent,
        parentTitle,
        folderName: project?.name ?? null,
        folderColor: project?.color ?? null,
        remainingMin,
        deadlineDate: task.deadlineDate,
        deadlineTime: task.deadlineTime,
        overdue: task.deadlineDate !== null && task.deadlineDate < today,
        blockMin: newBlockMinutes(data, task.id, settings.defaultBlockMin, nowMs),
        missed: missed === null ? null : { date: localDate(missed.startAt, zone), time: hhmm(minuteOfDay(missed.startAt, zone)) },
      };
    },
  );
  // AP28 (W15): ohne Suchtext in Gruppen nach Ordner und Abschnitt; mit Suchtext flach.
  const uiById = new Map(candidates.map((c) => [c.taskId, c]));
  const toUi = (group: TrayGroup<Candidate>): TrayGroup<CandidateUi> => ({
    ...group,
    items: group.items.map((c) => uiById.get(c.task.id) as CandidateUi),
    sections: group.sections.map(toUi),
  });
  const trayGroups = query.trim() === '' ? groupCandidates(data, raw).map(toUi) : null;

  const todayIndex = days.indexOf(today);
  return {
    mode,
    days,
    today,
    nowMinute: minuteOfDay(msToInstant(nowMs), zone),
    startHour: gridStartHour(settings.plannerStartHour, [
      ...blocks.map((b) => b.segment.startMin),
      ...timed.map((d) => d.minute as number),
    ]),
    blocks,
    timedDeadlines: timed,
    dayDeadlines: days.map((_, i) => deadlines.filter((d) => d.dayIndex === i && d.minute === null)),
    dayLoads: days.map((d) => dayLoad(data, d, zone)),
    candidates,
    trayGroups,
    traySort,
    query,
    defaultBlockMin: settings.defaultBlockMin,
    weekStart: settings.weekStart,
    plannerStartHour: settings.plannerStartHour,
    todayIndex: todayIndex >= 0 ? todayIndex : null,
  };
}

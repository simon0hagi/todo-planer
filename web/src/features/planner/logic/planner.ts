/*
 * Reine Logik des Planers (keine Uhr, kein React): Tage, Raster, Segmente, Spalten.
 * Gegenstück zu android/.../domain/planner/PlannerLogic.kt – gleiche Regeln, gleiche Testfälle.
 *
 * Regel für Zeitzonen und Sommerzeit ("Wanduhr-Raster"):
 * - Das Raster zeigt jeden Tag als 24 Stunden lokaler Uhrzeit (0:00–24:00), auch die Tage mit
 *   23 oder 25 echten Stunden. Die Lage eines Zeitpunkts im Raster ist seine lokale Uhrzeit.
 * - Raster → Zeitpunkt (Ablegen, Verschieben, Dialog): `localToMs`. Gibt es die Uhrzeit nicht
 *   (Frühjahr, 02:00–03:00), gilt die um die Lücke spätere Zeit (02:15 → 03:15). Gibt es sie
 *   doppelt (Herbst), gilt die erste. Das entspricht LOGIC.md, Abschnitt 3.
 * - Verschieben erhält die echte Dauer (`endAt - startAt`). Ein neuer Block bekommt die Dauer
 *   in echten Minuten ab seinem Beginn.
 * - Die gezeichnete Höhe ist die Differenz der lokalen Uhrzeiten. Am 23-h-Tag wirkt ein Block
 *   über die Lücke also 1 h länger, am 25-h-Tag 1 h kürzer, als er dauert. Läge das lokale Ende
 *   dadurch nicht nach dem lokalen Beginn (nur in der doppelten Stunde möglich), wird die echte
 *   Dauer gezeichnet.
 * - Ein Block über Mitternacht erscheint an jedem Tag, den er berührt: am Starttag bis 24:00,
 *   am Folgetag ab 0:00. Endet er genau um 0:00, erscheint er am Folgetag nicht.
 */
import type { DataSnapshot, Id, Instant, LocalDate, Task, TimeBlock } from '../../../core/model';
import { addDays, instantToMs, isoWeekday, localDate, localTimeOfDayMs, localToMs, msToInstant, toEpochDay } from '../../../core/time';
import { indexTasks, isStarted, isVisible } from '../../../core/views';
import { effectiveDuration, remainingDuration } from '../../../core/duration';

export const SNAP_MIN = 15;
export const MINUTES_PER_DAY = 1440;
export const MIN_BLOCK_MIN = 15;
export const MAX_BLOCK_MIN = 1440;

const MS_PER_MIN = 60_000;
const MS_PER_DAY = 86_400_000;

export type PlannerMode = 'day' | 'threeDays' | 'week';

export const DAY_COUNT: Record<PlannerMode, number> = { day: 1, threeDays: 3, week: 7 };

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** Rundet auf das nächste Vielfache von `step` (halbe Schritte nach oben). Ganz- und Kommazahlen. */
export function snapMinutes(minutes: number, step: number = SNAP_MIN): number {
  // `+ 0` macht aus −0 eine 0.
  return Math.round(minutes / step) * step + 0;
}

/** Lokale Uhrzeit von `instant` als Minute des Tages (0–1439). */
export function minuteOfDay(instant: Instant, zone: string): number {
  return Math.floor(localTimeOfDayMs(instant, zone) / MS_PER_MIN);
}

function hhmm(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
}

/** Tag + Minute (beliebig, auch ≥ 1440) als lokales Datum + Minute 0–1439. */
function normalize(date: LocalDate, minute: number): [LocalDate, number] {
  const days = Math.floor(minute / MINUTES_PER_DAY);
  return [addDays(date, days), minute - days * MINUTES_PER_DAY];
}

/**
 * Zeitpunkt zu Tag und Minute im Raster (`minute` 0–1440; 1440 = 0:00 des Folgetags).
 * Lücke → spätere Zeit, doppelte Stunde → erste (siehe Kopf der Datei).
 */
export function resolveLocalMs(date: LocalDate, minute: number, zone: string): number {
  const [d, m] = normalize(date, minute);
  return localToMs(d, hhmm(m), zone);
}

export function resolveLocal(date: LocalDate, minute: number, zone: string): Instant {
  return msToInstant(resolveLocalMs(date, minute, zone));
}

/** Abstand der Zone zu UTC zum Zeitpunkt `ms` (nur über die öffentlichen Hilfen aus core/time). */
function offsetAt(ms: number, zone: string): number {
  const instant = msToInstant(ms);
  return toEpochDay(localDate(instant, zone)) * MS_PER_DAY + localTimeOfDayMs(instant, zone) - ms;
}

/** Wie `resolveLocalMs`, aber bei doppelter Uhrzeit das zweite Vorkommen (`withLaterOffsetAtOverlap`). */
function resolveLocalLaterMs(date: LocalDate, minute: number, zone: string): number {
  const earlier = resolveLocalMs(date, minute, zone);
  const [d, m] = normalize(date, minute);
  const wall = toEpochDay(d) * MS_PER_DAY + m * MS_PER_MIN;
  const candidate = wall - offsetAt(wall + MS_PER_DAY, zone);
  if (candidate > earlier && candidate - earlier <= MS_PER_DAY && offsetAt(candidate, zone) + candidate === wall) return candidate;
  return earlier;
}

/**
 * Ende eines Blocks, wenn sein unterer Rand auf `minute` am Tag `date` gezogen wird. Liegt das
 * so bestimmte Ende nicht nach `start` (doppelte Stunde), gilt das zweite Vorkommen der Uhrzeit;
 * das Ergebnis liegt immer MIN_BLOCK_MIN bis MAX_BLOCK_MIN Minuten nach `start`.
 */
export function resolveEnd(start: Instant, date: LocalDate, minute: number, zone: string): Instant {
  const startMs = instantToMs(start);
  let end = resolveLocalMs(date, minute, zone);
  if (end <= startMs) end = resolveLocalLaterMs(date, minute, zone);
  return msToInstant(clamp(end, startMs + MIN_BLOCK_MIN * MS_PER_MIN, startMs + MAX_BLOCK_MIN * MS_PER_MIN));
}

/** Erster Tag der Woche von `date`; `weekStart` 1 = Montag, 7 = Sonntag. */
export function weekStartOf(date: LocalDate, weekStart: number): LocalDate {
  const first = weekStart === 7 ? 7 : 1;
  return addDays(date, -((isoWeekday(date) - first + 7) % 7));
}

/** Angezeigte Tage: Tag = `anchor`; 3 Tage = ab `anchor`; Woche = die Woche, in der `anchor` liegt. */
export function visibleDays(anchor: LocalDate, mode: PlannerMode, weekStart: number): LocalDate[] {
  const first = mode === 'week' ? weekStartOf(anchor, weekStart) : anchor;
  return Array.from({ length: DAY_COUNT[mode] }, (_, i) => addDays(first, i));
}

/** Schritt beim Blättern in Tagen: Tag 1, 3 Tage 1 (W22), Woche 7. */
export const SHIFT_DAYS: Record<PlannerMode, number> = { day: 1, threeDays: 1, week: 7 };

/** Anker nach „vor“ (`direction` = 1) bzw. „zurück“ (−1); die 3-Tage-Ansicht rückt um einen Tag (W22). */
export function shiftAnchor(anchor: LocalDate, mode: PlannerMode, direction: number): LocalDate {
  return addDays(anchor, SHIFT_DAYS[mode] * direction);
}

/** Der Teil eines Blocks, der an einem Tag liegt. Minuten sind lokale Uhrzeit (0–1440). */
export interface BlockSegment {
  block: TimeBlock;
  dayIndex: number;
  startMin: number;
  endMin: number;
  /** Der Block beginnt an diesem Tag (sonst Fortsetzung vom Vortag). */
  startsHere: boolean;
  /** Der Block endet an diesem Tag (sonst geht er über Mitternacht weiter). */
  endsHere: boolean;
  column: number;
  columnCount: number;
}

/**
 * Segmente aller nicht gelöschten `blocks` an den `days`, mit Spalten für Überlappungen.
 * Sortiert nach Tag, dann wie `assignColumns`.
 */
export function daySegments(blocks: readonly TimeBlock[], days: readonly LocalDate[], zone: string): BlockSegment[] {
  const result: BlockSegment[] = [];
  days.forEach((day, index) => {
    const dayStart = resolveLocalMs(day, 0, zone);
    const dayEnd = resolveLocalMs(addDays(day, 1), 0, zone);
    const ofDay: BlockSegment[] = [];
    for (const block of blocks) {
      const startMs = instantToMs(block.startAt);
      const endMs = instantToMs(block.endAt);
      if (block.deleted || !(endMs > startMs)) continue;
      if (!(startMs < dayEnd) || !(endMs > dayStart)) continue;
      const startsHere = startMs >= dayStart;
      const endsHere = endMs <= dayEnd;
      const startMin = startsHere ? minuteOfDay(block.startAt, zone) : 0;
      let endMin = !endsHere || endMs === dayEnd ? MINUTES_PER_DAY : minuteOfDay(block.endAt, zone);
      if (endMin <= startMin) {
        // Nur in der doppelten Herbststunde: echte Dauer zeichnen.
        const from = startsHere ? startMs : dayStart;
        const real = Math.trunc((endMs - from) / MS_PER_MIN);
        endMin = Math.min(startMin + Math.max(real, 1), MINUTES_PER_DAY);
      }
      ofDay.push({ block, dayIndex: index, startMin, endMin, startsHere, endsHere, column: 0, columnCount: 1 });
    }
    result.push(...assignColumns(ofDay));
  });
  return result;
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Verteilt die Segmente eines Tages auf Spalten: Segmente, die sich (direkt oder über andere)
 * überlappen, bilden eine Gruppe und teilen sich die Breite; jedes bekommt die erste freie Spalte.
 * Für die Überlappung zählt eine Mindesthöhe von `minVisibleMin`, damit auch sehr kurze Blöcke
 * nebeneinander statt übereinander stehen.
 */
export function assignColumns(segments: readonly BlockSegment[], minVisibleMin: number = MIN_BLOCK_MIN): BlockSegment[] {
  const end = (s: BlockSegment) => Math.max(s.endMin, s.startMin + minVisibleMin);
  const sorted = [...segments].sort((a, b) => a.startMin - b.startMin || end(b) - end(a) || compareText(a.block.id, b.block.id));
  const result: BlockSegment[] = [];
  let group: BlockSegment[] = [];
  let columnEnds: number[] = [];
  let groupEnd = Number.NEGATIVE_INFINITY;

  const flush = () => {
    const count = columnEnds.length;
    for (const s of group) result.push({ ...s, columnCount: count });
    group = [];
    columnEnds = [];
  };

  for (const segment of sorted) {
    if (group.length > 0 && segment.startMin >= groupEnd) flush();
    let column = columnEnds.findIndex((e) => e <= segment.startMin);
    if (column < 0) {
      column = columnEnds.length;
      columnEnds.push(end(segment));
    } else {
      columnEnds[column] = end(segment);
    }
    groupEnd = group.length === 0 ? end(segment) : Math.max(groupEnd, end(segment));
    group.push({ ...segment, column });
  }
  if (group.length > 0) flush();
  return result;
}

/** Dauer in Minuten für einen neuen Block: `durationMin` der Aufgabe, sonst die Vorgabe. */
export function newBlockDuration(task: Pick<Task, 'durationMin'>, defaultBlockMin: number): number {
  return clamp(task.durationMin ?? defaultBlockMin, 1, MAX_BLOCK_MIN);
}

export interface BlockRange {
  startAt: Instant;
  endAt: Instant;
}

/** Beginn und Ende eines neuen Blocks, der an `date` bei `startMin` abgelegt wird. */
export function newBlockRange(date: LocalDate, startMin: number, durationMin: number, zone: string): BlockRange {
  const start = resolveLocalMs(date, clamp(startMin, 0, MINUTES_PER_DAY - 1), zone);
  return { startAt: msToInstant(start), endAt: msToInstant(start + clamp(durationMin, 1, MAX_BLOCK_MIN) * MS_PER_MIN) };
}

/**
 * Neuer Beginn und neues Ende, wenn ein Block um `dayDelta` Tage und `minuteDelta` Minuten
 * verschoben wird (gerechnet in lokaler Uhrzeit ab seinem Beginn). Der neue Beginn rastet auf
 * SNAP_MIN ein und bleibt innerhalb seines Tages (0:00–23:45); die echte Dauer bleibt.
 */
export function movedBlockRange(block: Pick<TimeBlock, 'startAt' | 'endAt'>, dayDelta: number, minuteDelta: number, zone: string): BlockRange {
  const date = addDays(localDate(block.startAt, zone), dayDelta);
  const minute = clamp(snapMinutes(minuteOfDay(block.startAt, zone) + minuteDelta), 0, MINUTES_PER_DAY - SNAP_MIN);
  const start = resolveLocalMs(date, minute, zone);
  return { startAt: msToInstant(start), endAt: msToInstant(start + instantToMs(block.endAt) - instantToMs(block.startAt)) };
}

/** Erste Stunde des Rasters: `plannerStartHour`, früher nur, wenn sonst etwas abgeschnitten würde. */
export function gridStartHour(plannerStartHour: number, earliestMinutes: Iterable<number>): number {
  let earliest: number | null = null;
  for (const m of earliestMinutes) earliest = earliest === null ? m : Math.min(earliest, m);
  if (earliest === null) return clamp(plannerStartHour, 0, 23);
  return clamp(Math.min(plannerStartHour, Math.floor(earliest / 60)), 0, 23);
}

/**
 * Vorschlag für den Beginn im Dialog „Einplanen …“: heute die nächste volle Viertelstunde
 * (höchstens 23:45), sonst 9:00 bzw. die erste Stunde des Planers, wenn die später liegt.
 */
export function suggestedStartMinute(date: LocalDate, today: LocalDate, nowMinute: number, plannerStartHour: number): number {
  if (date === today) return Math.min(Math.floor((nowMinute + SNAP_MIN) / SNAP_MIN) * SNAP_MIN, MINUTES_PER_DAY - SNAP_MIN);
  return Math.max(plannerStartHour, 9) * 60;
}

/** Sortierung der Ablage (AP27, W7): „Deadline“ (Vorgabe) oder „Priorität“. */
export type TraySort = 'deadline' | 'priority';
export const TRAY_SORTS: readonly TraySort[] = ['deadline', 'priority'];

export interface Candidate {
  task: Task;
  /** Unteraufgabe direkt unter ihrer Elternaufgabe (eingerückt). */
  indent: boolean;
  /** Titel der Elternaufgabe, wenn sie nicht in der Liste steht („Umzug › Kartons“). */
  parentTitle: string | null;
  /** Restzeit in Minuten (`remainingDuration`, W16) bei Aufgaben mit wirksamer Dauer, sonst `null`. */
  remainingMin: number | null;
  /** W24: the missed block (not checked off, ends last) if the task is missed, otherwise `null`. */
  missed: TimeBlock | null;
}

/** Länge eines Blocks in Minuten (echte Dauer). */
export function blockMinutes(block: Pick<TimeBlock, 'startAt' | 'endAt'>): number {
  return Math.max(0, Math.round((instantToMs(block.endAt) - instantToMs(block.startAt)) / MS_PER_MIN));
}

/** W25: the block is checked off (`doneAt` set). `?? null`: records kept from older versions may lack the field. */
export function isBlockDone(block: Pick<TimeBlock, 'doneAt'>): boolean {
  return (block.doneAt ?? null) !== null;
}

/** Later end first, then later start, then id: the block that “ends last”. */
function endsLater(a: TimeBlock, b: TimeBlock): boolean {
  const ea = instantToMs(a.endAt);
  const eb = instantToMs(b.endAt);
  if (ea !== eb) return ea > eb;
  const sa = instantToMs(a.startAt);
  const sb = instantToMs(b.startAt);
  if (sa !== sb) return sa > sb;
  return compareText(a.id, b.id) > 0;
}

/**
 * Missed blocks per task (W24, UI-GUIDE “Requirements for AP32”): a task is missed if it has at least
 * one own non-deleted block, all these blocks are over (`endAt` ≤ now; a running block is not over)
 * and at least one of them is not checked off (W25). Only the task's own blocks count, also for
 * parent tasks. The value is the not-checked-off block that ends last. Whether the task itself is a
 * tray candidate (visible, started, open, folder) is decided by the caller.
 */
export function missedBlocks(blocks: readonly TimeBlock[], nowMs: number): Map<Id, TimeBlock> {
  const future = new Set<Id>();
  const last = new Map<Id, TimeBlock>();
  for (const b of blocks) {
    if (b.deleted) continue;
    if (instantToMs(b.endAt) > nowMs) {
      future.add(b.taskId);
      continue;
    }
    if (isBlockDone(b)) continue;
    const current = last.get(b.taskId);
    if (current === undefined || endsLater(b, current)) last.set(b.taskId, b);
  }
  for (const id of future) last.delete(id);
  return last;
}

/** The missed block of one task (see `missedBlocks`), or `null`. */
export function missedBlock(blocks: readonly TimeBlock[], taskId: Id, nowMs: number): TimeBlock | null {
  return missedBlocks(
    blocks.filter((b) => b.taskId === taskId),
    nowMs,
  ).get(taskId) ?? null;
}

/**
 * Länge eines neuen Blocks aus der Ablage: die Restzeit (`remainingDuration`, LOGIC.md 18), solange
 * sie größer als 0 ist; sonst bei einer verpassten Aufgabe (W24, nur mit `nowMs`) die Länge des
 * verpassten Blocks, der zuletzt endet; ohne wirksame Dauer die Vorgabe `defaultBlockMin`; ist schon
 * alles eingeplant (Restzeit 0, nur über die Suche erreichbar), die wirksame Dauer. Höchstens 24 h.
 */
export function newBlockMinutes(data: DataSnapshot, taskId: Id, defaultBlockMin: number, nowMs: number | null = null): number {
  const remaining = remainingDuration(data, taskId);
  if (remaining !== null && remaining > 0) return clamp(remaining, 1, MAX_BLOCK_MIN);
  const missed = nowMs === null ? null : missedBlock(data.timeBlocks, taskId, nowMs);
  if (missed !== null) return clamp(blockMinutes(missed), 1, MAX_BLOCK_MIN);
  return clamp(effectiveDuration(data, taskId) ?? defaultBlockMin, 1, MAX_BLOCK_MIN);
}

/**
 * Aufgaben für die Ablage „Einplanen“ (UI-LEITFADEN, Vorgaben für AP27 und AP29).
 *
 * Ohne Suchtext: alle sichtbaren, am Tag `today` gestarteten offenen Aufgaben **und Unteraufgaben**
 * aus dem Eingang und nicht archivierten Projekten, mit oder ohne Deadline. Ausgenommen sind
 * Aufgaben mit wirksamer Dauer und Restzeit 0 (`remainingDuration`, zählt bei einer Hauptaufgabe
 * auch Blöcke ihrer Unteraufgaben), und Aufgaben ohne wirksame Dauer, die an einem der angezeigten
 * `days` schon einen Block haben (Tag des lokalen Beginns). Sortiert nach `sort`; Unteraufgaben stehen direkt unter ihrer Elternaufgabe,
 * fehlt diese, mit ihrem Titel als Vorsatz an ihrem eigenen Sortierplatz.
 *
 * Mit Suchtext: alle sichtbaren, gestarteten Aufgaben, deren Titel ihn enthält (auch schon
 * eingeplante, damit eine Aufgabe einen weiteren Block bekommen kann), nach Titel sortiert.
 *
 * W24 (with `nowMs`): a missed task (`missedBlocks`) is in the tray even if the rules above would
 * exclude it (remaining time 0, or without duration already a block on a displayed day); it carries
 * its missed block, also in the search.
 */
export function planningCandidates(
  data: DataSnapshot,
  today: LocalDate,
  days: readonly LocalDate[],
  zone: string,
  query = '',
  sort: TraySort = 'deadline',
  nowMs: number | null = null,
): Candidate[] {
  const byId = indexTasks(data.tasks);
  const visible = (t: Task) => isVisible(t, byId) && isStarted(t, byId, today);
  const parentTitleOf = (t: Task) => (t.parentId === null ? null : (byId.get(t.parentId)?.title ?? null));
  const missed = nowMs === null ? new Map<Id, TimeBlock>() : missedBlocks(data.timeBlocks, nowMs);
  const missedOf = (t: Task) => missed.get(t.id) ?? null;

  const needle = query.trim().toLowerCase();
  if (needle !== '') {
    return [...byId.values()]
      .filter((t) => visible(t) && t.title.toLowerCase().includes(needle))
      .sort((a, b) => compareText(a.title.toLowerCase(), b.title.toLowerCase()) || compareText(a.id, b.id))
      .map((task) => ({ task, indent: false, parentTitle: parentTitleOf(task), remainingMin: remainingDuration(data, task.id), missed: missedOf(task) }));
  }

  // Ordner: Eingang zuerst, dann Projekte in ihrer Reihenfolge; archivierte und gelöschte fehlen.
  const projects = data.projects
    .filter((p) => !p.deleted && !p.archived)
    .sort((a, b) => a.sortOrder - b.sortOrder || compareText(a.id, b.id));
  const folderRank = new Map<Id | null, number>([[null, 0]]);
  projects.forEach((p, i) => folderRank.set(p.id, i + 1));

  const daySet = new Set(days);
  const plannedInView = new Set<Id>();
  for (const b of data.timeBlocks) if (!b.deleted && daySet.has(localDate(b.startAt, zone))) plannedInView.add(b.taskId);

  const remaining = new Map<Id, number | null>();
  const included = [...byId.values()].filter((t) => {
    if (!visible(t) || !folderRank.has(t.projectId)) return false;
    const rest = remainingDuration(data, t.id);
    remaining.set(t.id, rest);
    if (missed.has(t.id)) return true;
    return rest === null ? !plannedInView.has(t.id) : rest > 0;
  });

  const byDeadline = (a: Task, b: Task): number => {
    const overdueA = a.deadlineDate !== null && a.deadlineDate < today ? 0 : 1;
    const overdueB = b.deadlineDate !== null && b.deadlineDate < today ? 0 : 1;
    return (
      overdueA - overdueB ||
      (a.deadlineDate === null ? 1 : 0) - (b.deadlineDate === null ? 1 : 0) ||
      compareText(a.deadlineDate ?? '', b.deadlineDate ?? '') ||
      a.priority - b.priority ||
      (folderRank.get(a.projectId) ?? 0) - (folderRank.get(b.projectId) ?? 0) ||
      a.sortOrder - b.sortOrder ||
      compareText(a.id, b.id)
    );
  };
  const compare = sort === 'priority' ? (a: Task, b: Task) => a.priority - b.priority || byDeadline(a, b) : byDeadline;

  const ids = new Set(included.map((t) => t.id));
  const children = new Map<Id, Task[]>();
  const top: Task[] = [];
  for (const t of included) {
    if (t.parentId !== null && ids.has(t.parentId)) {
      const list = children.get(t.parentId) ?? [];
      list.push(t);
      children.set(t.parentId, list);
    } else top.push(t);
  }
  const result: Candidate[] = [];
  for (const t of top.sort(compare)) {
    result.push({ task: t, indent: false, parentTitle: parentTitleOf(t), remainingMin: remaining.get(t.id) ?? null, missed: missedOf(t) });
    for (const c of (children.get(t.id) ?? []).sort(compare)) {
      result.push({ task: c, indent: true, parentTitle: null, remainingMin: remaining.get(c.id) ?? null, missed: missedOf(c) });
    }
  }
  return result;
}

/** Schlüssel des Eingangs beim Merken von auf/zu (AP28, W15); sonst Projekt- bzw. Abschnitts-id. */
export const INBOX_GROUP_KEY = 'inbox';

/** Gruppe der Ablage (AP28, W15): Ordner (Eingang bzw. Projekt) oder Abschnitt darin. */
export interface TrayGroup<T> {
  /** `inbox`, Projekt- bzw. Abschnitts-id; Schlüssel für auf/zu. */
  key: string;
  kind: 'inbox' | 'project' | 'section';
  /** Projekt- bzw. Abschnittsname; beim Eingang leer (die Oberfläche zeigt „Eingang“). */
  name: string;
  /** Farbschlüssel des Projekts; `null` beim Eingang und bei Abschnitten. */
  color: string | null;
  /** Einträge ohne Abschnitt (Ordner) bzw. des Abschnitts, in der Reihenfolge der Ablage. */
  items: T[];
  /** Nur bei Ordnern: Abschnitte mit Einträgen, in Abschnitts-Reihenfolge. */
  sections: TrayGroup<T>[];
  /** Anzahl der Einträge, beim Ordner samt seiner Abschnitte. */
  count: number;
}

/**
 * Gruppiert die Ablage (AP28, W15): Eingang zuerst, dann die nicht archivierten Projekte in ihrer
 * Reihenfolge; im Projekt zuerst die Aufgaben ohne Abschnitt, dann je Abschnitt eine Untergruppe in
 * Abschnitts-Reihenfolge. Gruppen ohne Einträge fehlen. Eine Unteraufgabe gehört in die Gruppe ihrer
 * Elternaufgabe (auch wenn diese nicht in der Ablage steht). Innerhalb einer Gruppe bleibt die
 * Reihenfolge von `candidates` (Sortierung aus `planningCandidates`, deren Ordner-Kriterium in einer
 * Gruppe nichts mehr bewirkt). Abschnitte, die es nicht (mehr) gibt, zählen als „ohne Abschnitt“.
 */
export function groupCandidates(data: DataSnapshot, candidates: readonly Candidate[]): TrayGroup<Candidate>[] {
  const byId = indexTasks(data.tasks);
  const projects = data.projects
    .filter((p) => !p.deleted && !p.archived)
    .sort((a, b) => a.sortOrder - b.sortOrder || compareText(a.id, b.id));
  const activeProjects = new Set(projects.map((p) => p.id));
  const sections = new Map(data.sections.filter((s) => !s.deleted && activeProjects.has(s.projectId)).map((s) => [s.id, s]));

  // Ort einer Aufgabe: Projekt und Abschnitt der Elternaufgabe, sonst die eigenen.
  const folderItems = new Map<Id | null, Candidate[]>();
  const sectionItems = new Map<Id, Candidate[]>();
  for (const c of candidates) {
    const parent = c.task.parentId === null ? undefined : byId.get(c.task.parentId);
    const owner = parent !== undefined && (parent.projectId === null || activeProjects.has(parent.projectId)) ? parent : c.task;
    const projectId = owner.projectId;
    if (projectId !== null && !activeProjects.has(projectId)) continue;
    const section = owner.sectionId === null ? undefined : sections.get(owner.sectionId);
    if (projectId !== null && section !== undefined && section.projectId === projectId) {
      const list = sectionItems.get(section.id) ?? [];
      list.push(c);
      sectionItems.set(section.id, list);
    } else {
      const list = folderItems.get(projectId) ?? [];
      list.push(c);
      folderItems.set(projectId, list);
    }
  }

  const result: TrayGroup<Candidate>[] = [];
  const inbox = folderItems.get(null) ?? [];
  if (inbox.length > 0) result.push({ key: INBOX_GROUP_KEY, kind: 'inbox', name: '', color: null, items: inbox, sections: [], count: inbox.length });
  for (const p of projects) {
    const own = folderItems.get(p.id) ?? [];
    const subgroups: TrayGroup<Candidate>[] = [...sections.values()]
      .filter((s) => s.projectId === p.id && (sectionItems.get(s.id)?.length ?? 0) > 0)
      .sort((a, b) => a.sortOrder - b.sortOrder || compareText(a.id, b.id))
      .map((s) => {
        const items = sectionItems.get(s.id) ?? [];
        return { key: s.id, kind: 'section', name: s.name, color: null, items, sections: [], count: items.length };
      });
    const count = own.length + subgroups.reduce((n, g) => n + g.count, 0);
    if (count > 0) result.push({ key: p.id, kind: 'project', name: p.name, color: p.color, items: own, sections: subgroups, count });
  }
  return result;
}

/** Gemerkte zugeklappte Gruppen (AP28): JSON-Liste von Schlüsseln; Unlesbares → keine. */
export function parseCollapsedKeys(raw: string | null): Set<string> {
  if (raw === null || raw === '') return new Set();
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? new Set(value.filter((k): k is string => typeof k === 'string' && k !== '')) : new Set();
  } catch {
    return new Set();
  }
}

export function serializeCollapsedKeys(keys: ReadonlySet<string>): string {
  return JSON.stringify([...keys].sort());
}

/**
 * Klappt `key` auf bzw. zu. Mit `known` (alle Schlüssel, die es noch gibt) fallen gemerkte
 * Schlüssel gelöschter Ordner und Abschnitte weg, damit die Liste nicht wächst.
 */
export function toggleCollapsedKey(keys: ReadonlySet<string>, key: string, known?: ReadonlySet<string>): Set<string> {
  const next = new Set([...keys].filter((k) => known === undefined || known.has(k) || k === key));
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
}

/** Alle Schlüssel, die es noch gibt: Eingang, nicht gelöschte Projekte (auch archivierte) und Abschnitte. */
export function knownGroupKeys(data: DataSnapshot): Set<string> {
  const keys = new Set<string>([INBOX_GROUP_KEY]);
  for (const p of data.projects) if (!p.deleted) keys.add(p.id);
  for (const s of data.sections) if (!s.deleted) keys.add(s.id);
  return keys;
}

/** Erste Länge beim Aufteilen (W10): 15-min-Schritte, 15 min bis Blocklänge − 15 min. */
export function splitOptions(blockMin: number): number[] {
  const result: number[] = [];
  for (let m = SNAP_MIN; m <= blockMin - SNAP_MIN; m += SNAP_MIN) result.push(m);
  return result;
}

/** Vorgabe beim Aufteilen: die Hälfte, auf 15 min gerundet, innerhalb der erlaubten Werte. */
export function defaultSplitMinutes(blockMin: number): number | null {
  const options = splitOptions(blockMin);
  if (options.length === 0) return null;
  const half = Math.round(blockMin / 2 / SNAP_MIN) * SNAP_MIN;
  return clamp(half, options[0] as number, options[options.length - 1] as number);
}

/**
 * „Aufteilen …“ (W10): Der Block wird auf `firstMin` gekürzt, der Rest geht über die Restzeit in die
 * Ablage. Hat die Aufgabe keine wirksame Dauer (W16: weder eigene noch Summe der Unteraufgaben), wird
 * `durationMin` auf die bisherige Blocklänge gesetzt. Liefert die Änderungen (Block, ggf. Aufgabe)
 * oder `[]`, wenn `firstMin` nicht erlaubt ist.
 */
export function splitBlockChanges(data: DataSnapshot, block: TimeBlock, task: Task, firstMin: number): (TimeBlock | Task)[] {
  const length = blockMinutes(block);
  if (!splitOptions(length).includes(firstMin)) return [];
  const shortened: TimeBlock = { ...block, endAt: msToInstant(instantToMs(block.startAt) + firstMin * MS_PER_MIN) };
  return effectiveDuration(data, task.id) === null ? [shortened, { ...task, durationMin: length }] : [shortened];
}

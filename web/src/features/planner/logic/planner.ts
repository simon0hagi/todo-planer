/*
 * Reine Logik des Planers (keine Uhr, kein React): Tage, Raster, Segmente, Spalten.
 * Gegenstück zu android/.../domain/planner/PlannerLogic.kt – gleiche Regeln, gleiche Testfälle.
 *
 * Regel für Zeitzonen und Sommerzeit ("Wanduhr-Raster"):
 * - Das Raster zeigt jeden Tag als 24 Stunden lokaler Uhrzeit (0:00–24:00), auch die Tage mit
 *   23 oder 25 echten Stunden. Die Lage eines Zeitpunkts im Raster ist seine lokale Uhrzeit.
 * - Raster → Zeitpunkt (Ablegen, Verschieben, Dialog): `localToMs`. Gibt es die Uhrzeit nicht
 *   (Frühjahr, 02:00–03:00), gilt die um die Lücke spätere Zeit (02:15 → 03:15). Gibt es sie
 *   doppelt (Herbst), gilt die erste. Das entspricht LOGIK.md, Abschnitt 3.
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
import { inboxView, indexTasks, isStarted, isVisible, todayView } from '../../../core/views';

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

/** Anker nach „vor“ (`direction` = 1) bzw. „zurück“ (−1): um so viele Tage, wie angezeigt werden. */
export function shiftAnchor(anchor: LocalDate, mode: PlannerMode, direction: number): LocalDate {
  return addDays(anchor, DAY_COUNT[mode] * direction);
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

export type CandidateGroup = 'overdue' | 'today' | 'dueInView' | 'inbox' | 'search';

export interface Candidate {
  task: Task;
  group: CandidateGroup;
}

/**
 * Aufgaben für die Einplan-Liste.
 *
 * Ohne Suchtext: sichtbare Aufgaben aus Überfällig, Heute, mit Deadline an einem der angezeigten
 * `days` und aus dem Eingang (in dieser Reihenfolge, jede nur einmal) – ohne solche, die an einem
 * der angezeigten Tage schon einen Block haben (es zählt der Tag des lokalen Beginns).
 *
 * Mit Suchtext: alle sichtbaren Aufgaben, deren Titel ihn enthält (auch schon eingeplante, damit
 * eine Aufgabe einen weiteren Block bekommen kann), nach Titel sortiert.
 *
 * In beiden Fällen nur Aufgaben, die am Tag `today` gestartet sind („Sichtbar ab“, LOGIK.md 16).
 * Schon vorhandene Zeitblöcke nicht gestarteter Aufgaben zeigt das Raster weiter.
 */
export function planningCandidates(
  data: DataSnapshot,
  today: LocalDate,
  days: readonly LocalDate[],
  zone: string,
  query = '',
): Candidate[] {
  const byId = indexTasks(data.tasks);
  const visible = (t: Task) => isVisible(t, byId) && isStarted(t, byId, today);

  const needle = query.trim().toLowerCase();
  if (needle !== '') {
    return [...byId.values()]
      .filter((t) => visible(t) && t.title.toLowerCase().includes(needle))
      .sort((a, b) => compareText(a.title.toLowerCase(), b.title.toLowerCase()) || compareText(a.id, b.id))
      .map((task) => ({ task, group: 'search' as const }));
  }

  const daySet = new Set(days);
  const planned = new Set<Id>();
  for (const b of data.timeBlocks) if (!b.deleted && daySet.has(localDate(b.startAt, zone))) planned.add(b.taskId);
  const lists = todayView(data, today, zone);
  const dueInView = [...byId.values()]
    .filter((t) => visible(t) && t.deadlineDate !== null && daySet.has(t.deadlineDate))
    .sort(
      (a, b) =>
        compareText(a.deadlineDate ?? '', b.deadlineDate ?? '') || a.priority - b.priority || a.sortOrder - b.sortOrder || compareText(a.id, b.id),
    )
    .map((t) => t.id);

  const seen = new Set<Id>();
  const result: Candidate[] = [];
  const add = (ids: readonly Id[], group: CandidateGroup) => {
    for (const id of ids) {
      const task = byId.get(id);
      if (!task || planned.has(id) || seen.has(id)) continue;
      seen.add(id);
      result.push({ task, group });
    }
  };
  add(lists.overdue, 'overdue');
  add(lists.today, 'today');
  add(dueInView, 'dueInView');
  add(inboxView(data, today), 'inbox');
  return result;
}

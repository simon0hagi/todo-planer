/**
 * Sinngemäß übertragen aus android/app/src/test/.../domain/planner/PlannerLogicTest.kt
 * (gleiche Eingaben, gleiche Erwartungen). Sommerzeit in Europe/Berlin 2026: 29.03. (23 h,
 * 02:00 → 03:00) und 25.10. (25 h, 03:00 → 02:00).
 */
import { describe, expect, it } from 'vitest';
import { addDays, instantToMs } from '../../../core/time';
import type { TimeBlock } from '../../../core/model';
import { BERLIN, T0, block, iso, project, section, snapshot, task } from './fixtures';
import {
  INBOX_GROUP_KEY,
  assignColumns,
  blockMinutes,
  daySegments,
  defaultSplitMinutes,
  gridStartHour,
  groupCandidates,
  knownGroupKeys,
  minuteOfDay,
  parseCollapsedKeys,
  serializeCollapsedKeys,
  toggleCollapsedKey,
  movedBlockRange,
  newBlockDuration,
  newBlockMinutes,
  newBlockRange,
  planningCandidates,
  resolveEnd,
  resolveLocal,
  shiftAnchor,
  snapMinutes,
  splitBlockChanges,
  splitOptions,
  suggestedStartMinute,
  visibleDays,
  weekStartOf,
  type BlockSegment,
  type Candidate,
  type TrayGroup,
} from './planner';

const spring = '2026-03-29';
const autumn = '2026-10-25';
const normal = '2026-11-16'; // Montag

const minutesBetween = (a: string, b: string) => (instantToMs(b) - instantToMs(a)) / 60_000;
const plusMin = (instant: string, min: number) => new Date(instantToMs(instant) + min * 60_000).toISOString();

function at(startMin: number, endMin: number, id = `b${startMin}`): BlockSegment {
  return {
    block: block(id, '2026-01-01T00:00:00Z', '2026-01-01T01:00:00Z'),
    dayIndex: 0,
    startMin,
    endMin,
    startsHere: true,
    endsHere: true,
    column: 0,
    columnCount: 1,
  };
}

const ranges = (s: BlockSegment[]) => s.map((x) => [x.startMin, x.endMin]);

describe('Einrasten', () => {
  it('snapping rounds to the nearest quarter hour', () => {
    expect(snapMinutes(7)).toBe(0);
    expect(snapMinutes(8)).toBe(15);
    expect(snapMinutes(22)).toBe(15);
    expect(snapMinutes(23)).toBe(30);
    expect(snapMinutes(-7)).toBe(0);
    expect(snapMinutes(-8)).toBe(-15);
    expect(snapMinutes(600)).toBe(600);
    expect(snapMinutes(607.6)).toBe(615);
    expect(snapMinutes(607.4)).toBe(600);
  });
});

describe('Raster <-> Zeitpunkt', () => {
  it('local time resolves to an instant on a normal day', () => {
    expect(resolveLocal(normal, 10 * 60 + 30, BERLIN)).toBe(iso('2026-11-16T09:30:00Z'));
    expect(minuteOfDay(iso('2026-11-16T09:30:00Z'), BERLIN)).toBe(630);
    // 24:00 ist 0:00 des Folgetags.
    expect(resolveLocal(normal, 1440, BERLIN)).toBe(iso('2026-11-16T23:00:00Z'));
  });

  it('a time inside the spring gap moves forward by the gap', () => {
    // 02:15 gibt es nicht -> 03:15 MESZ = 01:15Z
    const instant = resolveLocal(spring, 2 * 60 + 15, BERLIN);
    expect(instant).toBe(iso('2026-03-29T01:15:00Z'));
    expect(minuteOfDay(instant, BERLIN)).toBe(3 * 60 + 15);
    expect(resolveLocal(spring, 105, BERLIN)).toBe(iso('2026-03-29T00:45:00Z'));
    expect(resolveLocal(spring, 600, BERLIN)).toBe(iso('2026-03-29T08:00:00Z'));
  });

  it('a doubled autumn time resolves to its first occurrence', () => {
    expect(resolveLocal(autumn, 150, BERLIN)).toBe(iso('2026-10-25T00:30:00Z'));
    expect(minuteOfDay(iso('2026-10-25T00:30:00Z'), BERLIN)).toBe(150);
    expect(minuteOfDay(iso('2026-10-25T01:30:00Z'), BERLIN)).toBe(150);
    expect(resolveLocal(autumn, 600, BERLIN)).toBe(iso('2026-10-25T09:00:00Z'));
  });

  it('the days have 23, 24 and 25 real hours but always 24 grid hours', () => {
    const hours = (day: string) => minutesBetween(resolveLocal(day, 0, BERLIN), resolveLocal(day, 1440, BERLIN)) / 60;
    expect(hours(spring)).toBe(23);
    expect(hours(normal)).toBe(24);
    expect(hours(autumn)).toBe(25);
  });
});

describe('Dauer ziehen', () => {
  it('resizing sets the end to the local time under the finger', () => {
    const start = iso('2026-11-16T09:00:00Z'); // 10:00
    expect(resolveEnd(start, normal, 11 * 60 + 30, BERLIN)).toBe(iso('2026-11-16T10:30:00Z'));
    expect(resolveEnd(start, normal, 1440, BERLIN)).toBe(iso('2026-11-16T23:00:00Z'));
  });

  it('resizing never goes below 15 minutes or above 24 hours', () => {
    const start = iso('2026-11-16T09:00:00Z');
    expect(resolveEnd(start, normal, 10 * 60, BERLIN)).toBe(plusMin(start, 15));
    expect(resolveEnd(start, normal, 8 * 60, BERLIN)).toBe(plusMin(start, 15));
    // Fortsetzung am Folgetag: Ende höchstens 24 h nach Beginn.
    expect(resolveEnd(start, addDays(normal, 1), 12 * 60, BERLIN)).toBe(plusMin(start, 24 * 60));
  });

  it('resizing across the spring gap uses real time', () => {
    const start = iso('2026-03-29T00:30:00Z'); // 01:30 MEZ
    expect(resolveEnd(start, spring, 210, BERLIN)).toBe(iso('2026-03-29T01:30:00Z'));
    // Ende in die Lücke (02:30) -> 03:30
    expect(resolveEnd(start, spring, 150, BERLIN)).toBe(iso('2026-03-29T01:30:00Z'));
  });

  it('resizing inside the doubled hour picks the occurrence after the start', () => {
    const firstHalfPastTwo = iso('2026-10-25T00:30:00Z');
    expect(resolveEnd(firstHalfPastTwo, autumn, 165, BERLIN)).toBe(iso('2026-10-25T00:45:00Z'));
    // 02:15: erstes Vorkommen läge vor dem Beginn -> zweites (01:15Z)
    expect(resolveEnd(firstHalfPastTwo, autumn, 135, BERLIN)).toBe(iso('2026-10-25T01:15:00Z'));
    const secondHalfPastTwo = iso('2026-10-25T01:30:00Z');
    expect(resolveEnd(secondHalfPastTwo, autumn, 165, BERLIN)).toBe(iso('2026-10-25T01:45:00Z'));
  });
});

describe('Tage', () => {
  it('visible days follow mode and week start', () => {
    const wednesday = '2026-11-18';
    expect(visibleDays(wednesday, 'day', 1)).toEqual([wednesday]);
    expect(visibleDays(wednesday, 'threeDays', 1)).toEqual([wednesday, '2026-11-19', '2026-11-20']);
    const mondayWeek = visibleDays(wednesday, 'week', 1);
    expect(mondayWeek[0]).toBe('2026-11-16');
    expect(mondayWeek[6]).toBe('2026-11-22');
    const sundayWeek = visibleDays(wednesday, 'week', 7);
    expect(sundayWeek[0]).toBe('2026-11-15');
    expect(sundayWeek).toHaveLength(7);
    // Der erste Wochentag selbst gehört zu seiner Woche.
    expect(weekStartOf('2026-11-15', 7)).toBe('2026-11-15');
    expect(weekStartOf('2026-11-15', 1)).toBe('2026-11-09');
  });

  it('paging moves one day in day and 3-day view, seven in week view (W22)', () => {
    expect(shiftAnchor(normal, 'day', 1)).toBe(addDays(normal, 1));
    expect(shiftAnchor(normal, 'day', -1)).toBe(addDays(normal, -1));
    expect(shiftAnchor(normal, 'threeDays', 1)).toBe(addDays(normal, 1));
    expect(shiftAnchor(normal, 'threeDays', -1)).toBe(addDays(normal, -1));
    expect(shiftAnchor(normal, 'week', 1)).toBe(addDays(normal, 7));
    expect(shiftAnchor(normal, 'week', -1)).toBe(addDays(normal, -7));
    // Die 3-Tage-Ansicht zeigt danach den Folgetag als ersten Tag, die anderen zwei überlappen.
    expect(visibleDays(shiftAnchor(normal, 'threeDays', 1), 'threeDays', 1)).toEqual([addDays(normal, 1), addDays(normal, 2), addDays(normal, 3)]);
  });
});

describe('Segmente', () => {
  it('a block inside one day is one segment', () => {
    const segments = daySegments([block('a', '2026-11-16T09:00:00Z', '2026-11-16T10:30:00Z')], [normal], BERLIN);
    expect(segments).toHaveLength(1);
    expect(segments[0]).toMatchObject({ dayIndex: 0, startMin: 600, endMin: 690, startsHere: true, endsHere: true });
  });

  it("deleted, empty and other days' blocks are left out", () => {
    const segments = daySegments(
      [
        block('gone', '2026-11-16T09:00:00Z', '2026-11-16T10:00:00Z', 't', true),
        block('empty', '2026-11-16T09:00:00Z', '2026-11-16T09:00:00Z'),
        block('other', '2026-11-17T09:00:00Z', '2026-11-17T10:00:00Z'),
      ],
      [normal],
      BERLIN,
    );
    expect(segments).toEqual([]);
  });

  it('a block over midnight shows until 24h and from 0h on the next day', () => {
    const b = block('a', '2026-11-16T22:00:00Z', '2026-11-17T00:30:00Z'); // 23:00 bis 01:30 lokal
    const segments = daySegments([b], [normal, addDays(normal, 1)], BERLIN);
    expect(segments.map((s) => s.dayIndex)).toEqual([0, 1]);
    expect(ranges(segments)).toEqual([
      [1380, 1440],
      [0, 90],
    ]);
    expect(segments.map((s) => s.startsHere)).toEqual([true, false]);
    expect(segments.map((s) => s.endsHere)).toEqual([false, true]);
    expect(ranges(daySegments([b], [addDays(normal, 1)], BERLIN))).toEqual([[0, 90]]);
  });

  it('a block ending exactly at midnight does not show on the next day', () => {
    const b = block('a', '2026-11-16T21:00:00Z', '2026-11-16T23:00:00Z'); // 22:00–24:00
    const segments = daySegments([b], [normal, addDays(normal, 1)], BERLIN);
    expect(ranges(segments)).toEqual([[1320, 1440]]);
    expect(segments[0]?.endsHere).toBe(true);
  });

  it('on the 23 hour day a block across the gap is drawn by local time', () => {
    const s = daySegments([block('a', '2026-03-29T00:30:00Z', '2026-03-29T01:30:00Z')], [spring], BERLIN);
    expect(ranges(s)).toEqual([[90, 210]]);
    const evening = daySegments([block('e', '2026-03-29T18:00:00Z', '2026-03-29T19:00:00Z')], [spring], BERLIN);
    expect(ranges(evening)).toEqual([[1200, 1260]]);
  });

  it('on the 25 hour day blocks are drawn by local time', () => {
    const s = daySegments([block('a', '2026-10-24T23:30:00Z', '2026-10-25T02:30:00Z')], [autumn], BERLIN);
    expect(ranges(s)).toEqual([[90, 210]]);
    const late = daySegments([block('l', '2026-10-25T22:00:00Z', '2026-10-25T23:00:00Z')], [autumn, addDays(autumn, 1)], BERLIN);
    expect(ranges(late)).toEqual([[1380, 1440]]);
  });

  it('a block whose local end is not after its local start shows its real length', () => {
    const s = daySegments([block('a', '2026-10-25T00:30:00Z', '2026-10-25T01:15:00Z')], [autumn], BERLIN);
    expect(ranges(s)).toEqual([[150, 195]]);
  });

  it('both occurrences of the doubled hour land on the same grid rows, side by side', () => {
    const first = block('a', '2026-10-25T00:00:00Z', '2026-10-25T01:00:00Z');
    const second = block('b', '2026-10-25T01:00:00Z', '2026-10-25T02:00:00Z');
    const segments = daySegments([first, second], [autumn], BERLIN);
    expect(ranges(segments)).toEqual([
      [120, 180],
      [120, 180],
    ]);
    expect(new Set(segments.map((s) => s.column))).toEqual(new Set([0, 1]));
    expect(segments.every((s) => s.columnCount === 2)).toBe(true);
  });

  it('a 24 hour block around the 23 hour day touches three days', () => {
    const b = block('a', '2026-03-28T22:30:00Z', '2026-03-29T22:30:00Z'); // Sa 23:30 MEZ + 24 h
    const segments = daySegments([b], [addDays(spring, -1), spring, addDays(spring, 1)], BERLIN);
    expect(ranges(segments)).toEqual([
      [1410, 1440],
      [0, 1440],
      [0, 30],
    ]);
    expect(segments.map((s) => s.endsHere)).toEqual([false, false, true]);
  });
});

describe('Spalten', () => {
  it('blocks that do not overlap keep the full width', () => {
    const result = assignColumns([at(600, 660), at(660, 720), at(800, 830)]);
    expect(result.every((s) => s.column === 0 && s.columnCount === 1)).toBe(true);
  });

  it('two overlapping blocks stand side by side', () => {
    const result = assignColumns([at(600, 700, 'a'), at(630, 690, 'b')]);
    expect(result.map((s) => s.column)).toEqual([0, 1]);
    expect(result.map((s) => s.columnCount)).toEqual([2, 2]);
  });

  it('a chain of overlaps shares one group and reuses free columns', () => {
    const list = assignColumns([at(0, 60, 'a'), at(30, 90, 'b'), at(60, 120, 'c'), at(300, 360, 'd')]);
    const r = Object.fromEntries(list.map((s) => [s.block.id, s]));
    expect(r.a?.column).toBe(0);
    expect(r.b?.column).toBe(1);
    expect(r.c?.column).toBe(0);
    expect([r.a?.columnCount, r.b?.columnCount, r.c?.columnCount]).toEqual([2, 2, 2]);
    expect(r.d?.columnCount).toBe(1);
  });

  it('three blocks at the same time get three columns in a stable order', () => {
    const result = assignColumns([at(600, 660, 'c'), at(600, 660, 'a'), at(600, 660, 'b')]);
    expect([...result].sort((x, y) => x.column - y.column).map((s) => s.block.id)).toEqual(['a', 'b', 'c']);
    expect(result.every((s) => s.columnCount === 3)).toBe(true);
  });

  it('very short blocks close together do not cover each other', () => {
    const result = assignColumns([at(600, 605, 'a'), at(610, 615, 'b')]);
    expect(result.map((s) => s.column)).toEqual([0, 1]);
    expect(result.map((s) => s.columnCount)).toEqual([2, 2]);
  });
});

describe('Verschieben, neuer Block', () => {
  it('moving to another day keeps the local time and the real duration across the time change', () => {
    const b = block('a', '2026-03-28T09:00:00Z', '2026-03-28T10:30:00Z');
    expect(movedBlockRange(b, 1, 0, BERLIN)).toEqual({ startAt: iso('2026-03-29T08:00:00Z'), endAt: iso('2026-03-29T09:30:00Z') });
    const autumnBlock = block('b', '2026-10-24T08:00:00Z', '2026-10-24T09:00:00Z');
    expect(movedBlockRange(autumnBlock, 1, 0, BERLIN).startAt).toBe(iso('2026-10-25T09:00:00Z'));
  });

  it('moving snaps the new start to 15 minutes and stays inside the day', () => {
    const b = block('a', '2026-11-16T09:00:00Z', '2026-11-16T10:00:00Z'); // 10:00–11:00
    expect(movedBlockRange(b, 0, 37, BERLIN).startAt).toBe(iso('2026-11-16T09:30:00Z'));
    expect(movedBlockRange(b, 0, -20, BERLIN).startAt).toBe(iso('2026-11-16T08:45:00Z'));
    const odd = block('o', '2026-11-16T09:07:00Z', '2026-11-16T09:37:00Z');
    expect(movedBlockRange(odd, 0, 0, BERLIN)).toEqual({ startAt: iso('2026-11-16T09:00:00Z'), endAt: iso('2026-11-16T09:30:00Z') });
    expect(movedBlockRange(b, 0, -5000, BERLIN).startAt).toBe(iso('2026-11-15T23:00:00Z'));
    expect(movedBlockRange(b, 0, 5000, BERLIN).startAt).toBe(iso('2026-11-16T22:45:00Z'));
  });

  it('moving into the spring gap lands after it', () => {
    const b = block('a', '2026-03-28T01:15:00Z', '2026-03-28T01:45:00Z'); // Sa 02:15–02:45
    const { startAt, endAt } = movedBlockRange(b, 1, 0, BERLIN);
    expect(startAt).toBe(iso('2026-03-29T01:15:00Z'));
    expect(minutesBetween(startAt, endAt)).toBe(30);
  });

  it('a new block starts where it is dropped and lasts the given real minutes', () => {
    expect(newBlockRange(normal, 14 * 60, 45, BERLIN)).toEqual({ startAt: iso('2026-11-16T13:00:00Z'), endAt: iso('2026-11-16T13:45:00Z') });
    const r2 = newBlockRange(spring, 90, 60, BERLIN);
    expect(minuteOfDay(r2.endAt, BERLIN)).toBe(210);
    expect(minutesBetween(r2.startAt, r2.endAt)).toBe(60);
    expect(newBlockRange(autumn, 90, 60, BERLIN).endAt).toBe(iso('2026-10-25T00:30:00Z'));
  });

  it('the length of a new block comes from the task, else from the settings', () => {
    expect(newBlockDuration(task('a'), 60)).toBe(60);
    expect(newBlockDuration(task('a', { durationMin: 25 }), 60)).toBe(25);
    expect(newBlockDuration(task('a'), 90)).toBe(90);
  });

  it('the grid starts at the configured hour unless something lies earlier', () => {
    expect(gridStartHour(6, [])).toBe(6);
    expect(gridStartHour(6, [600, 480])).toBe(6);
    expect(gridStartHour(6, [600, 4 * 60 + 45])).toBe(4);
    expect(gridStartHour(6, [0])).toBe(0);
    expect(gridStartHour(23, [23 * 60 + 30])).toBe(23);
  });

  // Nicht in PlannerLogicTest.kt, aber Teil von PlannerLogic.kt (Vorbelegung im Dialog).
  it('the suggested start is the next quarter hour today, else 9:00 or the first planner hour', () => {
    expect(suggestedStartMinute(normal, normal, 10 * 60 + 7, 6)).toBe(10 * 60 + 15);
    expect(suggestedStartMinute(normal, normal, 10 * 60, 6)).toBe(10 * 60 + 15);
    expect(suggestedStartMinute(normal, normal, 23 * 60 + 50, 6)).toBe(23 * 60 + 45);
    expect(suggestedStartMinute(addDays(normal, 1), normal, 600, 6)).toBe(9 * 60);
    expect(suggestedStartMinute(addDays(normal, 1), normal, 600, 11)).toBe(11 * 60);
  });
});

describe('Einplan-Liste (AP27, W7)', () => {
  const today = normal;
  const archived = { ...project('old'), archived: true };
  const data = (...blocks: TimeBlock[]) =>
    snapshot({
      projects: [project('p'), archived],
      tasks: [
        task('late', { deadlineDate: addDays(today, -1), projectId: 'p' }),
        task('due', { deadlineDate: today, projectId: 'p', priority: 2 }),
        task('tomorrow', { deadlineDate: addDays(today, 1), projectId: 'p' }),
        task('inbox1', { sortOrder: 1 }),
        task('inbox2', { sortOrder: 2, title: 'Einkaufen' }),
        task('elsewhere', { projectId: 'p', title: 'Einkauf planen' }),
        task('done', { deadlineDate: today, completedAt: T0 }),
        task('gone', { deadlineDate: today, deleted: true }),
        task('child', { parentId: 'done', deadlineDate: today }),
        task('archived', { projectId: 'old', deadlineDate: today }),
        task('later', { startDate: addDays(today, 1), deadlineDate: today }),
      ],
      timeBlocks: blocks,
    });

  it('lists all started open tasks of inbox and active projects, by deadline', () => {
    const list = planningCandidates(data(), today, [today], BERLIN);
    expect(list.map((c) => c.task.id)).toEqual(['late', 'due', 'tomorrow', 'inbox1', 'inbox2', 'elsewhere']);
    expect(list.every((c) => !c.indent && c.parentTitle === null && c.remainingMin === null)).toBe(true);
  });

  it('sorting by priority puts priority first, then the deadline order', () => {
    const list = planningCandidates(data(), today, [today], BERLIN, '', 'priority');
    expect(list.map((c) => c.task.id)).toEqual(['due', 'late', 'tomorrow', 'inbox1', 'inbox2', 'elsewhere']);
  });

  it('archived projects, completed, deleted and not yet started tasks are left out', () => {
    const ids = planningCandidates(data(), today, [today], BERLIN).map((c) => c.task.id);
    for (const id of ['archived', 'later', 'done', 'gone', 'child']) expect(ids).not.toContain(id);
  });

  it('tasks without duration and a block on a visible day are left out, deleted blocks do not count', () => {
    const list = planningCandidates(
      data(
        block('b1', '2026-11-16T09:00:00Z', '2026-11-16T10:00:00Z', 'due'),
        block('b2', '2026-11-17T09:00:00Z', '2026-11-17T10:00:00Z', 'inbox1'),
        block('b3', '2026-11-16T09:00:00Z', '2026-11-16T10:00:00Z', 'late', true),
      ),
      today,
      [today],
      BERLIN,
    );
    expect(list.map((c) => c.task.id)).toEqual(['late', 'tomorrow', 'inbox1', 'inbox2', 'elsewhere']);
    const threeDays = planningCandidates(data(block('b2', '2026-11-17T09:00:00Z', '2026-11-17T10:00:00Z', 'inbox1')), today, [today, addDays(today, 1)], BERLIN);
    expect(threeDays.map((c) => c.task.id)).not.toContain('inbox1');
  });

  it('a block counts for the day of its local start', () => {
    const list = planningCandidates(data(block('b', '2026-11-15T23:30:00Z', '2026-11-16T00:30:00Z', 'due')), today, [today], BERLIN);
    expect(list.some((c) => c.task.id === 'due')).toBe(false);
  });

  it('tasks with duration stay while time is left (W10), past blocks count too', () => {
    const snap = snapshot({
      tasks: [task('a', { durationMin: 180 }), task('b', { durationMin: 60 })],
      timeBlocks: [
        block('x', '2026-11-10T09:00:00Z', '2026-11-10T10:30:00Z', 'a'),
        block('y', '2026-11-16T09:00:00Z', '2026-11-16T10:00:00Z', 'b'),
        block('z', '2026-11-16T11:00:00Z', '2026-11-16T12:00:00Z', 'a', true),
      ],
    });
    const list = planningCandidates(snap, today, [today], BERLIN);
    expect(list.map((c) => [c.task.id, c.remainingMin])).toEqual([['a', 90]]);
  });

  it('subtasks follow their parent indented, or carry the parent title when it is missing', () => {
    const snap = snapshot({
      projects: [project('p')],
      tasks: [
        task('move', { title: 'Umzug', projectId: 'p', deadlineDate: addDays(today, 3) }),
        task('boxes', { title: 'Kartons', projectId: 'p', parentId: 'move', priority: 1 }),
        task('tape', { title: 'Klebeband', projectId: 'p', parentId: 'move', deadlineDate: today }),
        task('trip', { title: 'Reise', durationMin: 60 }),
        task('pack', { title: 'Packen', parentId: 'trip', deadlineDate: addDays(today, 1) }),
        task('first', { deadlineDate: today }),
      ],
      timeBlocks: [block('t', '2026-11-12T09:00:00Z', '2026-11-12T10:00:00Z', 'trip')],
    });
    const list = planningCandidates(snap, today, [today], BERLIN);
    expect(list.map((c) => [c.task.id, c.indent, c.parentTitle])).toEqual([
      ['first', false, null],
      ['pack', false, 'Reise'],
      ['move', false, null],
      ['tape', true, null],
      ['boxes', true, null],
    ]);
  });

  it('searching looks at all open tasks, also planned ones, by title', () => {
    const list = planningCandidates(
      data(block('b', '2026-11-16T09:00:00Z', '2026-11-16T10:00:00Z', 'inbox2')),
      today,
      [today],
      BERLIN,
      ' einkauf ',
    );
    expect(list.map((c) => c.task.id)).toEqual(['elsewhere', 'inbox2']);
    expect(planningCandidates(data(), today, [today], BERLIN, 'done')).toEqual([]);
  });
});

describe('Ablage nach Ordnern und Abschnitten (AP28, W15)', () => {
  const today = normal;
  const data = () =>
    snapshot({
      projects: [
        { ...project('work'), name: 'Arbeit', sortOrder: 2 },
        { ...project('home'), name: 'Haus', color: 'red', sortOrder: 1 },
        { ...project('old'), archived: true },
        { ...project('empty'), sortOrder: 3 },
        { ...project('only'), sortOrder: 4 },
      ],
      sections: [
        { ...section('later', 'work', 2), name: 'Später' },
        { ...section('now', 'work', 1), name: 'Jetzt' },
        section('none', 'work', 0),
        section('gone', 'work', 0.5),
        section('oldSec', 'old'),
        section('o1', 'only'),
      ].map((s) => (s.id === 'gone' ? { ...s, deleted: true } : s)),
      tasks: [
        task('i1', { deadlineDate: addDays(today, 2) }),
        task('i2', { deadlineDate: today }),
        task('h1', { projectId: 'home' }),
        task('w0', { projectId: 'work' }),
        task('a', { projectId: 'work', sectionId: 'now', deadlineDate: addDays(today, 1) }),
        task('b', { projectId: 'work', sectionId: 'now', priority: 1 }),
        // Unteraufgabe ohne eigenen Abschnitt: gehört in den Abschnitt ihrer Elternaufgabe.
        task('aSub', { projectId: 'work', parentId: 'a', deadlineDate: addDays(today, -1) }),
        task('c', { projectId: 'work', sectionId: 'later' }),
        // Elternaufgabe heute eingeplant (fehlt), Unteraufgabe steht mit Vorsatz in deren Abschnitt.
        task('planned', { projectId: 'work', sectionId: 'later', title: 'Umzug' }),
        task('orphan', { projectId: 'work', parentId: 'planned' }),
        task('lost', { projectId: 'work', sectionId: 'gone' }),
        task('x', { projectId: 'old', sectionId: 'oldSec' }),
        task('o', { projectId: 'only', sectionId: 'o1' }),
        task('done', { projectId: 'empty', completedAt: T0 }),
      ],
      timeBlocks: [block('pb', '2026-11-16T09:00:00Z', '2026-11-16T10:00:00Z', 'planned')],
    });
  const groups = (sort: 'deadline' | 'priority' = 'deadline') => {
    const d = data();
    return groupCandidates(d, planningCandidates(d, today, [today], BERLIN, '', sort));
  };
  const shape = (g: TrayGroup<Candidate>) => ({ key: g.key, items: g.items.map((c) => c.task.id), count: g.count });

  it('inbox first, then active projects in their order; empty and archived ones are left out', () => {
    const list = groups();
    expect(list.map((g) => [g.key, g.kind])).toEqual([
      ['inbox', 'inbox'],
      ['home', 'project'],
      ['work', 'project'],
      ['only', 'project'],
    ]);
    expect(list[1]).toMatchObject({ name: 'Haus', color: 'red', sections: [] });
    expect(list.flatMap((g) => [g, ...g.sections]).flatMap((g) => g.items).map((c) => c.task.id)).not.toContain('x');
  });

  it('projects list tasks without section first, then sections in their order; empty sections are left out', () => {
    const work = groups().find((g) => g.key === 'work') as TrayGroup<Candidate>;
    // Gelöschter Abschnitt zählt als „ohne Abschnitt“.
    expect(shape(work)).toEqual({ key: 'work', items: ['lost', 'w0'], count: 7 });
    expect(work.sections.map(shape)).toEqual([
      { key: 'now', items: ['a', 'aSub', 'b'], count: 3 },
      { key: 'later', items: ['c', 'orphan'], count: 2 },
    ]);
    expect(work.sections.map((s) => [s.kind, s.name, s.color])).toEqual([
      ['section', 'Jetzt', null],
      ['section', 'Später', null],
    ]);
    const only = groups().find((g) => g.key === 'only') as TrayGroup<Candidate>;
    expect(shape(only)).toEqual({ key: 'only', items: [], count: 1 });
    expect(only.sections.map(shape)).toEqual([{ key: 'o1', items: ['o'], count: 1 }]);
  });

  it('subtasks go to the group of their parent, indented or with the parent title', () => {
    const work = groups().find((g) => g.key === 'work') as TrayGroup<Candidate>;
    const [now, later] = work.sections as [TrayGroup<Candidate>, TrayGroup<Candidate>];
    expect(now.items.map((c) => [c.task.id, c.indent, c.parentTitle])).toEqual([
      ['a', false, null],
      ['aSub', true, null],
      ['b', false, null],
    ]);
    expect(later.items[1]).toMatchObject({ indent: false, parentTitle: 'Umzug' });
  });

  it('within a group the chosen sort applies', () => {
    expect(groups()[0]?.items.map((c) => c.task.id)).toEqual(['i2', 'i1']);
    const work = groups('priority').find((g) => g.key === 'work') as TrayGroup<Candidate>;
    expect(work.sections[0]?.items.map((c) => c.task.id)).toEqual(['b', 'a', 'aSub']);
  });

  it('counts add up to the whole tray', () => {
    const d = data();
    const flat = planningCandidates(d, today, [today], BERLIN);
    expect(groupCandidates(d, flat).reduce((n, g) => n + g.count, 0)).toBe(flat.length);
    expect(groupCandidates(snapshot(), [])).toEqual([]);
  });

  it('collapsed groups are stored as a sorted JSON list; unreadable values mean none', () => {
    expect(parseCollapsedKeys(null)).toEqual(new Set());
    expect(parseCollapsedKeys('kaputt')).toEqual(new Set());
    expect(parseCollapsedKeys('{"a":1}')).toEqual(new Set());
    expect(parseCollapsedKeys('["work", 3, "", "inbox"]')).toEqual(new Set(['work', 'inbox']));
    expect(serializeCollapsedKeys(new Set(['work', 'inbox']))).toBe('["inbox","work"]');
    expect(parseCollapsedKeys(serializeCollapsedKeys(new Set(['now'])))).toEqual(new Set(['now']));
  });

  it('toggling collapses and expands; keys of deleted folders and sections are dropped', () => {
    let keys = toggleCollapsedKey(new Set(), INBOX_GROUP_KEY);
    expect(keys).toEqual(new Set(['inbox']));
    keys = toggleCollapsedKey(keys, 'now');
    keys = toggleCollapsedKey(keys, 'inbox');
    expect(keys).toEqual(new Set(['now']));
    const known = knownGroupKeys(data());
    expect(known.has('inbox') && known.has('old') && known.has('oldSec') && known.has('now')).toBe(true);
    expect(known.has('gone')).toBe(false);
    expect(toggleCollapsedKey(new Set(['gone', 'now']), 'work', known)).toEqual(new Set(['now', 'work']));
  });
});

describe('Restzeit und Aufteilen (AP27, W10)', () => {
  const blocks = [
    block('a', '2026-11-16T09:00:00Z', '2026-11-16T10:30:00Z', 't'),
    block('b', '2026-11-17T09:00:00Z', '2026-11-17T09:30:00Z', 't'),
    block('c', '2026-11-17T09:00:00Z', '2026-11-17T12:00:00Z', 't', true),
    block('d', '2026-11-17T09:00:00Z', '2026-11-17T12:00:00Z', 'other'),
  ];

  const withTask = (t: ReturnType<typeof task>, timeBlocks: TimeBlock[] = blocks) => snapshot({ tasks: [t], timeBlocks });

  it('block length counts real minutes', () => {
    expect(blockMinutes(blocks[0] as TimeBlock)).toBe(90);
  });

  it('a new block gets the remaining time, otherwise the effective duration or the default (W16)', () => {
    expect(newBlockMinutes(withTask(task('t', { durationMin: 300 })), 't', 60)).toBe(180);
    expect(newBlockMinutes(withTask(task('t', { durationMin: 60 })), 't', 30)).toBe(60);
    expect(newBlockMinutes(withTask(task('t')), 't', 45)).toBe(45);
    expect(newBlockMinutes(withTask(task('t', { durationMin: 1440 }), []), 't', 45)).toBe(1440);
    // Summe der Unteraufgaben über 24 h: höchstens 24 h.
    const sum = snapshot({ tasks: [task('p'), task('s1', { parentId: 'p', durationMin: 1000 }), task('s2', { parentId: 'p', durationMin: 1000 })] });
    expect(newBlockMinutes(sum, 'p', 45)).toBe(1440);
  });

  it('split options run in 15-min steps from 15 to length − 15, default half', () => {
    expect(splitOptions(15)).toEqual([]);
    expect(splitOptions(29)).toEqual([]);
    expect(splitOptions(30)).toEqual([15]);
    expect(splitOptions(90)).toEqual([15, 30, 45, 60, 75]);
    expect(defaultSplitMinutes(90)).toBe(45);
    expect(defaultSplitMinutes(120)).toBe(60);
    expect(defaultSplitMinutes(50)).toBe(30);
    expect(defaultSplitMinutes(20)).toBeNull();
  });

  it('splitting shortens the block and sets the duration only without an effective duration', () => {
    const b = blocks[0] as TimeBlock;
    const plain = task('t');
    const [shortened, changedTask] = splitBlockChanges(withTask(plain), b, plain, 30);
    expect(shortened).toMatchObject({ id: 'a', startAt: b.startAt, endAt: '2026-11-16T09:30:00.000Z' });
    expect(changedTask).toMatchObject({ id: 't', durationMin: 90 });
    const own = task('t', { durationMin: 240 });
    expect(splitBlockChanges(withTask(own), b, own, 60)).toHaveLength(1);
    // W16: Summe der Unteraufgaben ist eine wirksame Dauer, also kein eigenes durationMin.
    const sumData = snapshot({ tasks: [plain, task('s', { parentId: 't', durationMin: 120 })], timeBlocks: [b] });
    expect(splitBlockChanges(sumData, b, plain, 60)).toHaveLength(1);
    expect(splitBlockChanges(withTask(plain), b, plain, 90)).toEqual([]);
    expect(splitBlockChanges(withTask(plain), b, plain, 20)).toEqual([]);
  });

  it('after splitting the rest shows up in the tray', () => {
    const b = block('a', '2026-11-16T09:00:00Z', '2026-11-16T11:00:00Z', 't');
    const before = snapshot({ tasks: [task('t')], timeBlocks: [b] });
    expect(planningCandidates(before, normal, [normal], BERLIN)).toEqual([]);
    const changes = splitBlockChanges(before, b, task('t'), 45);
    const after = snapshot({
      tasks: changes.filter((c): c is ReturnType<typeof task> => c.type === 'task'),
      timeBlocks: changes.filter((c): c is TimeBlock => c.type === 'timeBlock'),
    });
    expect(planningCandidates(after, normal, [normal], BERLIN).map((c) => [c.task.id, c.remainingMin])).toEqual([['t', 75]]);
  });
});

describe('Ablage mit Restzeit aus Unteraufgaben (AP29, W16)', () => {
  // Hauptaufgabe ohne eigene Dauer, Unteraufgaben 1 h, 1 h 30 min und eine erledigte (30 min).
  const tasks = [
    task('p', { title: 'Hausarbeit' }),
    task('s1', { parentId: 'p', durationMin: 60, sortOrder: 1 }),
    task('s2', { parentId: 'p', durationMin: 90, sortOrder: 2 }),
    task('s3', { parentId: 'p', durationMin: 30, sortOrder: 3, completedAt: '2026-11-15T10:00:00.000Z' }),
  ];
  const remaining = (data: ReturnType<typeof snapshot>) =>
    planningCandidates(data, normal, [normal], BERLIN).map((c) => [c.task.id, c.remainingMin]);

  it('the parent shows the sum of its open subtasks as remaining time', () => {
    expect(remaining(snapshot({ tasks }))).toEqual([
      ['p', 150],
      ['s1', 60],
      ['s2', 90],
    ]);
  });

  it('blocks of open subtasks reduce the parent; a done subtask drops out with its blocks', () => {
    const timeBlocks = [
      block('b1', '2026-11-16T09:00:00Z', '2026-11-16T10:00:00Z', 's1'),
      block('b3', '2026-11-16T12:00:00Z', '2026-11-16T13:00:00Z', 's3'),
      block('bp', '2026-11-17T09:00:00Z', '2026-11-17T09:30:00Z', 'p'),
    ];
    expect(remaining(snapshot({ tasks, timeBlocks }))).toEqual([
      ['p', 60],
      ['s2', 90],
    ]);
  });

  it('a parent with a fully planned sum leaves the tray, and a new block gets the remaining time', () => {
    const timeBlocks = [
      block('b1', '2026-11-16T09:00:00Z', '2026-11-16T10:00:00Z', 's1'),
      block('b2', '2026-11-16T10:00:00Z', '2026-11-16T11:30:00Z', 's2'),
    ];
    expect(remaining(snapshot({ tasks, timeBlocks }))).toEqual([]);
    const partly = snapshot({ tasks, timeBlocks: [timeBlocks[0] as TimeBlock] });
    expect(newBlockMinutes(partly, 'p', 45)).toBe(90);
  });
});

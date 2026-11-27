/**
 * Sinngemäß übertragen aus android/app/src/test/.../ui/planner/PlannerViewModelTest.kt
 * (Anzeige-Teil). Uhr fest: Sonntag, 2026-11-15, 10:00 in Berlin – unabhängig vom heutigen Datum.
 */
import { describe, expect, it } from 'vitest';
import type { AppRecord, DataSnapshot, Settings, Task, TimeBlock } from '../../../core/model';
import { addDays, localDate } from '../../../core/time';
import { BERLIN, T0, block, project, settings, snapshot, task } from './fixtures';
import { buildPlannerState } from './state';
import { INITIAL_VIEW, pageView, resetToToday, viewAnchor, viewMode, withNarrowMode, type PlannerView } from './view';

const today = '2026-11-15';
const NOW = Date.parse('2026-11-15T09:00:00Z'); // 10:00 MEZ

function data(...records: AppRecord[]): DataSnapshot {
  return snapshot({
    projects: records.filter((r) => r.type === 'project'),
    tasks: records.filter((r): r is Task => r.type === 'task'),
    timeBlocks: records.filter((r): r is TimeBlock => r.type === 'timeBlock'),
    settings: (records.find((r) => r.type === 'settings') as Settings | undefined) ?? null,
  });
}

function build(d: DataSnapshot, view: PlannerView = INITIAL_VIEW, now = NOW) {
  const day = localDate(new Date(now).toISOString(), BERLIN);
  return buildPlannerState(d, day, now, BERLIN, viewMode(view), viewAnchor(view, day), view.query);
}

const ids = (list: { taskId: string }[]) => list.map((x) => x.taskId);

describe('Planer-Zustand', () => {
  it('opens on today in day view with now and the settings defaults', () => {
    const s = build(data());
    expect(s.mode).toBe('day');
    expect(s.days).toEqual([today]);
    expect(s.todayIndex).toBe(0);
    expect(s.nowMinute).toBe(10 * 60);
    expect(s.startHour).toBe(6);
    expect(s.defaultBlockMin).toBe(60);
    expect(s.blocks).toEqual([]);
  });

  it('paging moves one day (also in the 3-day view, W22) and today returns', () => {
    const d = data();
    let v = pageView(INITIAL_VIEW, today, 1);
    expect(build(d, v).days).toEqual([addDays(today, 1)]);
    expect(build(d, v).todayIndex).toBeNull();
    v = withNarrowMode(v, 'threeDays');
    expect(build(d, v).days).toEqual([1, 2, 3].map((n) => addDays(today, n)));
    v = pageView(v, today, 1);
    expect(build(d, v).days).toEqual([2, 3, 4].map((n) => addDays(today, n)));
    v = pageView(pageView(pageView(v, today, -1), today, -1), today, -1);
    expect(build(d, v).days).toEqual([-1, 0, 1].map((n) => addDays(today, n)));
    v = resetToToday(v);
    expect(build(d, v).days).toEqual([today, addDays(today, 1), addDays(today, 2)]);
    // Woche ist in der schmalen Ansicht nicht wählbar.
    v = withNarrowMode(v, 'week');
    expect(build(d, v).mode).toBe('threeDays');
  });

  it('wide layout shows the week from the configured week start', () => {
    let v: PlannerView = { ...INITIAL_VIEW, wide: true };
    let s = build(data(), v);
    expect(s.mode).toBe('week');
    // Sonntag, 15.11. -> Woche ab Montag, 9.11.
    expect(s.days[0]).toBe('2026-11-09');
    expect(s.days).toHaveLength(7);
    expect(s.todayIndex).toBe(6);

    const sunday = data(settings({ weekStart: 7 }));
    s = build(sunday, v);
    expect(s.days[0]).toBe(today);
    expect(s.todayIndex).toBe(0);

    v = pageView(v, today, 1);
    expect(build(sunday, v).days[0]).toBe(addDays(today, 7));
    v = { ...v, wide: false };
    expect(build(sunday, v).mode).toBe('day');
  });

  it('blocks show title, priority, completion and skip deleted tasks', () => {
    const s = build(
      data(
        task('a', { title: 'Bericht', priority: 1 }),
        task('done', { completedAt: T0 }),
        task('gone', { deleted: true }),
        block('b1', '2026-11-15T13:00:00Z', '2026-11-15T14:30:00Z', 'a'),
        block('b2', '2026-11-15T08:00:00Z', '2026-11-15T09:00:00Z', 'done'),
        block('b3', '2026-11-15T10:00:00Z', '2026-11-15T11:00:00Z', 'gone'),
        block('b4', '2026-11-15T10:00:00Z', '2026-11-15T11:00:00Z', 'missing'),
      ),
    );
    const blocks = Object.fromEntries(s.blocks.map((b) => [b.blockId, b]));
    expect(Object.keys(blocks).sort()).toEqual(['b1', 'b2']);
    expect(blocks.b1).toMatchObject({ title: 'Bericht', priority: 1, blockDurationMin: 90, completed: false });
    expect(blocks.b1?.segment).toMatchObject({ startMin: 14 * 60, endMin: 15 * 60 + 30 });
    expect(blocks.b2?.completed).toBe(true);
  });

  it('a task can have several blocks and overlapping blocks share the width', () => {
    const s = build(
      data(
        task('a'),
        task('b'),
        block('a1', '2026-11-15T08:00:00Z', '2026-11-15T09:00:00Z', 'a'),
        block('a2', '2026-11-15T15:00:00Z', '2026-11-15T16:00:00Z', 'a'),
        block('b1', '2026-11-15T08:30:00Z', '2026-11-15T09:30:00Z', 'b'),
      ),
    );
    const blocks = Object.fromEntries(s.blocks.map((b) => [b.blockId, b.segment]));
    expect(s.blocks).toHaveLength(3);
    expect(blocks.a1?.columnCount).toBe(2);
    expect(blocks.b1?.columnCount).toBe(2);
    expect(blocks.b1?.column).toBe(1);
    expect(blocks.a2?.columnCount).toBe(1);
  });

  it('a block over midnight appears on both days', () => {
    const s = build(data(task('night'), block('n', '2026-11-15T22:00:00Z', '2026-11-16T01:00:00Z', 'night')), withNarrowMode(INITIAL_VIEW, 'threeDays'));
    const segments = s.blocks.map((b) => b.segment);
    expect(segments.map((x) => x.dayIndex)).toEqual([0, 1]);
    expect(segments[0]).toMatchObject({ startMin: 23 * 60, endMin: 24 * 60, endsHere: false });
    expect(segments[1]).toMatchObject({ startMin: 0, endMin: 2 * 60, startsHere: false });
    expect(s.blocks.every((b) => b.blockStartMin === 23 * 60 && b.blockDurationMin === 180)).toBe(true);
    expect(new Set(s.blocks.map((b) => b.key)).size).toBe(2);
  });

  it('deadlines with time become lines, without time header marks', () => {
    const d = data(
      task('timed', { deadlineDate: today, deadlineTime: '16:30' }),
      task('allday', { deadlineDate: today }),
      task('closed', { deadlineDate: today, completedAt: T0 }),
      task('later', { deadlineDate: addDays(today, 1) }),
    );
    let s = build(d);
    expect(ids(s.timedDeadlines)).toEqual(['timed']);
    expect(s.timedDeadlines[0]?.minute).toBe(16 * 60 + 30);
    expect(s.dayDeadlines.map(ids)).toEqual([['allday']]);
    s = build(d, withNarrowMode(INITIAL_VIEW, 'threeDays'));
    expect(s.dayDeadlines.map(ids)).toEqual([['allday'], ['later'], []]);
  });

  it('the grid starts at plannerStartHour, earlier when something would be cut off', () => {
    expect(build(data(settings({ plannerStartHour: 8 }))).startHour).toBe(8);
    const s = build(data(settings({ plannerStartHour: 8 }), task('early'), block('e', '2026-11-15T05:30:00Z', '2026-11-15T06:00:00Z', 'early')));
    expect(s.startHour).toBe(6);
  });

  it('tray lists all open tasks without a block on the shown days, with folder (AP27, W7)', () => {
    const d = data(
      project('p'),
      task('late', { deadlineDate: addDays(today, -1), projectId: 'p' }),
      task('now', { deadlineDate: today, projectId: 'p' }),
      task('inbox'),
      task('planned'),
      task('elsewhere', { projectId: 'p' }),
      task('tomorrow', { deadlineDate: addDays(today, 1), projectId: 'p' }),
      task('done', { completedAt: T0 }),
      block('pb', '2026-11-15T12:00:00Z', '2026-11-15T13:00:00Z', 'planned'),
    );
    let s = build(d);
    expect(ids(s.candidates)).toEqual(['late', 'now', 'tomorrow', 'inbox', 'elsewhere']);
    expect(s.candidates.map((c) => c.folderName)).toEqual(['p', 'p', 'p', null, 'p']);
    expect(s.candidates[0]?.folderColor).toBe('teal');
    expect(s.candidates[0]?.overdue).toBe(true);
    expect(s.traySort).toBe('deadline');
    // Morgen angezeigt: "planned" (heute eingeplant) ist dort frei.
    s = build(d, pageView(INITIAL_VIEW, today, 1));
    expect(ids(s.candidates)).toEqual(['late', 'now', 'tomorrow', 'inbox', 'planned', 'elsewhere']);
  });

  it('tray search finds any open task, also already planned ones', () => {
    const d = data(project('p'), task('a', { title: 'Steuer' }), task('b', { title: 'Einkauf', projectId: 'p' }), block('x', '2026-11-15T12:00:00Z', '2026-11-15T13:00:00Z', 'a'));
    expect(ids(build(d).candidates)).toEqual(['b']);
    expect(ids(build(d, { ...INITIAL_VIEW, query: 'ein' }).candidates)).toEqual(['b']);
    const s = build(d, { ...INITIAL_VIEW, query: 'steu' });
    expect(ids(s.candidates)).toEqual(['a']);
    // AP28: ohne Suchtext Gruppen mit denselben Zeilen, mit Suchtext flach.
    expect(s.trayGroups).toBeNull();
    const grouped = build(d).trayGroups;
    expect(grouped?.map((g) => [g.key, g.name, g.color, g.items.map((c) => c.taskId)])).toEqual([['p', 'p', 'teal', ['b']]]);
    expect(grouped?.[0]?.items[0]).toEqual(build(d).candidates[0]);
  });

  it('block length comes from the task duration, otherwise from the settings', () => {
    const s = build(data(task('short', { durationMin: 25 }), task('plain'), settings({ defaultBlockMin: 45 })));
    expect(Object.fromEntries(s.candidates.map((c) => [c.taskId, c.blockMin]))).toEqual({ short: 25, plain: 45 });
  });

  it('tasks with duration show the remaining time and a new block gets it (W10)', () => {
    const s = build(data(task('long', { durationMin: 180 }), block('x', '2026-11-15T08:00:00Z', '2026-11-15T09:00:00Z', 'long')));
    expect(s.candidates.map((c) => [c.taskId, c.remainingMin, c.blockMin])).toEqual([['long', 120, 120]]);
    expect(build(data(task('plain'))).candidates[0]?.remainingMin).toBeNull();
  });

  it('the view follows the clock past midnight and now updates', () => {
    expect(build(data(), INITIAL_VIEW, Date.parse('2026-11-15T10:20:00Z')).nowMinute).toBe(11 * 60 + 20);
    const late = build(data(), INITIAL_VIEW, Date.parse('2026-11-15T23:30:00Z'));
    expect(late.days).toEqual([addDays(today, 1)]);
    expect(late.nowMinute).toBe(30);
  });
});

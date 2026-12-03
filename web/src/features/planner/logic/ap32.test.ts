/**
 * AP32: missed tasks in the tray (W24), checked-off blocks (W25) and the origin of a block (W27) as
 * pure functions (UI-GUIDE “Requirements for AP32”, tests per app).
 */
import { describe, expect, it } from 'vitest';
import type { DataSnapshot, TimeBlock } from '../../../core/model';
import { instantToMs } from '../../../core/time';
import { formatMissed, formatOrigin, formatOriginSpoken } from '../format';
import { BERLIN, block, iso, project, section, snapshot, task } from './fixtures';
import { missedBlock, missedBlocks, newBlockMinutes, planningCandidates } from './planner';
import { blockOrigin, buildPlannerState } from './state';

/** Monday, 2026-11-16, 10:00 in Berlin. */
const TODAY = '2026-11-16';
const NOW = instantToMs(iso('2026-11-16T09:00:00Z'));

const data = (blocks: TimeBlock[], tasks = [task('t', { title: 'Bericht' })], extra: Partial<DataSnapshot> = {}) =>
  snapshot({ tasks, timeBlocks: blocks, ...extra });
const ids = (d: DataSnapshot) => planningCandidates(d, TODAY, [TODAY], BERLIN, '', 'deadline', NOW).map((c) => c.task.id);

describe('missed tasks (W24)', () => {
  it('a task whose only block is over is missed, with and without duration', () => {
    const past = block('b', '2026-11-13T13:00:00Z', '2026-11-13T14:00:00Z');
    expect(missedBlock([past], 't', NOW)?.id).toBe('b');
    expect(ids(data([past]))).toEqual(['t']);
    expect(ids(data([past], [task('t', { durationMin: 120 })]))).toEqual(['t']);
    const candidate = planningCandidates(data([past]), TODAY, [TODAY], BERLIN, '', 'deadline', NOW)[0];
    expect(candidate?.missed?.id).toBe('b');
  });

  it('remaining time 0 and still missed', () => {
    const past = block('b', '2026-11-13T13:00:00Z', '2026-11-13T14:00:00Z');
    const d = data([past], [task('t', { durationMin: 60 })]);
    // Without “now” (as before) the task is fully scheduled and not in the tray.
    expect(planningCandidates(d, TODAY, [TODAY], BERLIN)).toEqual([]);
    const list = planningCandidates(d, TODAY, [TODAY], BERLIN, '', 'deadline', NOW);
    expect(list.map((c) => [c.task.id, c.remainingMin])).toEqual([['t', 0]]);
  });

  it('a block earlier today without duration: missed even though the day is shown', () => {
    const earlier = block('b', '2026-11-16T07:00:00Z', '2026-11-16T08:00:00Z');
    expect(ids(data([earlier]))).toEqual(['t']);
  });

  it('a running block does not count as over', () => {
    const running = block('b', '2026-11-16T08:30:00Z', '2026-11-16T09:30:00Z');
    expect(missedBlock([running], 't', NOW)).toBeNull();
    expect(ids(data([running]))).toEqual([]);
  });

  it('past plus future block → not missed', () => {
    const blocks = [block('p', '2026-11-13T13:00:00Z', '2026-11-13T14:00:00Z'), block('f', '2026-11-18T13:00:00Z', '2026-11-18T14:00:00Z')];
    expect(missedBlock(blocks, 't', NOW)).toBeNull();
    // Without duration and no block on the shown day: in the tray as before, but not missed.
    const list = planningCandidates(data(blocks), TODAY, [TODAY], BERLIN, '', 'deadline', NOW);
    expect(list.map((c) => [c.task.id, c.missed])).toEqual([['t', null]]);
  });

  it('a deleted block does not count', () => {
    const deletedFuture = block('f', '2026-11-18T13:00:00Z', '2026-11-18T14:00:00Z', 't', true);
    const past = block('p', '2026-11-13T13:00:00Z', '2026-11-13T14:00:00Z');
    expect(missedBlock([past, deletedFuture], 't', NOW)?.id).toBe('p');
    expect(missedBlock([block('d', '2026-11-13T13:00:00Z', '2026-11-13T14:00:00Z', 't', true)], 't', NOW)).toBeNull();
  });

  it('edge case endAt = now → missed', () => {
    const endsNow = block('b', '2026-11-16T08:00:00Z', '2026-11-16T09:00:00Z');
    expect(missedBlock([endsNow], 't', NOW)?.id).toBe('b');
    expect(missedBlock([endsNow], 't', NOW - 1)).toBeNull();
  });

  it('all past blocks checked off → not missed; one of two checked off → missed, naming the open one', () => {
    const a = block('a', '2026-11-12T08:00:00Z', '2026-11-12T09:00:00Z', 't', false, '2026-11-12T09:05:00Z');
    const b = block('b', '2026-11-13T08:00:00Z', '2026-11-13T09:00:00Z', 't', false, '2026-11-13T09:05:00Z');
    expect(missedBlock([a, b], 't', NOW)).toBeNull();
    expect(ids(data([a, b]))).toEqual(['t']); // no duration, no block on the shown day: as before
    expect(ids(data([a, b], [task('t', { durationMin: 120 })]))).toEqual([]);
    const open = { ...a, doneAt: null };
    expect(missedBlock([open, b], 't', NOW)?.id).toBe('a');
    const d = data([open, b], [task('t', { durationMin: 120 })]);
    const state = buildPlannerState(d, TODAY, NOW, BERLIN, 'day', TODAY, '');
    expect(state.candidates[0]?.missed).toEqual({ date: '2026-11-12', time: '09:00' });
  });

  it('the not-checked-off block that ends last is named', () => {
    const blocks = [
      block('early', '2026-11-12T08:00:00Z', '2026-11-12T09:00:00Z'),
      block('late', '2026-11-13T12:30:00Z', '2026-11-13T13:00:00Z'),
      block('lateDone', '2026-11-14T08:00:00Z', '2026-11-14T09:00:00Z', 't', false, '2026-11-14T09:00:00Z'),
    ];
    expect(missedBlocks(blocks, NOW).get('t')?.id).toBe('late');
  });

  it('only the task’s own blocks count, also for parent tasks; completed tasks never appear', () => {
    const tasks = [task('parent', { title: 'Umzug' }), task('child', { title: 'Kartons', parentId: 'parent' }), task('done', { completedAt: iso('2026-11-15T10:00:00Z') })];
    const blocks = [block('c', '2026-11-13T08:00:00Z', '2026-11-13T09:00:00Z', 'child'), block('d', '2026-11-13T08:00:00Z', '2026-11-13T09:00:00Z', 'done')];
    const list = planningCandidates(data(blocks, tasks), TODAY, [TODAY], BERLIN, '', 'deadline', NOW);
    expect(list.map((c) => [c.task.id, c.missed?.id ?? null])).toEqual([
      ['parent', null],
      ['child', 'c'],
    ]);
  });

  it('archived projects stay out; the search shows the missed block too', () => {
    const tasks = [task('t', { title: 'Bericht', projectId: 'old' }), task('u', { title: 'Bericht 2', durationMin: 60 })];
    const blocks = [block('b', '2026-11-13T08:00:00Z', '2026-11-13T09:00:00Z', 't'), block('c', '2026-11-13T08:00:00Z', '2026-11-13T09:00:00Z', 'u')];
    const d = data(blocks, tasks, { projects: [{ ...project('old'), archived: true }] });
    expect(ids(d)).toEqual(['u']);
    const found = planningCandidates(d, TODAY, [TODAY], BERLIN, 'bericht', 'deadline', NOW);
    expect(found.map((c) => [c.task.id, c.missed?.id ?? null])).toEqual([
      ['t', 'b'],
      ['u', 'c'],
    ]);
  });

  it('length of the new block: remaining time, otherwise the last missed block, at most 24 h', () => {
    const past = block('b', '2026-11-13T13:00:00Z', '2026-11-13T13:45:00Z');
    expect(newBlockMinutes(data([past], [task('t', { durationMin: 120 })]), 't', 60, NOW)).toBe(75);
    expect(newBlockMinutes(data([past], [task('t', { durationMin: 45 })]), 't', 60, NOW)).toBe(45);
    expect(newBlockMinutes(data([past]), 't', 60, NOW)).toBe(45);
    // Without “now” as before: the default length.
    expect(newBlockMinutes(data([past]), 't', 60)).toBe(60);
    // Not missed (future block): as before.
    const future = block('f', '2026-11-18T13:00:00Z', '2026-11-18T13:30:00Z');
    expect(newBlockMinutes(data([past, future]), 't', 60, NOW)).toBe(60);
    const day = block('d', '2026-11-10T08:00:00Z', '2026-11-11T08:00:00Z');
    expect(newBlockMinutes(data([day]), 't', 60, NOW)).toBe(1440);
  });

  it('text of the hint, visible and for screen readers, in German and English', () => {
    expect(formatMissed({ date: '2026-11-16', time: '14:00' }, TODAY, 'de')).toEqual({
      visible: 'verpasst: Heute 14:00',
      spoken: 'verpasst am Montag, 16. November, 14:00',
    });
    expect(formatMissed({ date: '2026-11-15', time: '09:30' }, TODAY, 'de').visible).toBe('verpasst: Gestern 09:30');
    expect(formatMissed({ date: '2026-11-12', time: '14:00' }, TODAY, 'de').visible).toBe('verpasst: Do., 12. Nov. 14:00');
    expect(formatMissed({ date: '2026-11-16', time: '14:00' }, TODAY, 'en')).toEqual({
      visible: 'missed: Today 14:00',
      spoken: 'missed on Monday, 16 November, 14:00',
    });
    expect(formatMissed({ date: '2026-11-12', time: '14:00' }, TODAY, 'en').visible).toBe('missed: Thu 12 Nov 14:00');
  });
});

describe('origin of a block (W27)', () => {
  const work = { ...project('w'), name: 'Arbeit', color: 'blue' };
  const planning = { ...section('s', 'w'), name: 'Planung' };
  const other = { ...section('x', 'other'), name: 'Fremd' };
  const projects = new Map([[work.id, work]]);
  const sections = new Map([
    [planning.id, planning],
    [other.id, other],
  ]);

  it('project and section; project without section; Inbox', () => {
    const withSection = blockOrigin({ projectId: 'w', sectionId: 's' }, projects, sections);
    expect(withSection).toEqual({ kind: 'project', projectName: 'Arbeit', sectionName: 'Planung', color: 'blue' });
    expect(formatOrigin(withSection, 'de')).toBe('Arbeit · Planung');
    const noSection = blockOrigin({ projectId: 'w', sectionId: null }, projects, sections);
    expect(formatOrigin(noSection, 'de')).toBe('Arbeit');
    const inbox = blockOrigin({ projectId: null, sectionId: null }, projects, sections);
    expect(inbox).toEqual({ kind: 'inbox' });
    expect(formatOrigin(inbox, 'de')).toBe('Eingang');
    expect(formatOrigin(inbox, 'en')).toBe('Inbox');
  });

  it('a section of another project, a deleted section or project is not shown', () => {
    expect(formatOrigin(blockOrigin({ projectId: 'w', sectionId: 'x' }, projects, sections), 'de')).toBe('Arbeit');
    const gone = new Map([[planning.id, { ...planning, deleted: true }]]);
    expect(formatOrigin(blockOrigin({ projectId: 'w', sectionId: 's' }, projects, gone), 'de')).toBe('Arbeit');
    const deletedProject = new Map([[work.id, { ...work, deleted: true }]]);
    expect(blockOrigin({ projectId: 'w', sectionId: 's' }, deletedProject, sections)).toEqual({ kind: 'inbox' });
  });

  it('screen-reader text in German and English', () => {
    const o = blockOrigin({ projectId: 'w', sectionId: 's' }, projects, sections);
    expect(formatOriginSpoken(o, 'de')).toBe(', in Arbeit · Planung');
    expect(formatOriginSpoken({ kind: 'inbox' }, 'de')).toBe(', im Eingang');
    expect(formatOriginSpoken({ kind: 'project', projectName: 'Work', sectionName: 'Planning', color: 'blue' }, 'en')).toBe(', in Work · Planning');
    expect(formatOriginSpoken({ kind: 'inbox' }, 'en')).toBe(', in Inbox');
  });

  it('subtasks show the project and section of their own record; the state carries done and origin', () => {
    const d = snapshot({
      projects: [work, { ...project('home'), name: 'Haus' }],
      sections: [planning],
      tasks: [task('p', { projectId: 'home' }), task('c', { projectId: 'w', sectionId: 's', parentId: 'p' })],
      timeBlocks: [block('b', '2026-11-16T12:00:00Z', '2026-11-16T13:00:00Z', 'c', false, '2026-11-16T09:00:00Z')],
    });
    const state = buildPlannerState(d, TODAY, NOW, BERLIN, 'day', TODAY, '');
    expect(state.blocks[0]?.origin).toEqual({ kind: 'project', projectName: 'Arbeit', sectionName: 'Planung', color: 'blue' });
    expect(state.blocks[0]?.done).toBe(true);
    expect(state.blocks[0]?.primary).toBe(true);
  });

  it('a block over midnight has its circle only on the first shown segment', () => {
    const d = snapshot({ tasks: [task('n')], timeBlocks: [block('b', '2026-11-16T22:00:00Z', '2026-11-17T01:00:00Z', 'n')] });
    const state = buildPlannerState(d, TODAY, NOW, BERLIN, 'threeDays', TODAY, '');
    expect(state.blocks.map((b) => [b.segment.dayIndex, b.primary])).toEqual([
      [0, true],
      [1, false],
    ]);
    const next = buildPlannerState(d, TODAY, NOW, BERLIN, 'day', '2026-11-17', '');
    expect(next.blocks.map((b) => b.primary)).toEqual([true]);
  });
});

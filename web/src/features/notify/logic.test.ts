import { describe, expect, it } from 'vitest';
import { EMPTY_SNAPSHOT, type DataSnapshot } from '../../core';
import { describeNotification, isReminderDue, isTaskSettledSince, NOTIFY_LIMITS, occurrenceId } from './logic';
import { completion, project, reminder, task, timeBlock } from './testing';

const ZONE = 'Europe/Berlin';
const NOW = Date.parse('2026-11-23T10:00:00.000Z'); // Montag, 11:00 in Berlin
const MIN = 60_000;
const HOUR = 60 * MIN;

function snap(patch: Partial<DataSnapshot>): DataSnapshot {
  return { ...EMPTY_SNAPSHOT, ...patch };
}

const iso = (ms: number) => new Date(ms).toISOString();

describe('isReminderDue', () => {
  const at = NOW;
  const data = snap({ tasks: [task('t')], reminders: [reminder('r', 't', { at: iso(at) })] });

  it('gilt genau zum Zeitpunkt', () => {
    expect(isReminderDue(data, 'r', at, NOW, ZONE)).toBe(true);
  });

  it('höchstens 1 min zu früh', () => {
    expect(isReminderDue(data, 'r', at, NOW - MIN, ZONE)).toBe(true);
    expect(isReminderDue(data, 'r', at, NOW - MIN - 1, ZONE)).toBe(false);
  });

  it('höchstens 12 h zu spät', () => {
    expect(isReminderDue(data, 'r', at, NOW + 12 * HOUR, ZONE)).toBe(true);
    expect(isReminderDue(data, 'r', at, NOW + 12 * HOUR + 1, ZONE)).toBe(false);
    expect(NOTIFY_LIMITS.MAX_LATENESS_MS).toBe(12 * HOUR);
  });

  it('nicht mehr, wenn die Aufgabe erledigt oder gelöscht ist', () => {
    const done = snap({ tasks: [task('t', { completedAt: iso(NOW - HOUR) })], reminders: data.reminders });
    const gone = snap({ tasks: [task('t', { deleted: true })], reminders: data.reminders });
    const missing = snap({ reminders: data.reminders });
    expect(isReminderDue(done, 'r', at, NOW, ZONE)).toBe(false);
    expect(isReminderDue(gone, 'r', at, NOW, ZONE)).toBe(false);
    expect(isReminderDue(missing, 'r', at, NOW, ZONE)).toBe(false);
  });

  it('nicht mehr, wenn die Erinnerung gelöscht oder verschoben ist', () => {
    const deleted = snap({ tasks: data.tasks, reminders: [reminder('r', 't', { at: iso(at), deleted: true })] });
    const moved = snap({ tasks: data.tasks, reminders: [reminder('r', 't', { at: iso(at + 30 * MIN) })] });
    expect(isReminderDue(deleted, 'r', at, NOW, ZONE)).toBe(false);
    expect(isReminderDue(moved, 'r', at, NOW, ZONE)).toBe(false);
    expect(isReminderDue(moved, 'r', at + 30 * MIN, NOW + 30 * MIN, ZONE)).toBe(true);
  });

  it('vor einem Zeitblock: Schlüssel mit Block-id; gelöschter Block zählt nicht', () => {
    const start = NOW + 15 * MIN;
    const block = timeBlock('b', 't', iso(start), iso(start + HOUR));
    const r = reminder('r', 't', { kind: 'beforeBlock', offsetMin: 15 });
    expect(isReminderDue(snap({ tasks: [task('t')], reminders: [r], timeBlocks: [block] }), 'r:b', NOW, NOW, ZONE)).toBe(true);
    expect(
      isReminderDue(snap({ tasks: [task('t')], reminders: [r], timeBlocks: [{ ...block, deleted: true }] }), 'r:b', NOW, NOW, ZONE),
    ).toBe(false);
  });

  it('vor der Deadline ohne Uhrzeit: Bezugszeit aus den Einstellungen', () => {
    // Deadline heute ohne Uhrzeit, Bezugszeit 09:00 → 08:00 UTC; 30 min vorher → 07:30 UTC.
    const fire = Date.parse('2026-11-23T07:30:00.000Z');
    const d = snap({
      tasks: [task('t', { deadlineDate: '2026-11-23' })],
      reminders: [reminder('r', 't', { kind: 'beforeDeadline', offsetMin: 30 })],
    });
    expect(isReminderDue(d, 'r', fire, fire, ZONE)).toBe(true);
  });
});

describe('isTaskSettledSince', () => {
  it('fehlend, gelöscht, erledigt', () => {
    expect(isTaskSettledSince(snap({}), 't', NOW)).toBe(true);
    expect(isTaskSettledSince(snap({ tasks: [task('t', { deleted: true })] }), 't', NOW)).toBe(true);
    expect(isTaskSettledSince(snap({ tasks: [task('t', { completedAt: iso(NOW) })] }), 't', NOW)).toBe(true);
    expect(isTaskSettledSince(snap({ tasks: [task('t')] }), 't', NOW)).toBe(false);
  });

  it('Wiederholung: nur ein Erledigt seit dem Zeigen zählt', () => {
    const t = task('t', { deadlineDate: '2026-11-24', recurrence: { freq: 'daily', interval: 1, weekdays: [], monthDay: null, basis: 'deadline' } });
    expect(isTaskSettledSince(snap({ tasks: [t], completions: [completion('c', 't', iso(NOW - MIN))] }), 't', NOW)).toBe(false);
    expect(isTaskSettledSince(snap({ tasks: [t], completions: [completion('c', 't', iso(NOW + MIN))] }), 't', NOW)).toBe(true);
  });
});

describe('describeNotification', () => {
  it('Deadline mit Uhrzeit und Projekt', () => {
    const d = snap({
      projects: [project('p', 'Haushalt')],
      tasks: [task('t', { title: 'Müll rausbringen', projectId: 'p', deadlineDate: '2026-11-24', deadlineTime: '14:30' })],
    });
    expect(describeNotification(d, 'r', 't', NOW, ZONE)).toEqual({ title: 'Müll rausbringen', body: 'Deadline: Morgen 14:30\nHaushalt' });
  });

  it('ohne Deadline und Projekt: nur „Eingang“', () => {
    expect(describeNotification(snap({ tasks: [task('t', { title: 'Anrufen' })] }), 'r', 't', NOW, ZONE)).toEqual({
      title: 'Anrufen',
      body: 'Eingang',
    });
  });

  it('Zeitblock geht vor Deadline', () => {
    const d = snap({
      tasks: [task('t', { title: 'Lernen', deadlineDate: '2026-11-25' })],
      timeBlocks: [timeBlock('b', 't', '2026-11-23T13:00:00.000Z', '2026-11-23T14:30:00.000Z')],
    });
    expect(describeNotification(d, 'r:b', 't', NOW, ZONE)?.body).toBe('Zeitblock: Heute 14:00–15:30\nEingang');
  });

  it('gelöschte Aufgabe → nichts', () => {
    expect(describeNotification(snap({ tasks: [task('t', { deleted: true })] }), 'r', 't', NOW, ZONE)).toBeNull();
  });
});

describe('occurrenceId', () => {
  it('unterscheidet Schlüssel und Zeitpunkt, auch mit Sonderzeichen', () => {
    expect(occurrenceId('a|1', 2)).not.toBe(occurrenceId('a', 12));
    expect(occurrenceId('r', 1)).not.toBe(occurrenceId('r', 2));
  });
});

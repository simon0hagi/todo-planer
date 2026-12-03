/** AP31: English formats (British conventions, 24-hour clock) next to the unchanged German ones. */
import { describe, expect, it } from 'vitest';
import { EMPTY_SNAPSHOT } from '../../core';
import { formatDayRange, formatFullDate, formatWeekdayShort } from '../planner/format';
import { describeNotification } from '../notify/logic';
import { reminder, task, timeBlock } from '../notify/testing';
import { describeRecurrence, describeReminder } from '../tasks/editor/fields';
import type { RecurrenceDraft, ReminderDraft } from '../tasks/editor/validation';
import { durationError } from '../tasks/editor/validation';
import { describeCriteria } from '../filters/criteria';
import { describeTemplate } from '../templates/templates';
import { confirmEmptyText, deletedText } from '../trash/logic';
import { texts } from '../../app/i18n';
import {
  formatAbsoluteDate,
  formatCount,
  formatDateWithYear,
  formatDeadline,
  formatDuration,
  formatInstant,
  formatLongDate,
  formatOffset,
  formatRangeDate,
  formatRelativeDate,
} from './format';

const TODAY = '2026-11-30'; // Monday
const ZONE = 'Europe/Berlin';

describe('dates and times in English', () => {
  it('relative days', () => {
    expect(formatRelativeDate('2026-11-30', TODAY, 'en')).toBe('Today');
    expect(formatRelativeDate('2026-12-01', TODAY, 'en')).toBe('Tomorrow');
    expect(formatRelativeDate('2026-11-29', TODAY, 'en')).toBe('Yesterday');
    expect(formatRelativeDate('2026-12-03', TODAY, 'en')).toBe('Thursday');
    expect(formatRelativeDate('2026-12-08', TODAY, 'en')).toBe('Tue 8 Dec');
  });

  it('deadlines and instants with a 24-hour clock', () => {
    expect(formatDeadline('2026-11-30', '14:00', TODAY, 'en')).toBe('Today 14:00');
    expect(formatDeadline('2026-11-29', '09:30', TODAY, 'en')).toBe('Yesterday 09:30');
    expect(formatDeadline('2026-12-01', null, TODAY, 'en')).toBe('Tomorrow');
    expect(formatInstant('2026-11-30T21:15:00.000Z', TODAY, ZONE, 'en')).toBe('Today 22:15');
  });

  it('absolute dates: day before month, year only when needed', () => {
    expect(formatAbsoluteDate('2026-12-07', TODAY, 'en')).toBe('Mon 7 Dec');
    expect(formatAbsoluteDate('2027-01-04', TODAY, 'en')).toBe('4 Jan 2027');
    expect(formatDateWithYear('2026-12-07', 'en')).toBe('Mon, 7 Dec 2026');
    expect(formatLongDate('2026-11-30', TODAY, 'en')).toBe('Monday, 30 November');
    expect(formatLongDate('2027-03-01', TODAY, 'en')).toBe('Monday, 1 March 2027');
    expect(formatRangeDate('2026-11-27', TODAY, 'en')).toBe('Fri, 27 Nov');
    expect(texts('en').editor.timeBlock(formatRangeDate('2026-11-27', TODAY, 'en'), '09:00–10:30')).toBe(
      'Time block: Fri, 27 Nov, 09:00–10:30',
    );
  });

  it('German stays as before', () => {
    expect(formatRelativeDate('2026-12-08', TODAY, 'de')).toBe('Di., 8. Dez.');
    expect(formatDateWithYear('2026-12-07', 'de')).toBe('Mo., 7. Dez. 2026');
    expect(formatRangeDate('2026-11-27', TODAY, 'de')).toBe('Fr., 27. Nov.');
    expect(formatLongDate('2026-11-30', TODAY, 'de')).toBe('Montag, 30. November');
  });

  it('planner headers and ranges', () => {
    expect(formatWeekdayShort('2026-11-30', 'en')).toBe('Mon');
    expect(formatFullDate('2026-11-30', 'en')).toBe('Monday, 30 November 2026');
    expect(formatDayRange('2026-11-30', '2026-12-02', TODAY, 'en')).toBe('30 Nov – 2 Dec');
    expect(formatDayRange('2026-11-16', '2026-11-18', TODAY, 'en')).toBe('16–18 Nov');
  });

  it('numbers and durations', () => {
    expect(formatCount(10000, 'en')).toBe('10,000');
    expect(formatCount(10000, 'de')).toBe('10.000');
    expect(formatDuration(90)).toBe('1 h 30 min');
    expect(durationError('abc', 'en')).toBe(texts('en').editor.durationUnknown);
  });
});

describe('reminders and recurrence in English', () => {
  it('offsets', () => {
    expect(formatOffset(0, 'en')).toBe('At the time');
    expect(formatOffset(1440, 'en')).toBe('1 day before');
    expect(formatOffset(2880, 'en')).toBe('2 days before');
    expect(formatOffset(30, 'en')).toBe('30 min before');
    expect(formatOffset(90, 'en')).toBe('1 h 30 min before');
  });

  it('offsets in weeks (AP32), in both languages', () => {
    expect(formatOffset(10080, 'en')).toBe('1 week before');
    expect(formatOffset(20160, 'en')).toBe('2 weeks before');
    expect(formatOffset(40320, 'en')).toBe('4 weeks before');
    expect(formatOffset(8640, 'en')).toBe('6 days before');
    expect(formatOffset(11520, 'en')).toBe('8 days before');
    expect(formatOffset(10080, 'de')).toBe('1 Woche vorher');
    expect(formatOffset(30240, 'de')).toBe('3 Wochen vorher');
    expect(formatOffset(4320, 'de')).toBe('3 Tage vorher');
    expect(describeReminder({ id: 'r', kind: 'beforeDeadline', at: '', offsetMin: '10080', existing: null }, 'en')).toBe('1 week before (deadline)');
    expect(describeReminder({ id: 'r', kind: 'beforeBlock', offsetMin: '20160', at: '', existing: null }, 'de')).toBe('2 Wochen vorher (Zeitblock)');
  });

  it('reminder descriptions', () => {
    const r = (patch: Partial<ReminderDraft>): ReminderDraft => ({ id: 'r', kind: 'beforeDeadline', at: '', offsetMin: '60', existing: null, ...patch });
    expect(describeReminder(r({}), 'en')).toBe('1 h before (deadline)');
    expect(describeReminder(r({ kind: 'beforeBlock', offsetMin: '15' }), 'en')).toBe('15 min before (time block)');
  });

  it('recurrence descriptions with plurals', () => {
    const r = (patch: Partial<RecurrenceDraft>): RecurrenceDraft => ({
      kind: 'daily',
      interval: '1',
      weekdays: [],
      basis: 'deadline',
      original: null,
      ...patch,
    });
    expect(describeRecurrence(null, 'en')).toBe('None');
    expect(describeRecurrence(r({}), 'en')).toBe('Daily');
    expect(describeRecurrence(r({ interval: '3' }), 'en')).toBe('Every 3 days');
    expect(describeRecurrence(r({ kind: 'weekly', weekdays: [1, 3] }), 'en')).toBe('Weekly, Mon Wed');
    expect(describeRecurrence(r({ kind: 'weekly', interval: '2' }), 'en')).toBe('Every 2 weeks');
    expect(describeRecurrence(r({ kind: 'monthly', basis: 'completion' }), 'en')).toBe('Monthly after completion');
    expect(describeRecurrence(r({ kind: 'weekdays' }), 'en')).toBe('Weekdays');
  });

  it('notification bodies', () => {
    const now = Date.parse('2026-11-30T10:00:00.000Z');
    const data = {
      ...EMPTY_SNAPSHOT,
      tasks: [task('t', { title: 'Study', deadlineDate: '2026-12-01', deadlineTime: '14:30' })],
      reminders: [reminder('r', 't', {})],
      timeBlocks: [timeBlock('b', 't', '2026-11-30T13:00:00.000Z', '2026-11-30T14:30:00.000Z')],
    };
    expect(describeNotification(data, 'r', 't', now, ZONE, 'en')?.body).toBe('Deadline: Tomorrow 14:30\nInbox');
    expect(describeNotification(data, 'r:b', 't', now, ZONE, 'en')?.body).toBe('Time block: Today 14:00–15:30\nInbox');
  });
});

describe('other texts with counts in English', () => {
  const en = texts('en');
  it('filters, templates and trash', () => {
    expect(describeCriteria({}, en)).toBe('All open tasks');
    expect(describeCriteria({ priorities: [1], deadline: 'next7', projectIds: ['inbox'] }, en)).toBe('P1 · Inbox · Next 7 days');
    expect(describeCriteria({ projectIds: ['a', 'b'], labelIds: ['x', 'y'], labelMode: 'all' }, en)).toBe('2 projects · 2 labels (all)');
    expect(describeTemplate({ version: 1, sections: [{ key: 's1', name: 'A' }], tasks: [] }, en)).toBe('1 section · 0 tasks');
    expect(deletedText('2026-11-30T10:00:00.000Z', TODAY, ZONE, 'en')).toBe('Deleted Today 11:00');
    expect(deletedText('2026-11-20T10:00:00.000Z', TODAY, ZONE, 'en')).toBe('Deleted Fri 20 Nov');
    expect(confirmEmptyText(1, 'en')).toBe('Delete the one item permanently? This can’t be undone.');
    expect(confirmEmptyText(3, 'en')).toBe('Delete all 3 items permanently? This can’t be undone.');
  });
});

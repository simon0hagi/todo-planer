/**
 * Zusätzliche Prüfungen der Web-Logik, die nicht als sprachneutrale Testfälle vorliegen:
 * Zeitzonen-Umrechnung im Detail, Eigenschaften von `nextOccurrence`, Robustheit des Codecs.
 */
import { describe, expect, it } from 'vitest';
import { mergeRecord, parseRecord } from './codec';
import type { Recurrence, Settings } from './model';
import { nextOccurrence } from './recurrence';
import { resolveSettings } from './settings';
import { addDays, addMonths, isoWeekday, localDate, localToInstant, localToMs, msToInstant, toEpochDay } from './time';

describe('localToInstant (Sommerzeit-Regel aus LOGIC.md Abschnitt 3)', () => {
  it.each([
    // [Datum, Uhrzeit, Zone, erwarteter Zeitpunkt, Beschreibung]
    ['2026-11-20', '15:00', 'Europe/Berlin', '2026-11-20T14:00:00.000Z', 'Winterzeit'],
    ['2026-07-01', '15:00', 'Europe/Berlin', '2026-07-01T13:00:00.000Z', 'Sommerzeit'],
    ['2027-03-28', '02:00', 'Europe/Berlin', '2027-03-28T01:00:00.000Z', 'Beginn der Lücke → 03:00'],
    ['2027-03-28', '02:59', 'Europe/Berlin', '2027-03-28T01:59:00.000Z', 'Ende der Lücke → 03:59'],
    ['2027-03-28', '03:00', 'Europe/Berlin', '2027-03-28T01:00:00.000Z', 'erste Minute nach der Lücke'],
    ['2026-10-25', '02:00', 'Europe/Berlin', '2026-10-25T00:00:00.000Z', 'doppelt, erste Fassung'],
    ['2026-10-25', '02:59', 'Europe/Berlin', '2026-10-25T00:59:00.000Z', 'doppelt, erste Fassung'],
    ['2026-10-25', '03:00', 'Europe/Berlin', '2026-10-25T02:00:00.000Z', 'nach der Überlappung'],
    ['2027-03-14', '02:30', 'America/New_York', '2027-03-14T07:30:00.000Z', 'Lücke New York → 03:30 EDT'],
    ['2026-11-01', '01:30', 'America/New_York', '2026-11-01T05:30:00.000Z', 'doppelt New York → EDT'],
    ['2026-10-04', '02:30', 'Australia/Sydney', '2026-10-03T16:30:00.000Z', 'Lücke Sydney → 03:30 AEDT'],
    ['2027-04-04', '02:30', 'Australia/Sydney', '2027-04-03T15:30:00.000Z', 'doppelt Sydney → AEDT'],
    ['2026-10-04', '02:15', 'Australia/Lord_Howe', '2026-10-03T15:45:00.000Z', 'halbstündige Lücke → 02:45'],
    ['2026-11-15', '00:00', 'Asia/Kolkata', '2026-11-14T18:30:00.000Z', '+05:30'],
    ['2026-11-15', '12:00', 'UTC', '2026-11-15T12:00:00.000Z', 'UTC'],
  ])('%s %s %s → %s (%s)', (date, time, zone, expected) => {
    expect(localToInstant(date, time, zone)).toBe(expected);
  });

  it.each(['Europe/Berlin', 'America/New_York', 'Australia/Sydney', 'Australia/Lord_Howe', 'Asia/Kolkata'])(
    'Rundlauf über ein Jahr (beide Umstellungen) in 15-Minuten-Schritten: %s',
    (zone) => {
      const start = Date.parse('2026-07-01T00:00:00.000Z');
      const end = Date.parse('2027-07-01T00:00:00.000Z');
      const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
      for (let ms = start; ms < end; ms += 15 * 60_000) {
        const instant = msToInstant(ms);
        const date = localDate(instant, zone);
        const time = fmt.format(new Date(ms));
        const back = localToMs(date, time, zone);
        // Entweder derselbe Zeitpunkt, oder (Überlappung im Herbst) der frühere mit gleicher Wanduhr-Zeit.
        if (back !== ms) {
          expect(back).toBeLessThan(ms);
          expect(localDate(msToInstant(back), zone)).toBe(date);
          expect(fmt.format(new Date(back))).toBe(time);
        }
      }
    },
    30_000,
  );
});

describe('Datumsrechnung', () => {
  it('Monate addieren kürzt auf die Monatslänge', () => {
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2026-12-31', 2)).toBe('2027-02-28');
    expect(addMonths('2026-03-31', -1)).toBe('2026-02-28');
    expect(addMonths('2100-01-29', 1)).toBe('2100-02-28');
    expect(addMonths('2000-01-29', 1)).toBe('2000-02-29');
  });

  it('Tage und Wochentage über Jahresgrenzen', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-03-29', -1)).toBe('2026-03-28');
    expect(isoWeekday('2026-11-16')).toBe(1);
    expect(isoWeekday('2026-11-15')).toBe(7);
    expect(isoWeekday('1970-01-01')).toBe(4);
    expect(isoWeekday('1969-12-29')).toBe(1);
  });
});

describe('nextOccurrence: Eigenschaften', () => {
  const freqs: Recurrence['freq'][] = ['daily', 'weekly', 'monthly', 'yearly'];
  const weekdaySets = [[], [1], [3, 7], [1, 2, 3, 4, 5]];

  it('Ergebnis liegt immer nach max(D, C) bzw. nach C; Rhythmus bleibt verankert', () => {
    let checked = 0;
    for (const freq of freqs) {
      for (const interval of [1, 2, 3, 7]) {
        for (const weekdays of freq === 'weekly' ? weekdaySets : [[]]) {
          for (const monthDay of freq === 'monthly' || freq === 'yearly' ? [null, 1, 29, 31] : [null]) {
            for (const basis of ['deadline', 'completion'] as const) {
              const rec: Recurrence = { freq, interval, weekdays, monthDay, basis };
              for (let dOff = 0; dOff < 70; dOff += 9) {
                for (const cDelta of [-5, 0, 1, 30, 400]) {
                  const d = addDays('2026-01-01', dOff);
                  const c = addDays(d, cDelta);
                  const next = nextOccurrence(rec, d, c);
                  const t = c > d ? c : d;
                  if (basis === 'deadline') expect(next > t, `${JSON.stringify(rec)} ${d} ${c} → ${next}`).toBe(true);
                  else expect(next > c).toBe(true);
                  if (basis === 'deadline' && freq === 'daily') {
                    expect((toEpochDay(next) - toEpochDay(d)) % interval).toBe(0);
                  }
                  if (basis === 'deadline' && freq === 'weekly' && weekdays.length > 0) {
                    expect(weekdays).toContain(isoWeekday(next));
                  }
                  checked++;
                }
              }
            }
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });

  it('ungültiges Intervall führt nicht zu einer Endlosschleife', () => {
    const rec: Recurrence = { freq: 'weekly', interval: 0, weekdays: [], monthDay: null, basis: 'deadline' };
    expect(nextOccurrence(rec, '2026-11-16', '2026-11-16')).toBe('2026-11-23');
  });
});

describe('parseRecord / mergeRecord: Robustheit', () => {
  // Nicht-Objekte gibt es in Kotlin nicht als Eingabe (JsonObject); daher nicht in spec/vectors.
  it.each([
    undefined,
    null,
    0,
    true,
    '',
    'task',
    [],
    [{ type: 'label', id: 'l1', createdAt: '2026-11-15T10:00:00.000Z', updatedAt: '2026-11-15T10:00:00.000Z', deleted: false, name: 'x', color: 'red' }],
    {},
    { type: null },
    { type: 'task' },
    { type: 'task', id: 't1', createdAt: 5 },
    { type: 'settings', id: 'settings' },
    { type: 'filter', criteria: 'x' },
    { type: 'task', recurrence: { freq: 'daily' } },
  ])('wirft nie: %j', (raw) => {
    expect(() => parseRecord(raw)).not.toThrow();
    expect(parseRecord(raw).status).toBe('invalid');
  });

  it('„__proto__“ in der Rohfassung verändert keinen Prototyp', () => {
    const stored = JSON.parse('{"__proto__": {"polluted": true}, "type": "label"}') as unknown;
    const merged = mergeRecord(stored, {
      type: 'label',
      id: 'l1',
      createdAt: '2026-11-15T10:00:00.000Z',
      updatedAt: '2026-11-15T10:00:00.000Z',
      deleted: false,
      name: 'x',
      color: 'red',
    });
    expect(Object.getPrototypeOf(merged)).toBe(Object.prototype);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(merged, '__proto__')).toBe(true);
  });

  it('Rohfassung ist kein Objekt: nur der Datensatz', () => {
    const record = {
      type: 'reminder',
      id: 'r1',
      createdAt: '2026-11-15T10:00:00.000Z',
      updatedAt: '2026-11-15T11:00:00.000Z',
      deleted: false,
      taskId: 't1',
      kind: 'beforeDeadline',
      at: null,
      offsetMin: 40320,
    } as const;
    for (const stored of [[1, 2], 'x', 3, null]) expect(mergeRecord(stored, record)).toStrictEqual(record);
  });

  it('Schaltsekunde 23:59:60 ist kein gültiger Zeitpunkt', () => {
    const raw = { type: 'label', id: 'l1', createdAt: '2026-12-31T23:59:60.000Z', updatedAt: '2026-11-15T10:00:00.000Z', deleted: false, name: 'x', color: 'red' };
    expect(parseRecord(raw).status).toBe('invalid');
  });
});

describe('resolveSettings: Werte mit falschem Typ', () => {
  // In Kotlin nicht darstellbar (Settings hat Int?/LocalTime?); daher nicht in spec/vectors.
  it('falscher Typ oder keine Ganzzahl: Vorgabe', () => {
    const settings = {
      type: 'settings',
      id: 'settings',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      deleted: false,
      dailyCapacityMin: '300',
      defaultBlockMin: 1.5,
      weekStart: '7',
      defaultReminderTime: '24:00',
      plannerStartHour: 9,
      purgeMonths: 2.5,
      defaultReminderAllDayMin: '1440',
      defaultReminderTimedMin: 1.5,
    } as unknown as Settings;
    expect(resolveSettings(settings)).toStrictEqual({
      dailyCapacityMin: 480,
      defaultBlockMin: 60,
      weekStart: 1,
      defaultReminderTime: '09:00',
      plannerStartHour: 9,
      purgeMonths: 6,
      defaultReminderAllDayMin: 1440,
      defaultReminderTimedMin: 60,
    });
  });
});

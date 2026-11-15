/** Wiederholung – LOGIK.md Abschnitt 1. */
import type { LocalDate, Recurrence } from './model';
import {
  addDays,
  addMonths,
  addYears,
  dateInMonth,
  isoWeekday,
  mondayOf,
  parseDate,
  toEpochDay,
} from './time';

/** Ungültige Intervalle (laut Schema 1–365) führen nie zu Endlosschleifen. */
function safeInterval(interval: number): number {
  return Number.isFinite(interval) && interval >= 1 ? Math.floor(interval) : 1;
}

/** `monthDay` (1–31) oder, wenn nicht gesetzt/ungültig, der Tag der Deadline. */
function targetDay(monthDay: number | null, deadlineDay: number): number {
  return monthDay !== null && Number.isInteger(monthDay) && monthDay >= 1 && monthDay <= 31
    ? monthDay
    : deadlineDay;
}

/**
 * Nächster Termin einer wiederkehrenden Aufgabe.
 *
 * @param deadlineDate   bisherige Deadline `D`
 * @param completionDate Tag der Erledigung `C` (lokal)
 */
export function nextOccurrence(
  recurrence: Recurrence,
  deadlineDate: LocalDate,
  completionDate: LocalDate,
): LocalDate {
  const interval = safeInterval(recurrence.interval);

  if (recurrence.basis === 'completion') {
    const c = completionDate;
    switch (recurrence.freq) {
      case 'daily':
        return addDays(c, interval);
      case 'weekly':
        return addDays(c, 7 * interval);
      case 'monthly':
        return addMonths(c, interval);
      case 'yearly':
        return addYears(c, interval);
    }
  }

  // basis: "deadline" – frühester Termin des Rhythmus nach T = max(D, C).
  const d = deadlineDate;
  const t = completionDate > deadlineDate ? completionDate : deadlineDate;
  const dDay = toEpochDay(d);
  const tDay = toEpochDay(t);

  switch (recurrence.freq) {
    case 'daily': {
      const k = Math.floor((tDay - dDay) / interval) + 1;
      return addDays(d, k * interval);
    }

    case 'weekly': {
      const valid = recurrence.weekdays.filter((w) => Number.isInteger(w) && w >= 1 && w <= 7);
      const days = valid.length > 0 ? [...new Set(valid)].sort((a, b) => a - b) : [isoWeekday(d)];
      const week0 = mondayOf(d);
      const week0Day = toEpochDay(week0);
      const step = 7 * interval;
      // Erste in Frage kommende Rhythmus-Woche: die, in der T liegt (oder die davor).
      let j = Math.max(0, Math.floor((tDay - week0Day) / step) - 1);
      for (;;) {
        const monday = addDays(week0, j * step);
        for (const w of days) {
          const candidate = addDays(monday, w - 1);
          if (candidate > t) return candidate;
        }
        j += 1;
      }
    }

    case 'monthly': {
      const p = parseDate(d);
      const q = parseDate(t);
      const day = targetDay(recurrence.monthDay, p.day);
      const monthsBetween = (q.year - p.year) * 12 + (q.month - p.month);
      let j = Math.max(0, Math.floor(monthsBetween / interval) - 1);
      for (;;) {
        const candidate = dateInMonth(p.year, p.month, j * interval, day);
        if (candidate > t) return candidate;
        j += 1;
      }
    }

    case 'yearly': {
      const p = parseDate(d);
      const q = parseDate(t);
      const day = targetDay(recurrence.monthDay, p.day);
      let j = Math.max(0, Math.floor((q.year - p.year) / interval) - 1);
      for (;;) {
        const candidate = dateInMonth(p.year, p.month, j * interval * 12, day);
        if (candidate > t) return candidate;
        j += 1;
      }
    }
  }
}

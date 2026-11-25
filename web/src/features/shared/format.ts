/** Datum, Uhrzeit und Dauer nach UI-LEITFADEN „Datum und Zeit“. */
import { isoWeekday, localTimeOfDayMs, parseDate, toEpochDay } from '../../core/time';
import { localDate, type Instant, type LocalDate, type LocalTime } from '../../core';

const WEEKDAYS = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
const WEEKDAYS_SHORT = ['Mo.', 'Di.', 'Mi.', 'Do.', 'Fr.', 'Sa.', 'So.'];
const MONTHS_SHORT = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sept.', 'Okt.', 'Nov.', 'Dez.'];

export function weekdayName(date: LocalDate): string {
  return WEEKDAYS[isoWeekday(date) - 1] ?? '';
}

export function weekdayShort(isoDay: number): string {
  return WEEKDAYS_SHORT[isoDay - 1] ?? '';
}

export function weekdayLong(isoDay: number): string {
  return WEEKDAYS[isoDay - 1] ?? '';
}

/** `Mi., 18. Nov.` bzw. `18. Nov. 2027` in einem anderen Jahr. */
export function formatAbsoluteDate(date: LocalDate, today: LocalDate): string {
  const p = parseDate(date);
  const month = MONTHS_SHORT[p.month - 1] ?? '';
  if (p.year !== parseDate(today).year) return `${p.day}. ${month} ${p.year}`;
  return `${WEEKDAYS_SHORT[isoWeekday(date) - 1] ?? ''}, ${p.day}. ${month}`;
}

/** „Heute“, „Morgen“, „Gestern“, Wochentag innerhalb der nächsten 6 Tage, sonst absolut. */
export function formatRelativeDate(date: LocalDate, today: LocalDate): string {
  const diff = toEpochDay(date) - toEpochDay(today);
  if (diff === 0) return 'Heute';
  if (diff === 1) return 'Morgen';
  if (diff === -1) return 'Gestern';
  if (diff > 1 && diff <= 6) return weekdayName(date);
  return formatAbsoluteDate(date, today);
}

const MONTHS_LONG = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

/** Für Bildschirmleser: `Montag, 30. November` bzw. mit Jahr in einem anderen Jahr. */
export function formatLongDate(date: LocalDate, today: LocalDate): string {
  const p = parseDate(date);
  const base = `${weekdayName(date)}, ${p.day}. ${MONTHS_LONG[p.month - 1] ?? ''}`;
  return p.year !== parseDate(today).year ? `${base} ${p.year}` : base;
}

export function formatDeadline(date: LocalDate, time: LocalTime | null, today: LocalDate): string {
  const d = formatRelativeDate(date, today);
  return time ? `${d} ${time}` : d;
}

export function formatTimeOfInstant(instant: Instant, zone: string): LocalTime {
  const ms = localTimeOfDayMs(instant, zone);
  const minutes = Math.floor(ms / 60_000);
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

/** Zeitpunkt relativ: „Morgen 14:30“. */
export function formatInstant(instant: Instant, today: LocalDate, zone: string): string {
  return `${formatRelativeDate(localDate(instant, zone), today)} ${formatTimeOfInstant(instant, zone)}`;
}

/** Ganze Zahl mit Tausenderpunkt (`10.000`), unabhängig von den Sprachdaten des Browsers. */
export function formatCount(n: number): string {
  return String(Math.trunc(n)).replace(/\B(?=(\d{3})+$)/g, '.');
}

/** `45 min`, `1 h 30 min`, `2 h`. */
export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** Abstand vor einem Bezugspunkt: „30 min“, „1 h“, „1 Tag“, „2 Tage“. */
export function formatOffset(minutes: number): string {
  if (minutes === 0) return 'Zum Zeitpunkt';
  if (minutes % 1440 === 0) {
    const d = minutes / 1440;
    return d === 1 ? '1 Tag vorher' : `${d} Tage vorher`;
  }
  return `${formatDuration(minutes)} vorher`;
}

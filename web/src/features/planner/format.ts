/** Texte des Planers (wie android/.../PlannerFormat.kt). */
import { isoWeekday, parseDate } from '../../core/time';
import type { LocalDate } from '../../core/model';
import { formatAbsoluteDate, weekdayShort } from '../shared/format';

const MONTHS_SHORT = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sept.', 'Okt.', 'Nov.', 'Dez.'];
const WEEKDAYS = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];

/** Minute des Tages als `14:30`; 1440 wird `24:00`. */
export function formatMinute(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
}

/** `14:00–15:30` */
export function formatMinuteRange(startMin: number, endMin: number): string {
  return `${formatMinute(startMin)}–${formatMinute(endMin)}`;
}

/** Wochentag kurz ohne Punkt: `Mo`. */
export function formatWeekdayShort(date: LocalDate): string {
  return weekdayShort(isoWeekday(date)).replace('.', '');
}

/** `Montag, 16. November 2026` für Screenreader. */
export function formatFullDate(date: LocalDate): string {
  const p = parseDate(date);
  const months = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  return `${WEEKDAYS[isoWeekday(date) - 1] ?? ''}, ${p.day}. ${months[p.month - 1] ?? ''} ${p.year}`;
}

function dayMonth(date: LocalDate, withYear: boolean): string {
  const p = parseDate(date);
  const text = `${p.day}. ${MONTHS_SHORT[p.month - 1] ?? ''}`;
  return withYear ? `${text} ${p.year}` : text;
}

/**
 * Überschrift: ein Tag `Mo., 16. Nov.`; mehrere im selben Monat `16.–18. Nov.`, sonst
 * `30. Nov. – 2. Dez.`; mit Jahr, wenn es nicht das laufende ist oder der Bereich ein Jahresende
 * überspannt.
 */
export function formatDayRange(first: LocalDate, last: LocalDate, today: LocalDate): string {
  if (first === last) return formatAbsoluteDate(first, today);
  const a = parseDate(first);
  const b = parseDate(last);
  const sameYear = a.year === b.year;
  const withYear = !sameYear || a.year !== parseDate(today).year;
  const end = dayMonth(last, withYear);
  if (sameYear && a.month === b.month) return `${a.day}.–${end}`;
  if (sameYear) return `${dayMonth(first, false)} – ${end}`;
  return `${dayMonth(first, true)} – ${end}`;
}

/** Kurzform für Summen im Tageskopf: `45 min`, `2 h`, `2 h 30`. */
export function formatLoad(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, '0')}`;
}

/** Ausführlich für Screenreader: `45 min`, `2 h`, `2 h 30 min`. */
export function formatLoadSpoken(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

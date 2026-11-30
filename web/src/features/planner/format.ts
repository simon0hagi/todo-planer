/** Planner texts (like android/.../PlannerFormat.kt); dates follow the UI language (AP31). */
import { isoWeekday, parseDate } from '../../core/time';
import type { LocalDate } from '../../core/model';
import type { Language } from '../../app/i18n/language';
import { formatAbsoluteDate, formatDayMonth, monthLong, weekdayLong, weekdayShort } from '../shared/format';

/** Minute of the day as `14:30`; 1440 becomes `24:00`. */
export function formatMinute(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
}

/** `14:00–15:30` */
export function formatMinuteRange(startMin: number, endMin: number): string {
  return `${formatMinute(startMin)}–${formatMinute(endMin)}`;
}

/** Short weekday without a dot: `Mo` / `Mon`. */
export function formatWeekdayShort(date: LocalDate, lang: Language): string {
  return weekdayShort(isoWeekday(date), lang).replace('.', '');
}

/** For screen readers: `Montag, 16. November 2026` / `Monday, 16 November 2026`. */
export function formatFullDate(date: LocalDate, lang: Language): string {
  const p = parseDate(date);
  const weekday = weekdayLong(isoWeekday(date), lang);
  const month = monthLong(p.month, lang);
  return lang === 'de' ? `${weekday}, ${p.day}. ${month} ${p.year}` : `${weekday}, ${p.day} ${month} ${p.year}`;
}

/**
 * Heading: one day `Mo., 16. Nov.` / `Mon 16 Nov`; several in the same month `16.–18. Nov.` /
 * `16–18 Nov`, otherwise `30. Nov. – 2. Dez.` / `30 Nov – 2 Dec`; with the year if it is not the
 * current one or the range spans a year end.
 */
export function formatDayRange(first: LocalDate, last: LocalDate, today: LocalDate, lang: Language): string {
  if (first === last) return formatAbsoluteDate(first, today, lang);
  const a = parseDate(first);
  const b = parseDate(last);
  const sameYear = a.year === b.year;
  const withYear = !sameYear || a.year !== parseDate(today).year;
  const end = formatDayMonth(last, lang, withYear);
  if (sameYear && a.month === b.month) return lang === 'de' ? `${a.day}.–${end}` : `${a.day}–${end}`;
  if (sameYear) return `${formatDayMonth(first, lang)} – ${end}`;
  return `${formatDayMonth(first, lang, true)} – ${end}`;
}

/** Short form for sums in the day header: `45 min`, `2 h`, `2 h 30`. */
export function formatLoad(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, '0')}`;
}

/** Spelled out for screen readers: `45 min`, `2 h`, `2 h 30 min`. */
export function formatLoadSpoken(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

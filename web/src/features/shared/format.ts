/**
 * Date, time and duration texts (UI-GUIDE "Date and time"). Every function takes the UI language
 * (AP31): German as before, English with British conventions (24-hour clock, day before month).
 */
import { isoWeekday, localTimeOfDayMs, parseDate, toEpochDay } from '../../core/time';
import { formatDuration, localDate, type Instant, type LocalDate, type LocalTime } from '../../core';
import type { Language } from '../../app/i18n/language';

const WEEKDAYS: Record<Language, readonly string[]> = {
  de: ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'],
  en: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
};
const WEEKDAYS_SHORT: Record<Language, readonly string[]> = {
  de: ['Mo.', 'Di.', 'Mi.', 'Do.', 'Fr.', 'Sa.', 'So.'],
  en: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
};
const MONTHS_SHORT: Record<Language, readonly string[]> = {
  de: ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sept.', 'Okt.', 'Nov.', 'Dez.'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
};
const MONTHS_LONG: Record<Language, readonly string[]> = {
  de: ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};

export function weekdayName(date: LocalDate, lang: Language): string {
  return WEEKDAYS[lang][isoWeekday(date) - 1] ?? '';
}

/** `Mo.` / `Mon` */
export function weekdayShort(isoDay: number, lang: Language): string {
  return WEEKDAYS_SHORT[lang][isoDay - 1] ?? '';
}

export function weekdayLong(isoDay: number, lang: Language): string {
  return WEEKDAYS[lang][isoDay - 1] ?? '';
}

/** Short month name: `Nov.` / `Nov`. */
export function monthShort(month: number, lang: Language): string {
  return MONTHS_SHORT[lang][month - 1] ?? '';
}

/** Long month name: `November`. */
export function monthLong(month: number, lang: Language): string {
  return MONTHS_LONG[lang][month - 1] ?? '';
}

/** Day and short month: `18. Nov.` / `18 Nov`, optionally with the year. */
export function formatDayMonth(date: LocalDate, lang: Language, withYear = false): string {
  const p = parseDate(date);
  const text = lang === 'de' ? `${p.day}. ${monthShort(p.month, lang)}` : `${p.day} ${monthShort(p.month, lang)}`;
  return withYear ? `${text} ${p.year}` : text;
}

/** `Mi., 18. Nov.` / `Wed 18 Nov`; in another year `18. Nov. 2027` / `18 Nov 2027`. */
export function formatAbsoluteDate(date: LocalDate, today: LocalDate, lang: Language): string {
  const p = parseDate(date);
  if (p.year !== parseDate(today).year) return formatDayMonth(date, lang, true);
  const weekday = weekdayShort(isoWeekday(date), lang);
  return lang === 'de' ? `${weekday}, ${formatDayMonth(date, lang)}` : `${weekday} ${formatDayMonth(date, lang)}`;
}

/**
 * Date before a time range: `Fr., 28. Nov.` / `Fri, 28 Nov` (as in "Fri, 28 Nov, 09:00–10:30");
 * in another year `28. Nov. 2027` / `28 Nov 2027`.
 */
export function formatRangeDate(date: LocalDate, today: LocalDate, lang: Language): string {
  if (lang === 'de' || parseDate(date).year !== parseDate(today).year) return formatAbsoluteDate(date, today, lang);
  return `${weekdayShort(isoWeekday(date), lang)}, ${formatDayMonth(date, lang)}`;
}

/** `Mi., 18. Nov. 2026` / `Wed, 18 Nov 2026`: always with weekday and year. */
export function formatDateWithYear(date: LocalDate, lang: Language): string {
  return `${weekdayShort(isoWeekday(date), lang)}, ${formatDayMonth(date, lang, true)}`;
}

/** Today / Tomorrow / Yesterday, the weekday within the next 6 days, otherwise absolute. */
export function formatRelativeDate(date: LocalDate, today: LocalDate, lang: Language): string {
  const diff = toEpochDay(date) - toEpochDay(today);
  if (diff === 0) return lang === 'de' ? 'Heute' : 'Today';
  if (diff === 1) return lang === 'de' ? 'Morgen' : 'Tomorrow';
  if (diff === -1) return lang === 'de' ? 'Gestern' : 'Yesterday';
  if (diff > 1 && diff <= 6) return weekdayName(date, lang);
  return formatAbsoluteDate(date, today, lang);
}

/** For screen readers: `Montag, 30. November` / `Monday, 30 November`, with year in another year. */
export function formatLongDate(date: LocalDate, today: LocalDate, lang: Language): string {
  const p = parseDate(date);
  const dayMonth = lang === 'de' ? `${p.day}. ${monthLong(p.month, lang)}` : `${p.day} ${monthLong(p.month, lang)}`;
  const base = `${weekdayName(date, lang)}, ${dayMonth}`;
  return p.year !== parseDate(today).year ? `${base} ${p.year}` : base;
}

export function formatDeadline(date: LocalDate, time: LocalTime | null, today: LocalDate, lang: Language): string {
  const d = formatRelativeDate(date, today, lang);
  return time ? `${d} ${time}` : d;
}

/** 24-hour time of an instant in `zone` (same in both languages). */
export function formatTimeOfInstant(instant: Instant, zone: string): LocalTime {
  const ms = localTimeOfDayMs(instant, zone);
  const minutes = Math.floor(ms / 60_000);
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

/** Relative instant: `Morgen 14:30` / `Tomorrow 14:30`. */
export function formatInstant(instant: Instant, today: LocalDate, zone: string, lang: Language): string {
  return `${formatRelativeDate(localDate(instant, zone), today, lang)} ${formatTimeOfInstant(instant, zone)}`;
}

/** Whole number with grouping (`10.000` / `10,000`), independent of the browser's locale data. */
export function formatCount(n: number, lang: Language): string {
  return String(Math.trunc(n)).replace(/\B(?=(\d{3})+$)/g, lang === 'de' ? '.' : ',');
}

/** Duration texts come from the logic (LOGIC.md 18, W16): `45 min`, `1 h 30 min`, `2 h`, same in both languages. */
export { formatDuration } from '../../core';

const MIN_PER_WEEK = 10_080;

/**
 * Offset before a point in time: „30 min vorher“, „2 Tage vorher“, „1 Woche vorher“ / "30 min before",
 * "2 days before", "1 week before". Multiples of a week are named in weeks (AP32), as in the settings picker.
 */
export function formatOffset(minutes: number, lang: Language): string {
  if (lang === 'de') {
    if (minutes === 0) return 'Zum Zeitpunkt';
    if (minutes % MIN_PER_WEEK === 0) {
      const w = minutes / MIN_PER_WEEK;
      return w === 1 ? '1 Woche vorher' : `${w} Wochen vorher`;
    }
    if (minutes % 1440 === 0) {
      const d = minutes / 1440;
      return d === 1 ? '1 Tag vorher' : `${d} Tage vorher`;
    }
    return `${formatDuration(minutes)} vorher`;
  }
  if (minutes === 0) return 'At the time';
  if (minutes % MIN_PER_WEEK === 0) {
    const w = minutes / MIN_PER_WEEK;
    return w === 1 ? '1 week before' : `${w} weeks before`;
  }
  if (minutes % 1440 === 0) {
    const d = minutes / 1440;
    return d === 1 ? '1 day before' : `${d} days before`;
  }
  return `${formatDuration(minutes)} before`;
}

/**
 * Datums- und Zeitzonenrechnung ohne globales `Temporal` und ohne Bibliothek.
 *
 * - Kalenderdaten (`JJJJ-MM-TT`) werden als „Tag seit 1970-01-01“ gerechnet (UTC-Mitternacht),
 *   damit Sommerzeit und die Zone des Rechners keine Rolle spielen.
 * - Zeitzonen werden über `Intl.DateTimeFormat` ausgewertet (IANA-Name, z. B. `Europe/Berlin`).
 *   Lokal → UTC folgt LOGIC.md Abschnitt 3: Lücke (Frühjahr) → die um die Lücke spätere Zeit,
 *   doppelte Zeit (Herbst) → die erste. Das entspricht `java.time` bzw. Temporal „compatible“.
 */
import type { Instant, LocalDate, LocalTime } from './model';

const MS_PER_DAY = 86_400_000;

// ---------------------------------------------------------------------------
// Kalenderdaten
// ---------------------------------------------------------------------------

export interface DateParts {
  year: number;
  /** 1–12 */
  month: number;
  /** 1–31 */
  day: number;
}

/** UTC-Millisekunden für ein Datum mit Uhrzeit; korrekt auch für Jahre 0–99. */
export function utcMs(year: number, month: number, day: number, hour = 0, minute = 0, second = 0): number {
  const d = new Date(0);
  d.setUTCFullYear(year, month - 1, day);
  d.setUTCHours(hour, minute, second, 0);
  return d.getTime();
}

export function parseDate(date: LocalDate): DateParts {
  return {
    year: Number(date.slice(0, 4)),
    month: Number(date.slice(5, 7)),
    day: Number(date.slice(8, 10)),
  };
}

function pad(n: number, width: number): string {
  return String(n).padStart(width, '0');
}

export function formatDate(p: DateParts): LocalDate {
  return `${pad(p.year, 4)}-${pad(p.month, 2)}-${pad(p.day, 2)}`;
}

/** Tage seit 1970-01-01. */
export function toEpochDay(date: LocalDate): number {
  const p = parseDate(date);
  return Math.round(utcMs(p.year, p.month, p.day) / MS_PER_DAY);
}

export function fromEpochDay(epochDay: number): LocalDate {
  const d = new Date(epochDay * MS_PER_DAY);
  return formatDate({ year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() });
}

export function addDays(date: LocalDate, days: number): LocalDate {
  return fromEpochDay(toEpochDay(date) + days);
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  const lengths = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return lengths[month - 1] ?? 31;
}

/** Monat (Jahr, Monat) plus `months`; der Tag wird auf die Monatslänge gekürzt. */
export function dateInMonth(year: number, month: number, months: number, day: number): LocalDate {
  const index = year * 12 + (month - 1) + months;
  const y = Math.floor(index / 12);
  const m = index - y * 12 + 1;
  return formatDate({ year: y, month: m, day: Math.min(day, daysInMonth(y, m)) });
}

/** Datum plus `months` Monate, Tag auf Monatslänge gekürzt (31.01. + 1 → 28./29.02.). */
export function addMonths(date: LocalDate, months: number): LocalDate {
  const p = parseDate(date);
  return dateInMonth(p.year, p.month, months, p.day);
}

/** Datum plus `years` Jahre, 29.02. → 28.02. in Nicht-Schaltjahren. */
export function addYears(date: LocalDate, years: number): LocalDate {
  return addMonths(date, years * 12);
}

/** ISO-Wochentag: 1 = Montag … 7 = Sonntag. */
export function isoWeekday(date: LocalDate): number {
  // 1970-01-01 war ein Donnerstag (4).
  return ((((toEpochDay(date) + 3) % 7) + 7) % 7) + 1;
}

/** Montag der Woche, in der `date` liegt. */
export function mondayOf(date: LocalDate): LocalDate {
  return addDays(date, 1 - isoWeekday(date));
}

// ---------------------------------------------------------------------------
// Zeitzonen
// ---------------------------------------------------------------------------

interface WallClock extends DateParts {
  hour: number;
  minute: number;
  second: number;
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function formatterFor(zone: string): Intl.DateTimeFormat {
  let f = formatterCache.get(zone);
  if (!f) {
    // Wirft RangeError bei unbekannter Zone – das ist ein Programmierfehler des Aufrufers.
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      calendar: 'gregory',
      numberingSystem: 'latn',
      era: 'short',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
      hourCycle: 'h23',
    });
    formatterCache.set(zone, f);
  }
  return f;
}

/** Lokale Wanduhr-Zeit eines UTC-Zeitpunkts (Millisekunden werden abgeschnitten). */
function wallClock(ms: number, zone: string): WallClock {
  const parts = formatterFor(zone).formatToParts(new Date(ms));
  const out: WallClock = { year: 0, month: 0, day: 0, hour: 0, minute: 0, second: 0 };
  let bc = false;
  for (const part of parts) {
    switch (part.type) {
      case 'year':
        out.year = Number(part.value);
        break;
      case 'month':
        out.month = Number(part.value);
        break;
      case 'day':
        out.day = Number(part.value);
        break;
      case 'hour':
        // Manche Engines liefern „24“ für Mitternacht.
        out.hour = Number(part.value) % 24;
        break;
      case 'minute':
        out.minute = Number(part.value);
        break;
      case 'second':
        out.second = Number(part.value);
        break;
      case 'era':
        bc = part.value === 'BC' || part.value === 'B';
        break;
      default:
        break;
    }
  }
  if (bc) out.year = 1 - out.year;
  return out;
}

/** Wanduhr-Zeit als „UTC-Millisekunden“ (lokale Felder so gelesen, als wären sie UTC). */
function wallMs(ms: number, zone: string): number {
  const w = wallClock(ms, zone);
  return utcMs(w.year, w.month, w.day, w.hour, w.minute, w.second) + (((ms % 1000) + 1000) % 1000);
}

/** Abstand der Zone zu UTC in Millisekunden zum Zeitpunkt `ms`. */
function offsetMs(ms: number, zone: string): number {
  return wallMs(ms, zone) - ms;
}

export function instantToMs(instant: Instant): number {
  return Date.parse(instant);
}

export function msToInstant(ms: number): Instant {
  return new Date(ms).toISOString();
}

/** Lokales Datum eines Zeitpunkts in `zone`. */
export function localDate(instant: Instant, zone: string): LocalDate {
  return formatDate(wallClock(instantToMs(instant), zone));
}

/** Lokale Uhrzeit eines Zeitpunkts als Millisekunden seit lokaler Mitternacht. */
export function localTimeOfDayMs(instant: Instant, zone: string): number {
  const ms = instantToMs(instant);
  const w = wallClock(ms, zone);
  return ((w.hour * 60 + w.minute) * 60 + w.second) * 1000 + (((ms % 1000) + 1000) % 1000);
}

/** `HH:mm` → Millisekunden seit Mitternacht. */
export function timeToMs(time: LocalTime): number {
  return (Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))) * 60_000;
}

/**
 * Lokales Datum + Uhrzeit in `zone` → UTC-Millisekunden.
 * Lücke → um die Lücke später; doppelt → der frühere Zeitpunkt.
 */
export function localToMs(date: LocalDate, time: LocalTime, zone: string): number {
  const p = parseDate(date);
  const wall = utcMs(p.year, p.month, p.day, Number(time.slice(0, 2)), Number(time.slice(3, 5)));
  // Offsets einen Tag vor und nach der Wanduhr-Zeit; Umstellungen liegen weiter auseinander.
  const before = offsetMs(wall - MS_PER_DAY, zone);
  const after = offsetMs(wall + MS_PER_DAY, zone);
  const candidates = before === after ? [wall - before] : [wall - before, wall - after];
  const valid = candidates.filter((c) => wallMs(c, zone) === wall);
  if (valid.length > 0) return Math.min(...valid);
  // Lücke: mit dem Offset vor der Umstellung rechnen → landet um die Lücke später.
  return wall - before;
}

export function localToInstant(date: LocalDate, time: LocalTime, zone: string): Instant {
  return msToInstant(localToMs(date, time, zone));
}

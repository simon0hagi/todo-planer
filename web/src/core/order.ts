/** Reihenfolge – LOGIK.md Abschnitt 6, DATENMODELL.md „Reihenfolge“. */

export const SORT_STEP = 1024;
/** Unterhalb dieses Abstands wird neu durchnummeriert. */
export const RENUMBER_THRESHOLD = 0.000001;

/**
 * `sortOrder` für ein Element zwischen zwei Nachbarn (`null` = kein Nachbar).
 * Kein Nachbar → 1024; nur davor → davor + 1024; nur danach → danach − 1024; beide → Mittelwert.
 */
export function sortOrderBetween(before: number | null, after: number | null): number {
  if (before === null && after === null) return SORT_STEP;
  if (after === null) return (before as number) + SORT_STEP;
  if (before === null) return after - SORT_STEP;
  return (before + after) / 2;
}

/** Wahr, wenn beide Nachbarn vorhanden sind und ihr Abstand kleiner als 0,000001 ist. */
export function needsRenumber(before: number | null, after: number | null): boolean {
  if (before === null || after === null) return false;
  return Math.abs(after - before) < RENUMBER_THRESHOLD;
}

/** Neue Werte für eine Liste mit `n` Elementen: 1024, 2048, … */
export function renumber(n: number): number[] {
  const count = Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  return Array.from({ length: count }, (_, i) => (i + 1) * SORT_STEP);
}

/** Textvergleich nach UTF-16-Codeeinheiten (wie `String.compareTo` in Kotlin), nicht nach Sprache. */
export function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function compareNumber(a: number, b: number): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

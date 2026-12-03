/**
 * Plural helper without a library. English and German both use "one" for exactly 1 and "other"
 * for everything else (0, 2, 1.5 …), so one rule serves both languages.
 */
export function plural(n: number, one: string, other: string): string {
  return n === 1 ? one : other;
}

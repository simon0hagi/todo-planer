/**
 * Beschreibungsauszug unter dem Titel (W13, UI-LEITFADEN „Vorgaben für AP27“). Reine Funktionen.
 *
 * - Höchstens die ersten 200 Zeichen der Beschreibung (Unicode-Zeichen, nicht UTF-16-Einheiten).
 * - Gewöhnlicher Text: Zeilenumbrüche und mehrfache Leerzeichen werden zu einem Leerzeichen.
 * - Aufzählungszeilen (nach Leerraum `- `, `* `, `• ` oder `1. `) stehen auf einer eigenen Zeile;
 *   Text davor (bzw. dazwischen) bildet eine Zeile für sich. Leere Zeilen fallen weg.
 * - Gezeigt werden höchstens `maxLines` Zeilen; gibt es mehr (oder wurde nach 200 Zeichen
 *   abgeschnitten), endet die letzte gezeigte Zeile mit „…“.
 */

export const EXCERPT_MAX_CHARS = 200;

/** Zeilen je Ort: mit Aufzählung bis zu drei (Listen) bzw. vier (Board). */
export const EXCERPT_LIST_LINES = { list: 3, board: 4 } as const;

export type ExcerptPlace = keyof typeof EXCERPT_LIST_LINES;

export interface Excerpt {
  /** Zeilen zum Anzeigen, die letzte ggf. mit „…“. */
  lines: string[];
  /** Mindestens eine Aufzählungszeile: jede Zeile einzeln abschneiden, sonst eine Textzeile. */
  list: boolean;
}

const BULLET = /^(?:[-*•]\s|\d+\.\s)/u;

/** Zerlegt den Anfang der Beschreibung in Zeilen (ohne Höhenbegrenzung). */
export function splitExcerpt(description: string): { lines: string[]; list: boolean; cut: boolean } {
  const chars = Array.from(description);
  const cut = chars.length > EXCERPT_MAX_CHARS;
  const head = cut ? chars.slice(0, EXCERPT_MAX_CHARS).join('') : description;
  const lines: string[] = [];
  let paragraph: string[] = [];
  let list = false;
  const flush = () => {
    const text = paragraph.join(' ').replace(/\s+/gu, ' ').trim();
    if (text !== '') lines.push(text);
    paragraph = [];
  };
  for (const raw of head.split(/\r\n|\r|\n/u)) {
    const line = raw.trim();
    if (line === '') continue;
    if (BULLET.test(line)) {
      flush();
      list = true;
      lines.push(line);
    } else {
      paragraph.push(line);
    }
  }
  flush();
  return { lines, list, cut };
}

/** Auszug für `place`; `null`, wenn die Beschreibung nichts Sichtbares enthält. */
export function descriptionExcerpt(description: string, place: ExcerptPlace): Excerpt | null {
  const { lines, list, cut } = splitExcerpt(description);
  if (lines.length === 0) return null;
  const max = list ? EXCERPT_LIST_LINES[place] : 1;
  const shown = lines.slice(0, max);
  if (lines.length > max || cut) {
    const last = shown.length - 1;
    shown[last] = `${(shown[last] as string).replace(/[\s.…]+$/u, '')}…`;
  }
  return { lines: shown, list };
}

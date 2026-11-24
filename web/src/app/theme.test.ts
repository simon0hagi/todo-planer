/**
 * Farbwerte in theme.css gegen die Tabelle „Farben“ in docs/UI-LEITFADEN.md (AP22b) und
 * nachgerechnete Kontraste nach WCAG 2.1.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Tests laufen in web/ (npm test).
const css = readFileSync(join(process.cwd(), 'src', 'app', 'theme.css'), 'utf8');
const guide = readFileSync(join(process.cwd(), '..', 'docs', 'UI-LEITFADEN.md'), 'utf8');

type Pair = { light: string; dark: string };

/** Zeilen `| Name | `#hex` | `#hex` |` aus dem Abschnitt „Farben“. */
function guideTable(): Map<string, Pair> {
  const start = guide.indexOf('\n## Farben');
  const end = guide.indexOf('\n## ', start + 1);
  const rows = new Map<string, Pair>();
  for (const line of guide.slice(start, end).split('\n')) {
    const m = /^\|\s*(.+?)\s*\|\s*`(#[0-9A-Fa-f]{6})`\s*\|\s*`(#[0-9A-Fa-f]{6})`\s*\|$/.exec(line.trim());
    if (m) rows.set(m[1] as string, { light: (m[2] as string).toLowerCase(), dark: (m[3] as string).toLowerCase() });
  }
  return rows;
}

function block(selectorStart: string): Map<string, string> {
  const at = css.indexOf(selectorStart);
  if (at < 0) throw new Error(`Block fehlt: ${selectorStart}`);
  const open = css.indexOf('{', at);
  const close = css.indexOf('}', open);
  const vars = new Map<string, string>();
  for (const m of css.slice(open + 1, close).matchAll(/(--[\w-]+):\s*([^;]+);/g)) vars.set(m[1] as string, (m[2] as string).trim().toLowerCase());
  return vars;
}

const light = block(':root {');
const darkMedia = block(":root:not([data-theme='light'])");
const darkForced = block(":root[data-theme='dark']");

const ROLES: Record<string, string> = {
  Akzent: '--accent',
  'Text auf Akzent': '--on-accent',
  Hintergrund: '--bg',
  'Fläche (Karten, Leisten)': '--surface',
  'Fläche erhöht (Dialoge)': '--surface-raised',
  Trennlinie: '--line',
  'Feldrand (Eingabefelder, Auswahl, Kontrollkästchen)': '--field-border',
  Text: '--text',
  'Text gedämpft': '--muted',
  'Fehler / überfällig': '--danger',
  '1': '--prio-1',
  '2': '--prio-2',
  '3': '--prio-3',
  '4': '--prio-4',
  '`red`': '--c-red',
  '`orange`': '--c-orange',
  '`yellow`': '--c-yellow',
  '`green`': '--c-green',
  '`teal`': '--c-teal',
  '`blue`': '--c-blue',
  '`violet`': '--c-violet',
  '`pink`': '--c-pink',
  '`gray`': '--c-gray',
};

function luminance(hex: string): number {
  const ch = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = ch.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

describe('theme.css entspricht der Farbtabelle', () => {
  const table = guideTable();

  it('liest alle Rollen aus dem Leitfaden', () => {
    expect([...table.keys()].sort()).toEqual(Object.keys(ROLES).sort());
  });

  it.each(Object.entries(ROLES))('%s → %s hell und dunkel', (role, cssVar) => {
    const want = table.get(role) as Pair;
    expect(light.get(cssVar)).toBe(want.light);
    expect(darkMedia.get(cssVar)).toBe(want.dark);
    expect(darkForced.get(cssVar)).toBe(want.dark);
  });

  it('Abdunklung: hell Schwarz 40 %, dunkel Schwarz 60 %', () => {
    expect(guide).toMatch(/\| Abdunklung hinter Dialogen \| `#000000` mit 40 % \| `#000000` mit 60 % \|/);
    expect(light.get('--scrim')).toBe('rgb(0 0 0 / 0.4)');
    expect(darkMedia.get('--scrim')).toBe('rgb(0 0 0 / 0.6)');
    expect(darkForced.get('--scrim')).toBe('rgb(0 0 0 / 0.6)');
  });

  it('die beiden dunklen Blöcke sind gleich', () => {
    expect([...darkForced.entries()]).toEqual([...darkMedia.entries()]);
  });
});

describe('Kontraste (WCAG 2.1)', () => {
  const modes = { hell: light, dunkel: darkMedia };
  const surfaces = ['--bg', '--surface', '--surface-raised'];

  it.each(Object.entries(modes))('%s: Text, gedämpft, Fehler und Akzent mindestens 4,5:1 auf allen Flächen', (_, v) => {
    for (const s of surfaces) {
      for (const t of ['--text', '--muted', '--danger', '--accent']) {
        expect(contrast(v.get(t) as string, v.get(s) as string), `${t} auf ${s}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    expect(contrast(v.get('--on-accent') as string, v.get('--accent') as string)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(Object.entries(modes))('%s: Feldrand mindestens 3:1 auf allen Flächen', (_, v) => {
    for (const s of surfaces) expect(contrast(v.get('--field-border') as string, v.get(s) as string), s).toBeGreaterThanOrEqual(3);
  });

  it.each(Object.entries(modes))('%s: Prioritätsfarben 1–3 als Symbol mindestens 3:1 auf dem Hintergrund', (_, v) => {
    for (const p of [1, 2, 3]) expect(contrast(v.get(`--prio-${p}`) as string, v.get('--bg') as string), `P${p}`).toBeGreaterThanOrEqual(3);
  });
});

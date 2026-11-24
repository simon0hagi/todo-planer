import { describe, expect, it } from 'vitest';
import { filterPalette, matchRank, MAX_PALETTE_ITEMS, paletteItems, shortcutRows } from './commands';

const paths = { project: (id: string) => `/project/${id}`, label: (id: string) => `/label/${id}`, filter: (id: string) => `/filter/${id}` };
const sources = {
  projects: [
    { id: 'p1', name: 'Umzug' },
    { id: 'p2', name: 'Heute einkaufen' },
  ],
  labels: [{ id: 'l1', name: 'Zuhause' }],
  filters: [{ id: 'f1', name: 'Wichtig diese Woche' }],
};
const labels = (q: string, withEntities = true) => filterPalette(paletteItems(sources, withEntities, paths), q).map((i) => i.label);

describe('Befehlspalette: Einträge', () => {
  it('zeigt ohne Eingabe Aktionen und Ansichten in der Reihenfolge der Vorgabe', () => {
    expect(labels('', false)).toEqual([
      'Neue Aufgabe',
      'Neues Projekt',
      'Neues Label',
      'Neuer Filter',
      'Einstellungen',
      'Tastenkürzel anzeigen',
      'Heute',
      'Eingang',
      'Demnächst',
      'Planer',
      'Suche',
      'Projekte',
      'Labels',
      'Filter',
      'Erledigt',
      'Papierkorb',
    ]);
  });

  it('nennt die Kürzel', () => {
    const items = paletteItems(sources, false, paths);
    expect(items.find((i) => i.label === 'Heute')?.shortcut).toBe('g h');
    expect(items.find((i) => i.label === 'Projekte')?.shortcut).toBe('g o');
    expect(items.find((i) => i.label === 'Planer')?.shortcut).toBe('g p');
    expect(items.find((i) => i.label === 'Neue Aufgabe')?.shortcut).toBe('q');
    expect(items.find((i) => i.label === 'Neues Projekt')?.shortcut).toBeUndefined();
  });
});

describe('Befehlspalette: Filtern', () => {
  it('sucht Teiltext ohne Groß-/Kleinschreibung', () => {
    expect(labels('EINST')).toEqual(['Einstellungen']);
  });

  it('stellt Treffer am Wortanfang vor die übrigen, je Gruppe in Ausgangsreihenfolge', () => {
    expect(labels('he')).toEqual(['Heute', 'Heute einkaufen', 'Suche', 'Wichtig diese Woche']);
    expect(labels('ein')).toEqual(['Einstellungen', 'Eingang', 'Heute einkaufen']);
  });

  it('ordnet Wortanfang vor Mitte (Beispiel „la“)', () => {
    // Wortanfang: „Neues Label“ (Label), „Labels“; Mitte: „Planer“, „Zuhause“ nicht (kein „la“).
    expect(labels('la')).toEqual(['Neues Label', 'Labels', 'Planer']);
  });

  it('bezieht Projekte, Labels und Filter erst mit Eingabe ein', () => {
    expect(labels('', true)).toContain('Umzug');
    expect(labels('', false)).not.toContain('Umzug');
    expect(labels('umz')).toEqual(['Umzug']);
    expect(labels('zuhause')).toEqual(['Zuhause']);
    expect(labels('woche')).toEqual(['Wichtig diese Woche']);
  });

  it('liefert bei keinem Treffer eine leere Liste', () => {
    expect(labels('xyzzy')).toEqual([]);
  });

  it('zeigt höchstens 50 Einträge', () => {
    const many = { projects: Array.from({ length: 80 }, (_, i) => ({ id: `p${i}`, name: `Projekt ${i}` })), labels: [], filters: [] };
    expect(filterPalette(paletteItems(many, true, paths), 'projekt')).toHaveLength(MAX_PALETTE_ITEMS);
  });
});

describe('matchRank', () => {
  it('unterscheidet Wortanfang, Mitte und kein Treffer', () => {
    expect(matchRank('Heute einkaufen', 'ein')).toBe(0);
    expect(matchRank('Heute einkaufen', 'kauf')).toBe(1);
    expect(matchRank('Heute einkaufen', 'xx')).toBe(-1);
    expect(matchRank('Abc-def', 'def')).toBe(0);
  });
});

describe('Kürzel-Tabelle', () => {
  it('enthält alle Kürzel der Vorgabe', () => {
    const keys = shortcutRows().map((r) => r.keys.join(' '));
    for (const k of ['q', '/', '?', 'g h', 'g e', 'g d', 'g p', 'g s', 'g f', 'g l', 'g o', 'j', 'k', 'e', 'Enter']) expect(keys).toContain(k);
    expect(shortcutRows()[0]?.alt).toEqual(['n']);
  });
});

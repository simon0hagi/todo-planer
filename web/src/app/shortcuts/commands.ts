/** Kürzel-Tabelle und Einträge der Befehlspalette (UI-LEITFADEN „Vorgaben für AP17“). Reine Daten und Filter. */

/** Zweite Taste nach `g` → Ziel. */
export const GO_TARGETS: Record<string, { path: string; label: string }> = {
  h: { path: '/today', label: 'Heute' },
  e: { path: '/inbox', label: 'Eingang' },
  d: { path: '/upcoming', label: 'Demnächst' },
  p: { path: '/planner', label: 'Planer' },
  s: { path: '/search', label: 'Suche' },
  f: { path: '/filters', label: 'Filter' },
  l: { path: '/labels', label: 'Labels' },
  o: { path: '/projects', label: 'Projekte' },
  c: { path: '/completed', label: 'Erledigt' },
};

/** Wartezeit auf die zweite Taste nach `g`. */
export const GO_TIMEOUT_MS = 1500;

export function isMac(): boolean {
  return typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent);
}

export function paletteKeyLabel(): string {
  return isMac() ? '⌘K' : 'Strg+K';
}

/** Tastenkombination zum Speichern in Dialogen (W12). */
export function saveKeyLabel(): string {
  return isMac() ? '⌘+Enter' : 'Strg+Enter';
}

/** Hinweis (`title`) am Speichern-Knopf des Editors. */
export function saveKeyHint(): string {
  return `Speichern (${saveKeyLabel()})`;
}

export interface ShortcutRow {
  /** Tasten als Einzelteile, z. B. `['g', 'h']` (zwischen den Teilen „dann“). */
  keys: string[];
  /** Alternative Tastenfolgen („q oder n“). */
  alt?: string[];
  /** `true`: Teile sind gleichzeitig zu drücken (`Strg+K`), sonst nacheinander. */
  together?: boolean;
  effect: string;
  /** Nur ohne Einstellung „aus“ wirksam. */
  single: boolean;
}

export function shortcutRows(): ShortcutRow[] {
  const rows: ShortcutRow[] = [
    { keys: ['q'], alt: ['n'], effect: 'Neue Aufgabe, mit den Vorgaben der aktuellen Ansicht', single: true },
    { keys: ['/'], effect: 'Zur Suche springen und das Suchfeld fokussieren', single: true },
    { keys: [paletteKeyLabel()], effect: 'Befehlspalette öffnen oder schließen (auch in Textfeldern)', single: false },
    { keys: ['?'], effect: 'Diese Übersicht anzeigen', single: true },
  ];
  for (const [key, target] of Object.entries(GO_TARGETS)) {
    rows.push({ keys: ['g', key], effect: `Gehe zu ${target.label}`, single: true });
  }
  rows.push(
    { keys: ['j'], effect: 'Nächste Aufgabe in der Ansicht', single: true },
    { keys: ['k'], effect: 'Vorige Aufgabe in der Ansicht', single: true },
    { keys: ['e'], effect: 'Fokussierte Aufgabe erledigen oder wieder öffnen (nicht in nur lesbaren Ansichten)', single: true },
    { keys: ['c'], effect: 'Fokussierte Aufgabe duplizieren und die Kopie öffnen (nicht in nur lesbaren Ansichten)', single: true },
    { keys: ['Enter'], effect: 'Fokussierte Aufgabe öffnen', single: false },
    { keys: [saveKeyLabel()], effect: 'Im Aufgaben-Editor speichern bzw. anlegen, aus jedem Feld heraus', single: false },
  );
  return rows;
}

export function shortcutLabel(row: Pick<ShortcutRow, 'keys' | 'alt'>): string {
  const main = row.keys.join(' ');
  return row.alt ? `${main} oder ${row.alt.join(' ')}` : main;
}

// ---------------------------------------------------------------------------

export type PaletteAction =
  | { type: 'newTask' }
  | { type: 'create'; what: 'project' | 'label' | 'filter' }
  | { type: 'go'; path: string }
  | { type: 'help' };

export type PaletteKind = 'Aktion' | 'Ansicht' | 'Projekt' | 'Label' | 'Filter';

export interface PaletteItem {
  id: string;
  label: string;
  kind: PaletteKind;
  /** Kürzel für die Anzeige, z. B. `g h`. */
  shortcut?: string;
  action: PaletteAction;
}

export const MAX_PALETTE_ITEMS = 50;

export interface NamedEntry {
  id: string;
  name: string;
}

export interface PaletteSources {
  projects: readonly NamedEntry[];
  labels: readonly NamedEntry[];
  filters: readonly NamedEntry[];
}

const goKey = (path: string): string | undefined => Object.entries(GO_TARGETS).find(([, t]) => t.path === path)?.[0];

const ACTIONS: PaletteItem[] = [
  { id: 'a-task', label: 'Neue Aufgabe', kind: 'Aktion', shortcut: 'q', action: { type: 'newTask' } },
  { id: 'a-project', label: 'Neues Projekt', kind: 'Aktion', action: { type: 'create', what: 'project' } },
  { id: 'a-label', label: 'Neues Label', kind: 'Aktion', action: { type: 'create', what: 'label' } },
  { id: 'a-filter', label: 'Neuer Filter', kind: 'Aktion', action: { type: 'create', what: 'filter' } },
  { id: 'a-settings', label: 'Einstellungen', kind: 'Aktion', action: { type: 'go', path: '/settings' } },
  { id: 'a-help', label: 'Tastenkürzel anzeigen', kind: 'Aktion', shortcut: '?', action: { type: 'help' } },
];

const VIEW_ORDER = ['h', 'e', 'd', 'p', 's', 'o', 'l', 'f', 'c'] as const;

const VIEWS: PaletteItem[] = [
  ...VIEW_ORDER.map((k): PaletteItem => {
    const target = GO_TARGETS[k] as { path: string; label: string };
    return { id: `v-${k}`, label: target.label, kind: 'Ansicht', shortcut: `g ${goKey(target.path) ?? k}`, action: { type: 'go', path: target.path } };
  }),
  // Papierkorb (AP20): Ansicht ohne Kürzel.
  { id: 'v-trash', label: 'Papierkorb', kind: 'Ansicht', action: { type: 'go', path: '/trash' } },
];

/** Alle Einträge in der Reihenfolge der Vorgabe; Projekte, Labels und Filter nur mit Eingabe. */
export function paletteItems(sources: PaletteSources, withEntities: boolean, paths: { project: (id: string) => string; label: (id: string) => string; filter: (id: string) => string }): PaletteItem[] {
  const items = [...ACTIONS, ...VIEWS];
  if (withEntities) {
    for (const p of sources.projects) items.push({ id: `p-${p.id}`, label: p.name, kind: 'Projekt', action: { type: 'go', path: paths.project(p.id) } });
    for (const l of sources.labels) items.push({ id: `l-${l.id}`, label: l.name, kind: 'Label', action: { type: 'go', path: paths.label(l.id) } });
    for (const f of sources.filters) items.push({ id: `f-${f.id}`, label: f.name, kind: 'Filter', action: { type: 'go', path: paths.filter(f.id) } });
  }
  return items;
}

const norm = (s: string) => s.toLocaleLowerCase('de');
const isWordChar = (c: string) => /[\p{L}\p{N}]/u.test(c);

/** 0 = Treffer am Wortanfang, 1 = sonst im Text, -1 = kein Treffer. */
export function matchRank(label: string, query: string): 0 | 1 | -1 {
  const text = norm(label);
  const q = norm(query);
  let from = 0;
  let found = false;
  for (;;) {
    const at = text.indexOf(q, from);
    if (at === -1) break;
    found = true;
    if (at === 0 || !isWordChar(text.charAt(at - 1))) return 0;
    from = at + 1;
  }
  return found ? 1 : -1;
}

/** Ohne Eingabe alle Einträge; sonst erst Wortanfang-Treffer, dann übrige Treffer, jeweils in Ausgangsreihenfolge, höchstens 50. */
export function filterPalette(items: readonly PaletteItem[], query: string): PaletteItem[] {
  const q = query.trim();
  if (q === '') return items.slice(0, MAX_PALETTE_ITEMS);
  const first: PaletteItem[] = [];
  const rest: PaletteItem[] = [];
  for (const item of items) {
    const rank = matchRank(item.label, q);
    if (rank === 0) first.push(item);
    else if (rank === 1) rest.push(item);
  }
  return [...first, ...rest].slice(0, MAX_PALETTE_ITEMS);
}

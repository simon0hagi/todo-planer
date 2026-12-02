/** Kürzel-Tabelle und Einträge der Befehlspalette (UI-LEITFADEN „Vorgaben für AP17“). Reine Daten und Filter. */
import { currentTexts, type Catalog } from '../i18n';

type NavKey = keyof Catalog['nav'];

/** Second key after `g` → target; `nav` names the view in the catalog (AP31). */
export const GO_TARGETS: Record<string, { path: string; nav: NavKey }> = {
  h: { path: '/today', nav: 'today' },
  e: { path: '/inbox', nav: 'inbox' },
  d: { path: '/upcoming', nav: 'upcoming' },
  p: { path: '/planner', nav: 'planner' },
  s: { path: '/search', nav: 'search' },
  f: { path: '/filters', nav: 'filters' },
  l: { path: '/labels', nav: 'labels' },
  o: { path: '/projects', nav: 'projects' },
  c: { path: '/completed', nav: 'completed' },
};

/** Wartezeit auf die zweite Taste nach `g`. */
export const GO_TIMEOUT_MS = 1500;

export function isMac(): boolean {
  return typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent);
}

export function paletteKeyLabel(t: Catalog = currentTexts()): string {
  return isMac() ? '⌘K' : `${t.shortcuts.ctrl}+K`;
}

/** Tastenkombination zum Speichern in Dialogen (W12). */
export function saveKeyLabel(t: Catalog = currentTexts()): string {
  return isMac() ? '⌘+Enter' : `${t.shortcuts.ctrl}+Enter`;
}

/** Hint (`title`) on the editor's save button. */
export function saveKeyHint(t: Catalog = currentTexts()): string {
  return t.shortcuts.saveHint(saveKeyLabel(t));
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

export function shortcutRows(t: Catalog = currentTexts()): ShortcutRow[] {
  const e = t.shortcuts.effects;
  const rows: ShortcutRow[] = [
    { keys: ['q'], alt: ['n'], effect: e.newTask, single: true },
    { keys: ['/'], effect: e.search, single: true },
    { keys: [paletteKeyLabel(t)], effect: e.palette, single: false },
    { keys: ['?'], effect: e.help, single: true },
  ];
  for (const [key, target] of Object.entries(GO_TARGETS)) {
    rows.push({ keys: ['g', key], effect: t.shortcuts.goTo(t.nav[target.nav]), single: true });
  }
  rows.push(
    { keys: ['j'], effect: e.next, single: true },
    { keys: ['k'], effect: e.previous, single: true },
    { keys: ['e'], effect: e.complete, single: true },
    { keys: ['c'], effect: e.duplicate, single: true },
    { keys: ['Enter'], effect: e.open, single: false },
    { keys: [saveKeyLabel(t)], effect: e.save, single: false },
  );
  return rows;
}

export function shortcutLabel(row: Pick<ShortcutRow, 'keys' | 'alt'>, t: Catalog = currentTexts()): string {
  const main = row.keys.join(' ');
  return row.alt ? `${main}${t.shortcuts.or}${row.alt.join(' ')}` : main;
}

// ---------------------------------------------------------------------------

export type PaletteAction =
  | { type: 'newTask' }
  | { type: 'create'; what: 'project' | 'label' | 'filter' }
  | { type: 'go'; path: string }
  | { type: 'help' };

/** Kind of a palette entry; shown via `shortcuts.kinds` in the current language (AP31). */
export type PaletteKind = keyof Catalog['shortcuts']['kinds'];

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

function actions(t: Catalog): PaletteItem[] {
  return [
    { id: 'a-task', label: t.nav.newTask, kind: 'action', shortcut: 'q', action: { type: 'newTask' } },
    { id: 'a-project', label: t.nav.newProject, kind: 'action', action: { type: 'create', what: 'project' } },
    { id: 'a-label', label: t.nav.newLabel, kind: 'action', action: { type: 'create', what: 'label' } },
    { id: 'a-filter', label: t.nav.newFilter, kind: 'action', action: { type: 'create', what: 'filter' } },
    { id: 'a-settings', label: t.nav.settings, kind: 'action', action: { type: 'go', path: '/settings' } },
    { id: 'a-help', label: t.settings.showShortcuts, kind: 'action', shortcut: '?', action: { type: 'help' } },
  ];
}

const VIEW_ORDER = ['h', 'e', 'd', 'p', 's', 'o', 'l', 'f', 'c'] as const;

function views(t: Catalog): PaletteItem[] {
  return [
    ...VIEW_ORDER.map((k): PaletteItem => {
      const target = GO_TARGETS[k] as { path: string; nav: NavKey };
      return { id: `v-${k}`, label: t.nav[target.nav], kind: 'view', shortcut: `g ${goKey(target.path) ?? k}`, action: { type: 'go', path: target.path } };
    }),
    // Papierkorb (AP20): Ansicht ohne Kürzel.
    { id: 'v-trash', label: t.nav.trash, kind: 'view', action: { type: 'go', path: '/trash' } },
  ];
}

/** Alle Einträge in der Reihenfolge der Vorgabe; Projekte, Labels und Filter nur mit Eingabe. */
export function paletteItems(
  sources: PaletteSources,
  withEntities: boolean,
  paths: { project: (id: string) => string; label: (id: string) => string; filter: (id: string) => string },
  t: Catalog = currentTexts(),
): PaletteItem[] {
  const items = [...actions(t), ...views(t)];
  if (withEntities) {
    for (const p of sources.projects) items.push({ id: `p-${p.id}`, label: p.name, kind: 'project', action: { type: 'go', path: paths.project(p.id) } });
    for (const l of sources.labels) items.push({ id: `l-${l.id}`, label: l.name, kind: 'label', action: { type: 'go', path: paths.label(l.id) } });
    for (const f of sources.filters) items.push({ id: `f-${f.id}`, label: f.name, kind: 'filter', action: { type: 'go', path: paths.filter(f.id) } });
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

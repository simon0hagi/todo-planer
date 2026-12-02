/**
 * AP31 (W26): language rule, catalog completeness and a scan for German texts in English mode.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { de } from './de';
import { en } from './en';
import { currentLanguage, resolveLanguage, writeLanguageChoice } from './language';
import { plural } from './plural';
import { hasGerman } from './testing';

describe('resolveLanguage', () => {
  it('follows the first system language when the choice is "system"', () => {
    expect(resolveLanguage('system', ['de-AT', 'en'])).toBe('de');
    expect(resolveLanguage('system', ['de'])).toBe('de');
    expect(resolveLanguage('system', ['DE-ch'])).toBe('de');
    expect(resolveLanguage('system', ['en-US', 'de'])).toBe('en');
    expect(resolveLanguage('system', ['fr'])).toBe('en');
    expect(resolveLanguage('system', ['fr-FR', 'de-DE'])).toBe('en');
    expect(resolveLanguage('system', [])).toBe('en');
    expect(resolveLanguage('system', [''])).toBe('en');
    // Only the language subtag counts: "dev" or "den" are not German.
    expect(resolveLanguage('system', ['dev'])).toBe('en');
  });

  it('an explicit choice wins over the system', () => {
    expect(resolveLanguage('en', ['de-AT'])).toBe('en');
    expect(resolveLanguage('de', ['en-US'])).toBe('de');
    expect(resolveLanguage('de', [])).toBe('de');
  });
});

describe('language choice', () => {
  afterEach(() => {
    writeLanguageChoice('system');
  });

  it('follows the (German) test browser without a stored choice', () => {
    expect(currentLanguage()).toBe('de');
  });

  it('stores an explicit choice and removes it again for "system"', () => {
    // The node test environment has no localStorage; the in-memory fallback must still switch.
    writeLanguageChoice('en');
    expect(currentLanguage()).toBe('en');
    writeLanguageChoice('system');
    expect(currentLanguage()).toBe('de');
  });
});

describe('plural', () => {
  it('uses "one" only for exactly 1', () => {
    expect(plural(1, 'one', 'other')).toBe('one');
    expect(plural(0, 'one', 'other')).toBe('other');
    expect(plural(2, 'one', 'other')).toBe('other');
    expect(en.views.hits(1)).toBe('1 result');
    expect(en.views.hits(3)).toBe('3 results');
    expect(en.trash.withSubtasks(1)).toBe('with 1 subtask');
    expect(en.templates.stats(1, 0)).toBe('1 section · 0 tasks');
    expect(en.templates.stats(2, 1)).toBe('2 sections · 1 task');
    expect(en.planner.trayTitle(4)).toBe('To schedule (4)');
    expect(de.templates.stats(1, 0)).toBe('1 Abschnitt · 0 Aufgaben');
  });
});

type Entry = { key: string; value: unknown };

/** All leaf entries with dotted keys; functions are called with sample arguments. */
function leaves(obj: unknown, prefix = ''): Entry[] {
  if (typeof obj !== 'object' || obj === null) return [{ key: prefix, value: obj }];
  return Object.entries(obj).flatMap(([k, v]) => {
    const key = prefix ? `${prefix}.${k}` : k;
    return typeof v === 'object' && v !== null ? leaves(v, key) : [{ key, value: v }];
  });
}

/** Texts a catalog entry can produce: a string, or a function called with 1, 2 and 0 for each argument. */
function samples(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (typeof value === 'function') {
    const fn = value as (...args: unknown[]) => unknown;
    return [1, 2, 0].map((n) => String(fn(...Array.from({ length: Math.max(fn.length, 1) }, () => n))));
  }
  return [String(value)];
}

describe('catalogs', () => {
  const enLeaves = leaves(en);
  const deLeaves = leaves(de);

  it('have the same keys and kinds of values', () => {
    expect(deLeaves.map((e) => e.key)).toEqual(enLeaves.map((e) => e.key));
    for (const [i, e] of enLeaves.entries()) {
      const other = deLeaves[i] as Entry;
      expect(typeof other.value, e.key).toBe(typeof e.value);
      // German may ignore an argument (e.g. " Aufgaben" without a singular), never expect more.
      if (typeof e.value === 'function') {
        expect((other.value as () => unknown).length, e.key).toBeLessThanOrEqual((e.value as () => unknown).length);
      }
    }
  });

  it('have no empty texts', () => {
    for (const { key, value } of [...enLeaves, ...deLeaves]) {
      // German " Aufgaben" suffixes start with a space on purpose; only whitespace-only is empty.
      for (const text of samples(value)) expect(text.trim(), key).not.toBe('');
    }
  });

  it('the English catalog contains no German', () => {
    const hits = enLeaves.flatMap(({ key, value }) => samples(value).filter((t) => hasGerman(t)).map((t) => `${key}: ${t}`));
    expect(hits).toEqual([]);
  });

  it('uses the fixed core terms', () => {
    expect([en.nav.inbox, en.nav.today, en.nav.upcoming, en.nav.planner, en.nav.projects, en.nav.labels, en.nav.filters]).toEqual([
      'Inbox',
      'Today',
      'Upcoming',
      'Planner',
      'Projects',
      'Labels',
      'Filters',
    ]);
    expect([en.nav.templates, en.nav.completed, en.nav.trash, en.nav.settings]).toEqual(['Templates', 'Completed', 'Trash', 'Settings']);
    expect([en.page.addTask, en.projects.addSection, en.board.list, en.board.board, en.editor.noSection]).toEqual([
      'Add task',
      'Add section',
      'List',
      'Board',
      'No section',
    ]);
    expect([en.task.schedule, en.common.undo, en.board.moveTo, en.task.duplicate, en.projects.archive]).toEqual([
      'Schedule …',
      'Undo',
      'Move to …',
      'Duplicate',
      'Archive',
    ]);
    expect([en.settings.syncKey, en.settings.pair, en.planner.left('1 h 30 min')]).toEqual(['Sync key', 'Pair', '1 h 30 min left']);
  });
});

/** Source files that render or announce UI texts; internal error texts (core, sync, storage) are not shown. */
const SRC = path.resolve(import.meta.dirname, '../..');
const SKIP_DIRS = new Set(['core', 'sync', 'testing']);
const SKIP_FILES = new Set([
  'app/i18n/de.ts',
  // German and English month and weekday tables side by side.
  'features/shared/format.ts',
  // Internal storage errors, never shown in the UI.
  'app/data/MemoryRepository.ts',
  'testSetup.ts',
]);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    const rel = path.relative(SRC, full).split(path.sep).join('/');
    if (statSync(full).isDirectory()) return SKIP_DIRS.has(name) ? [] : sourceFiles(full);
    if (!/\.(ts|tsx)$/.test(name) || /\.test\.|testSupport|fixtures|testing\.ts$/.test(name) || SKIP_FILES.has(rel)) return [];
    return [full];
  });
}

/** String literals and JSX text of a source file, without comments. */
function uiTexts(source: string): string[] {
  const code = source
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
  const texts: string[] = [];
  for (const m of code.matchAll(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g)) texts.push(m[0]);
  for (const m of code.matchAll(/>([^<>{}]*\p{L}[^<>{}]*)</gu)) texts.push(m[1] as string);
  return texts;
}

describe('no German UI texts outside the German catalog', () => {
  it('the scan finds German in literals and JSX text, not in comments', () => {
    const sample = [
      '// Kommentar über Aufgaben',
      "const a = 'Neue Aufgabe';",
      'const b = <p className="x">',
      '  Noch keine Filter.',
      '</p>;',
      "const c = 'Add task';",
    ].join('\n');
    expect(uiTexts(sample).filter(hasGerman).map((s) => s.trim())).toEqual(["'Neue Aufgabe'", 'Noch keine Filter.']);
    expect(hasGerman('Planner – ToDo-Planer')).toBe(false);
  });

  it('source files only use the catalogs', () => {
    const hits: string[] = [];
    for (const file of sourceFiles(SRC)) {
      const rel = path.relative(SRC, file).split(path.sep).join('/');
      for (const text of uiTexts(readFileSync(file, 'utf8'))) {
        if (hasGerman(text)) hits.push(`${rel}: ${text.trim().slice(0, 80)}`);
      }
    }
    expect(hits).toEqual([]);
  });
});

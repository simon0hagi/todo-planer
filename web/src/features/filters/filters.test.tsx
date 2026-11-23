/** @vitest-environment jsdom */
/** Gespeicherte Filter (O6, AP15): Editor, Ansicht, Vorbelegung, Verwaltung. */
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AppRecord, Filter, Label, Project } from '../../core';
import { App } from '../../app/App';
import { createMemoryEnvironment } from '../../app/data/memoryEnvironment';
import { T0, task } from '../planner/logic/fixtures';
import { buildTaskIndex } from '../tasks/taskIndex';
import { criteriaFromDraft, describeCriteria, draftFromFilter, nameError, prefillFromCriteria, sortedFilters } from './criteria';

const NOW = '2026-11-23T09:00:00.000Z';

function project(id: string, name: string, patch: Partial<Project> = {}): Project {
  return { type: 'project', id, createdAt: T0, updatedAt: T0, deleted: false, name, color: 'teal', sortOrder: 1024, archived: false, viewMode: 'list', ...patch };
}
function label(id: string, name: string, patch: Partial<Label> = {}): Label {
  return { type: 'label', id, createdAt: T0, updatedAt: T0, deleted: false, name, color: 'blue', ...patch };
}
function filter(id: string, name: string, criteria: Filter['criteria'], sortOrder = 1024): Filter {
  return { type: 'filter', id, createdAt: T0, updatedAt: T0, deleted: false, name, color: 'violet', sortOrder, criteria };
}

const BASE: AppRecord[] = [
  project('P', 'Uni'),
  project('A', 'Alt', { archived: true }),
  project('X', 'Weg', { deleted: true }),
  label('L1', 'Wichtig'),
  label('L9', 'Früher', { deleted: true }),
  task('a', { title: 'Referat', priority: 1, projectId: 'P', deadlineDate: '2026-11-25', sortOrder: 2048 }),
  task('b', { title: 'Steuer', priority: 1, deadlineDate: '2026-12-10', sortOrder: 1024 }),
  task('c', { title: 'Einkauf', priority: 2, deadlineDate: '2026-11-23', labelIds: ['L1'] }),
  task('d', { title: 'Archivkram', priority: 1, projectId: 'A', deadlineDate: '2026-11-24', sortOrder: 4096 }),
];

function setup(hash: string, extra: AppRecord[] = []) {
  window.history.replaceState(null, '', hash);
  const env = createMemoryEnvironment({ clock: { now: () => Date.parse(NOW), zone: 'Europe/Berlin' }, initial: [...BASE, ...extra] });
  const user = userEvent.setup();
  render(<App env={env} />);
  return { env, user };
}
const filters = (env: ReturnType<typeof setup>['env']) => env.repository.getSnapshot().filters;

beforeEach(() => localStorage.clear());
afterEach(() => cleanup());

describe('criteria helpers', () => {
  it('omits unset criteria and empty lists', () => {
    const draft = { ...draftFromFilter(null), name: 'x' };
    expect(criteriaFromDraft(draft)).toEqual({});
    expect(criteriaFromDraft({ ...draft, priorities: [2, 1, 2], labelIds: ['L1'], labelMode: 'all', scheduled: 'no' })).toEqual({
      priorities: [1, 2],
      labelIds: ['L1'],
      labelMode: 'all',
      scheduled: 'no',
    });
    // labelMode ohne Labels entfällt.
    expect(criteriaFromDraft({ ...draft, labelMode: 'all' })).toEqual({});
  });

  it('round-trips a filter through the draft', () => {
    const c = { priorities: [1 as const], projectIds: ['inbox', 'P'], labelIds: ['L1', 'L2'], labelMode: 'any' as const, deadline: 'next7' as const, scheduled: 'yes' as const };
    expect(criteriaFromDraft(draftFromFilter(filter('f', 'F', c)))).toEqual(c);
  });

  it('checks the name by code points', () => {
    expect(nameError('  ')).toBe('Gib einen Namen ein.');
    expect(nameError('😀'.repeat(60))).toBeNull();
    expect(nameError('😀'.repeat(61))).toMatch(/höchstens 60/);
  });

  it('prefills only unambiguous values', () => {
    const index = buildTaskIndex(createMemoryEnvironment({ initial: BASE }).repository.getSnapshot());
    expect(prefillFromCriteria({ projectIds: ['P'], labelIds: ['L1'], priorities: [2] }, index)).toEqual({ projectId: 'P', labelId: 'L1', priority: 2 });
    expect(prefillFromCriteria({ projectIds: ['P', 'inbox'], labelIds: ['L1', 'L2'], priorities: [1, 2] }, index)).toEqual({});
    expect(prefillFromCriteria({ projectIds: ['inbox'] }, index)).toEqual({});
    // archiviert, gelöscht, unbekannt → nicht vorbelegen
    expect(prefillFromCriteria({ projectIds: ['A'], labelIds: ['L9'] }, index)).toEqual({});
    expect(prefillFromCriteria({ projectIds: ['X'] }, index)).toEqual({});
  });

  it('describes and sorts', () => {
    expect(describeCriteria({})).toBe('Alle offenen Aufgaben');
    expect(describeCriteria({ priorities: [1], deadline: 'next7', projectIds: ['inbox'] })).toBe('P1 · Eingang · Nächste 7 Tage');
    const list = sortedFilters([filter('b', 'B', {}, 1), filter('a', 'A', {}, 1), { ...filter('c', 'C', {}, 0), deleted: true }]);
    expect(list.map((f) => f.id)).toEqual(['a', 'b']);
  });
});

describe('Filter in der Website', () => {
  it('creates a filter with only the set criteria and shows its tasks', async () => {
    const { env, user } = setup('#/filters');
    expect(screen.getByText(/Noch keine Filter/)).toBeTruthy();
    await user.click(within(screen.getByRole('main')).getByRole('button', { name: 'Neuer Filter' }));
    const dialog = await screen.findByRole('dialog', { name: 'Neuer Filter' });
    // Ohne Kriterien: alle sichtbaren Aufgaben (auch im archivierten Projekt).
    expect(within(dialog).getByRole('status').textContent).toBe('4 Aufgaben');
    await user.type(within(dialog).getByLabelText('Name'), 'P1 Woche');
    await user.click(within(dialog).getByRole('checkbox', { name: 'Priorität 1' }));
    await user.selectOptions(within(dialog).getByLabelText('Deadline'), 'next7');
    expect(within(dialog).getByRole('status').textContent).toBe('2 Aufgaben');
    expect(within(dialog).getByRole('checkbox', { name: 'Alt (archiviert)' })).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: 'Anlegen' }));

    const saved = filters(env);
    expect(saved).toHaveLength(1);
    expect(saved[0]?.criteria).toEqual({ priorities: [1], deadline: 'next7' });
    expect(saved[0]?.sortOrder).toBe(1024);
    expect(window.location.hash).toBe(`#/filter/${saved[0]?.id}`);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('P1 Woche');
    // Eigene Reihenfolge = sortOrder, dann id.
    const rows = within(screen.getByRole('list', { name: 'Aufgaben im Filter P1 Woche' })).getAllByRole('button', { name: /^(Referat|Archivkram)/ });
    expect(rows.map((r) => r.textContent?.slice(0, 7))).toEqual(['Referat', 'Archivk']);
    expect(screen.getByRole('link', { name: 'P1 Woche' })).toBeTruthy();
  });

  it('prefills a new task only when unambiguous', async () => {
    const { user } = setup('#/filter/f1', [filter('f1', 'Uni P1', { projectIds: ['P'], priorities: [1] })]);
    await user.click(screen.getByRole('button', { name: 'Aufgabe hinzufügen' }));
    expect(window.location.hash).toContain('project=P');
    expect(window.location.hash).toContain('priority=1');
    cleanup();
    const second = setup('#/filter/f2', [filter('f2', 'Mix', { projectIds: ['P', 'inbox'], priorities: [1, 2] })]);
    await second.user.click(screen.getByRole('button', { name: 'Aufgabe hinzufügen' }));
    expect(window.location.hash).toBe('#/filter/f2?edit=new');
  });

  it('shows deleted projects and labels in the editor and lets you remove them', async () => {
    const { env, user } = setup('#/filter/f1', [filter('f1', 'Alt', { projectIds: ['X'], labelIds: ['L9', 'L1'], labelMode: 'all' })]);
    expect(screen.getByText('Keine offenen Aufgaben passen zu diesem Filter.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Aktionen für Filter Alt' }));
    await user.click(screen.getByRole('menuitem', { name: 'Filter bearbeiten' }));
    const dialog = await screen.findByRole('dialog', { name: 'Filter bearbeiten' });
    await user.click(within(dialog).getByRole('checkbox', { name: 'Weg (gelöscht)' }));
    await user.click(within(dialog).getByRole('checkbox', { name: 'Früher (gelöscht)' }));
    expect(within(dialog).queryByRole('checkbox', { name: 'Früher (gelöscht)' })).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Speichern' }));
    expect(filters(env)[0]?.criteria).toEqual({ labelIds: ['L1'], labelMode: 'all' });
    expect(screen.getByRole('button', { name: /^Einkauf/ })).toBeTruthy();
  });

  it('rejects an empty name', async () => {
    const { env, user } = setup('#/filters');
    await user.click(within(screen.getByRole('main')).getByRole('button', { name: 'Neuer Filter' }));
    await user.click(screen.getByRole('button', { name: 'Anlegen' }));
    expect(screen.getByText('Gib einen Namen ein.')).toBeTruthy();
    expect(filters(env)).toHaveLength(0);
  });

  it('reorders and deletes with undo', async () => {
    const { env, user } = setup('#/filters', [filter('f1', 'Eins', {}, 1024), filter('f2', 'Zwei', {}, 2048)]);
    const names = () => within(screen.getByRole('list', { name: 'Filter' })).getAllByRole('link').map((l) => l.textContent?.split('Alle')[0]);
    expect(names()).toEqual(['Eins', 'Zwei']);
    await user.click(screen.getByRole('button', { name: 'Aktionen für Filter Zwei' }));
    await user.click(screen.getByRole('menuitem', { name: 'Nach oben' }));
    expect(names()).toEqual(['Zwei', 'Eins']);

    await user.click(screen.getByRole('button', { name: 'Aktionen für Filter Eins' }));
    await user.click(screen.getByRole('menuitem', { name: 'Löschen' }));
    expect(filters(env).find((f) => f.id === 'f1')?.deleted).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Rückgängig' }));
    expect(filters(env).find((f) => f.id === 'f1')?.deleted).toBe(false);
  });

  it('deleting from the filter page goes to the list', async () => {
    const { env, user } = setup('#/filter/f1', [filter('f1', 'Eins', {})]);
    await user.click(screen.getByRole('button', { name: 'Aktionen für Filter Eins' }));
    await user.click(screen.getByRole('menuitem', { name: 'Filter löschen' }));
    expect(window.location.hash).toBe('#/filters');
    expect(filters(env)[0]?.deleted).toBe(true);
    expect(screen.getByRole('button', { name: 'Rückgängig' })).toBeTruthy();
  });
});

describe('Gegenprobe Label-Ansicht und Suche', () => {
  it('sorts by sortOrder, then id without a chosen sort', async () => {
    const extra = [
      task('z1', { title: 'Zeta', labelIds: ['L1'], sortOrder: 10 }),
      task('y1', { title: 'Ypsilon', labelIds: ['L1'], sortOrder: 5, priority: 1 }),
    ];
    setup('#/label/L1', extra);
    const list = screen.getByRole('list', { name: 'Aufgaben mit Label Wichtig' });
    expect(within(list).getAllByRole('button', { name: /^(Einkauf|Zeta|Ypsilon)/ }).map((b) => b.textContent?.slice(0, 4))).toEqual(['Eink', 'Ypsi', 'Zeta']);
  });
});

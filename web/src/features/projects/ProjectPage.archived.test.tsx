/** @vitest-environment jsdom */
/** Listenansicht eines archivierten Projekts: nur lesbar; nach „Wiederherstellen“ wieder voll bedienbar. */
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Project, Section, Task } from '../../core';
import { App } from '../../app/App';
import { createMemoryEnvironment } from '../../app/data/memoryEnvironment';
import { T0, task } from '../planner/logic/fixtures';

const NOW = '2026-11-16T09:00:00.000Z';

function project(patch: Partial<Project> = {}): Project {
  return { type: 'project', id: 'P', createdAt: T0, updatedAt: T0, deleted: false, name: 'Umzug', color: 'teal', sortOrder: 1024, archived: true, viewMode: 'list', ...patch };
}
const section: Section = { type: 'section', id: 'A', createdAt: T0, updatedAt: T0, deleted: false, projectId: 'P', name: 'Offen', sortOrder: 1024 };

function setup() {
  window.history.replaceState(null, '', '#/project/P');
  const initial = [
    project(),
    section,
    task('a1', { title: 'Kisten', projectId: 'P', sectionId: 'A', sortOrder: 1024 }),
    task('a2', { title: 'Strom', projectId: 'P', sectionId: null, sortOrder: 1024 }),
  ];
  const env = createMemoryEnvironment({ clock: { now: () => Date.parse(NOW), zone: 'Europe/Berlin' }, initial });
  const user = userEvent.setup();
  render(<App env={env} />);
  return { env, user };
}
const stored = (env: ReturnType<typeof setup>['env'], id: string): Task => env.repository.getSnapshot().tasks.find((t) => t.id === id) as Task;

beforeEach(() => localStorage.clear());
afterEach(() => cleanup());

describe('Archiviertes Projekt in der Liste', () => {
  it('has no writing actions, but still opens the editor and keeps the project menu', async () => {
    const { env, user } = setup();
    expect(screen.queryByRole('button', { name: /^Aufgabe hinzufügen$/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Neue Aufgabe' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Abschnitt hinzufügen' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Aktionen für Abschnitt Offen' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Verschieben:/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^(Erledigen|Wieder öffnen):/ })).toBeNull();
    expect(screen.getAllByRole('img', { name: 'Offen, nur lesbar' })).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Wiederherstellen' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Liste', pressed: true })).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Aktionen für Kisten' }));
    expect(screen.getAllByRole('menuitem').map((m) => m.textContent)).toEqual(['Bearbeiten']);
    await user.keyboard('{Escape}');

    await user.click(screen.getByRole('button', { name: 'Aktionen für Projekt Umzug' }));
    expect(screen.getAllByRole('menuitem').map((m) => m.textContent)).toEqual(['Projekt bearbeiten', 'Als Vorlage speichern', 'Wiederherstellen', 'Projekt löschen']);
    await user.keyboard('{Escape}');

    await user.click(within(screen.getByRole('list', { name: 'Aufgaben in Offen' })).getByRole('button', { name: /^Kisten/ }));
    expect(await screen.findByRole('dialog')).toBeTruthy();
    expect(stored(env, 'a1').completedAt).toBeNull();
  });

  it('restores all actions after Wiederherstellen', async () => {
    const { env, user } = setup();
    await user.click(screen.getByRole('button', { name: 'Wiederherstellen' }));
    expect(env.repository.getSnapshot().projects[0]?.archived).toBe(false);
    expect(screen.getByRole('button', { name: 'Erledigen: Kisten' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Neue Aufgabe' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Abschnitt hinzufügen' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Aktionen für Abschnitt Offen' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Aktionen für Kisten' }));
    expect(screen.getAllByRole('menuitem').map((m) => m.textContent)).toContain('Löschen');
  });
});

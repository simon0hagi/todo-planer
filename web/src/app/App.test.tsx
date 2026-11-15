/** @vitest-environment jsdom */
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Project, Task } from '../core';
import { App } from './App';
import { createMemoryEnvironment } from './data/memoryEnvironment';
import { navigate } from './router';

const NOW = '2026-11-15T10:00:00.000Z'; // Sonntag, Europe/Berlin 11:00
const T0 = '2026-01-01T00:00:00.000Z';

function task(id: string, patch: Partial<Task> = {}): Task {
  return {
    type: 'task',
    id,
    createdAt: T0,
    updatedAt: T0,
    deleted: false,
    title: id,
    description: '',
    priority: 4,
    projectId: null,
    sectionId: null,
    parentId: null,
    labelIds: [],
    deadlineDate: null,
    deadlineTime: null,
    durationMin: null,
    recurrence: null,
    completedAt: null,
    sortOrder: 1024,
    ...patch,
  };
}

function project(id: string, name: string): Project {
  return { type: 'project', id, createdAt: T0, updatedAt: T0, deleted: false, name, color: 'green', sortOrder: 1024, archived: false, viewMode: 'list' };
}

function setup(initial: unknown[] = [], hash = '/today') {
  window.history.replaceState(null, '', `#${hash}`);
  const env = createMemoryEnvironment({ clock: { now: () => Date.parse(NOW), zone: 'Europe/Berlin' }, initial });
  const user = userEvent.setup();
  render(<App env={env} />);
  return { env, user };
}

function go(path: string) {
  act(() => navigate(path));
}

beforeEach(() => {
  localStorage.clear();
});
afterEach(cleanup);

describe('Aufgabe anlegen', () => {
  it('erscheint in Heute mit Deadline heute', async () => {
    const { env, user } = setup();
    expect(screen.getByText('Nichts für heute geplant.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Neue Aufgabe' }));
    const dialog = screen.getByRole('dialog', { name: 'Neue Aufgabe' });
    expect(document.activeElement).toBe(within(dialog).getByLabelText('Titel'));
    await user.type(within(dialog).getByLabelText('Titel'), 'Steuer abgeben');
    await user.click(screen.getByRole('button', { name: 'Anlegen' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    const list = screen.getByRole('list', { name: 'Aufgaben für heute' });
    expect(within(list).getByText('Steuer abgeben')).toBeTruthy();
    const saved = env.repository.getSnapshot().tasks[0];
    expect(saved).toMatchObject({ title: 'Steuer abgeben', deadlineDate: '2026-11-15', projectId: null });
    expect(saved?.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('erscheint im Eingang, wenn im Eingang angelegt', async () => {
    const { user } = setup([], '/inbox');
    expect(screen.getByText(/Dein Eingang ist leer/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Neue Aufgabe' }));
    await user.type(screen.getByLabelText('Titel'), 'Idee notieren');
    await user.click(screen.getByRole('button', { name: 'Anlegen' }));
    const list = screen.getByRole('list', { name: 'Aufgaben im Eingang' });
    expect(within(list).getByText('Idee notieren')).toBeTruthy();
    go('/today');
    expect(screen.queryByText('Idee notieren')).toBeNull();
  });

  it('zeigt eine Meldung, wenn der Titel fehlt', async () => {
    const { env, user } = setup();
    await user.click(screen.getByRole('button', { name: 'Neue Aufgabe' }));
    await user.click(screen.getByRole('button', { name: 'Anlegen' }));
    expect(screen.getByText('Gib einen Titel ein.')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('markierten Felder');
    expect(env.repository.getSnapshot().tasks).toHaveLength(0);
  });

  it('übernimmt das Projekt aus der Projektansicht', async () => {
    const { env, user } = setup([project('p1', 'Haus')], '/project/p1');
    await user.click(screen.getByRole('button', { name: 'Neue Aufgabe' }));
    expect((screen.getByLabelText('Projekt') as HTMLSelectElement).value).toBe('p1');
    await user.type(screen.getByLabelText('Titel'), 'Fenster putzen');
    await user.click(screen.getByRole('button', { name: 'Anlegen' }));
    expect(env.repository.getSnapshot().tasks[0]?.projectId).toBe('p1');
    expect(screen.getByRole('list', { name: 'Aufgaben in Haus ohne Abschnitt' }).textContent).toContain('Fenster putzen');
  });
});

describe('Erledigen', () => {
  it('erledigt und macht rückgängig', async () => {
    const { env, user } = setup([task('t1', { title: 'Müll rausbringen', deadlineDate: '2026-11-15' })]);
    await user.click(screen.getByRole('button', { name: 'Erledigen: Müll rausbringen' }));
    expect(screen.queryByText('Müll rausbringen')).toBeNull();
    expect(env.repository.getSnapshot().tasks[0]?.completedAt).toBe(NOW);
    expect(screen.getByRole('status').textContent).toContain('Erledigt');

    await user.click(screen.getByRole('button', { name: 'Rückgängig' }));
    expect(screen.getByText('Müll rausbringen')).toBeTruthy();
    expect(env.repository.getSnapshot().tasks[0]?.completedAt).toBeNull();
  });

  it('lässt eine wiederkehrende Aufgabe weiterspringen', async () => {
    const { env, user } = setup([
      task('t1', {
        title: 'Blumen gießen',
        deadlineDate: '2026-11-14',
        recurrence: { freq: 'daily', interval: 1, weekdays: [], monthDay: null, basis: 'deadline' },
      }),
    ]);
    expect(within(screen.getByRole('list', { name: 'Überfällige Aufgaben' })).getByText('Blumen gießen')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Erledigen: Blumen gießen' }));

    const snap = env.repository.getSnapshot();
    expect(snap.tasks[0]).toMatchObject({ deadlineDate: '2026-11-16', completedAt: null });
    expect(snap.completions).toHaveLength(1);
    expect(snap.completions[0]).toMatchObject({ taskId: 't1', deadlineDate: '2026-11-14' });
    expect(screen.queryByText('Blumen gießen')).toBeNull();

    go('/upcoming');
    const tomorrow = screen.getByRole('list', { name: /Aufgaben am Morgen/ });
    expect(within(tomorrow).getByText('Blumen gießen')).toBeTruthy();

    // Rückgängig stellt die alte Deadline her und löscht den Verlaufseintrag.
    await user.click(screen.getByRole('button', { name: 'Rückgängig' }));
    const after = env.repository.getSnapshot();
    expect(after.tasks[0]?.deadlineDate).toBe('2026-11-14');
    expect(after.completions[0]?.deleted).toBe(true);
  });
});

describe('Projekt löschen', () => {
  it('fragt nach, löscht mit Folgen und macht rückgängig', async () => {
    const { env, user } = setup(
      [project('p1', 'Umzug'), task('t1', { title: 'Kartons kaufen', projectId: 'p1' }), task('t2', { title: 'Teil', projectId: 'p1', parentId: 't1' })],
      '/project/p1',
    );
    await user.click(screen.getByRole('button', { name: 'Aktionen für Projekt Umzug' }));
    await user.click(screen.getByRole('menuitem', { name: 'Projekt löschen' }));
    const dialog = screen.getByRole('dialog', { name: 'Projekt löschen?' });
    expect(dialog.textContent).toContain('2 Aufgaben');
    await user.click(within(dialog).getByRole('button', { name: 'Löschen' }));

    const snap = env.repository.getSnapshot();
    expect(snap.projects[0]?.deleted).toBe(true);
    expect(snap.tasks.every((t) => t.deleted)).toBe(true);
    expect(window.location.hash).toBe('#/inbox');
    expect(screen.queryByRole('link', { name: 'Umzug' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Rückgängig' }));
    const after = env.repository.getSnapshot();
    expect(after.projects[0]?.deleted).toBe(false);
    expect(after.tasks.every((t) => !t.deleted)).toBe(true);
    expect(screen.getByRole('link', { name: 'Umzug' })).toBeTruthy();
  });

  it('löscht ein leeres Projekt ohne Rückfrage', async () => {
    const { env, user } = setup([project('p1', 'Leer')], '/projects');
    await user.click(screen.getByRole('button', { name: 'Aktionen für Projekt Leer' }));
    await user.click(screen.getByRole('menuitem', { name: 'Löschen' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(env.repository.getSnapshot().projects[0]?.deleted).toBe(true);
  });
});

describe('Weitere Abläufe', () => {
  it('sucht in Titel und Beschreibung', async () => {
    const { user } = setup(
      [task('a', { title: 'Zahnarzt' }), task('b', { title: 'Einkauf', description: 'Zahnpasta kaufen' }), task('c', { title: 'Sport' })],
      '/search',
    );
    await user.type(screen.getByRole('searchbox', { name: 'Aufgaben durchsuchen' }), 'zahn');
    const list = screen.getByRole('list', { name: 'Suchergebnisse' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(within(list).queryByText('Sport')).toBeNull();
  });

  it('verschiebt eine Aufgabe ohne Ziehen über das Menü', async () => {
    const { env, user } = setup(
      [task('a', { title: 'Erste', sortOrder: 1024 }), task('b', { title: 'Zweite', sortOrder: 2048 })],
      '/inbox',
    );
    await user.click(screen.getByRole('button', { name: 'Aktionen für Zweite' }));
    await user.click(screen.getByRole('menuitem', { name: 'Nach oben' }));
    const items = within(screen.getByRole('list', { name: 'Aufgaben im Eingang' })).getAllByRole('listitem');
    expect(items[0]?.textContent).toContain('Zweite');
    expect(env.repository.getSnapshot().tasks.find((t) => t.id === 'b')?.sortOrder).toBe(0);
  });

  it('speichert Einstellungen als synchronisierten Datensatz', async () => {
    const { env, user } = setup([], '/settings');
    const capacity = screen.getByLabelText('Tageskapazität (Minuten)');
    await user.clear(capacity);
    await user.type(capacity, '300');
    await user.click(screen.getByRole('button', { name: 'Speichern' }));
    expect(env.repository.getSnapshot().settings).toMatchObject({ id: 'settings', dailyCapacityMin: 300, weekStart: 1 });
  });

  it('meldet beim Koppeln ohne Abgleich einen verständlichen Fehler', async () => {
    const { user } = setup([], '/settings');
    await user.type(screen.getByLabelText('Server-Adresse'), 'https://example.invalid/exec');
    await user.type(screen.getByLabelText('Sync-Schlüssel'), 'x'.repeat(43));
    expect((screen.getByLabelText('Sync-Schlüssel') as HTMLInputElement).type).toBe('password');
    await user.click(screen.getByRole('button', { name: 'Koppeln' }));
    expect(await screen.findByText(/Server ist nicht erreichbar/)).toBeTruthy();
    expect(window.location.hash).toBe('#/settings');
  });

  it('zeigt den QR-Code erst nach Klick', async () => {
    window.history.replaceState(null, '', '#/settings');
    const env = createMemoryEnvironment({ clock: { now: () => Date.parse(NOW), zone: 'Europe/Berlin' }, simulatePairing: true });
    const user = userEvent.setup();
    render(<App env={env} />);
    await user.type(screen.getByLabelText('Server-Adresse'), 'https://example.invalid/exec');
    await user.type(screen.getByLabelText('Sync-Schlüssel'), 'x'.repeat(43));
    await user.click(screen.getByRole('button', { name: 'Koppeln' }));
    const show = await screen.findByRole('button', { name: 'QR-Code zeigen' });
    expect(screen.queryByRole('img', { name: /QR-Code/ })).toBeNull();
    await user.click(show);
    expect(screen.getByRole('img', { name: /QR-Code/ })).toBeTruthy();
  });
});

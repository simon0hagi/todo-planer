/** @vitest-environment jsdom */
/** Oberflächentests zu AP27 (W7–W14), soweit sie nicht in reinen Funktionen geprüft sind. */
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Task } from '../../core';
import { project, task } from '../planner/logic/fixtures';
import { go, mockWide, setupPlanner } from '../planner/testSupport';

type Env = ReturnType<typeof setupPlanner>['env'];

const stored = (env: Env, id: string): Task | undefined => env.repository.getSnapshot().tasks.find((t) => t.id === id);
const liveTasks = (env: Env): Task[] => env.repository.getSnapshot().tasks.filter((t) => !t.deleted);
const rowOf = (title: string) => screen.getByRole('button', { name: new RegExp(`^${title},`) }).closest('[data-task-id]') as HTMLElement;

beforeEach(() => {
  localStorage.clear();
  mockWide(true);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('W12: Strg+Enter im Editor', () => {
  it('speichert aus der Beschreibung heraus; Enter allein speichert nicht', async () => {
    const { env } = setupPlanner([task('a', { title: 'Brief', sortOrder: 1 })]);
    go('/inbox?edit=a');
    const desc = await screen.findByLabelText('Beschreibung');
    fireEvent.change(desc, { target: { value: 'Zeile 1\nZeile 2' } });
    fireEvent.keyDown(desc, { key: 'Enter' });
    expect(screen.getByRole('dialog', { name: 'Aufgabe bearbeiten' })).toBeTruthy();
    fireEvent.keyDown(desc, { key: 'Enter', ctrlKey: true });
    await waitFor(() => expect(stored(env, 'a')?.description).toBe('Zeile 1\nZeile 2'));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Aufgabe bearbeiten' })).toBeNull());
  });

  it('übernimmt einen getippten Unteraufgaben-Text vor dem Anlegen', async () => {
    const { env } = setupPlanner([]);
    go('/inbox?edit=new');
    const title = await screen.findByLabelText('Titel');
    fireEvent.change(title, { target: { value: 'Umzug' } });
    const sub = screen.getByPlaceholderText('Neue Unteraufgabe');
    fireEvent.change(sub, { target: { value: 'Kartons' } });
    fireEvent.keyDown(sub, { key: 'Enter', metaKey: true });
    await waitFor(() => expect(liveTasks(env).map((t) => t.title).sort()).toEqual(['Kartons', 'Umzug']));
    const parent = liveTasks(env).find((t) => t.title === 'Umzug');
    expect(liveTasks(env).find((t) => t.title === 'Kartons')?.parentId).toBe(parent?.id);
  });

  it('Hinweis am Speichern-Knopf', async () => {
    setupPlanner([task('a', { title: 'Brief' })]);
    go('/inbox?edit=a');
    const save = await screen.findByRole('button', { name: 'Speichern' });
    expect(save.getAttribute('title')).toMatch(/Strg\+Enter|⌘\+Enter/);
  });
});

describe('W7/W8: Navigation', () => {
  it('Seitenleiste: Heute, Demnächst, Planer, Suche oben; Eingang zuerst unter „Projekte“; kein Erledigt/Papierkorb', async () => {
    setupPlanner([{ ...project('P'), name: 'Haus' }, task('a', { title: 'Brief' })]);
    go('/today');
    await screen.findByRole('heading', { level: 1, name: 'Heute' });
    const sidebar = screen.getAllByRole('navigation', { name: 'Hauptnavigation' })[0] as HTMLElement;
    const links = [...sidebar.querySelectorAll('a')].map((a) => a.textContent?.replace(/\d*(, \d+ offene Aufgaben?|\d+ Aufgaben?)$/, '').trim());
    expect(links.slice(0, 4)).toEqual(['Heute', 'Demnächst', 'Planer', 'Suche']);
    const projectsAt = links.indexOf('Projekte');
    expect(links.slice(projectsAt, projectsAt + 3)).toEqual(['Projekte', 'Eingang', 'Haus']);
    expect(links).not.toContain('Erledigt');
    expect(links).not.toContain('Papierkorb');
  });

  it('Eingang-Seite: Titel mit Symbol, Sortierwahl und „Aufgabe hinzufügen“', async () => {
    setupPlanner([task('a', { title: 'Brief' })]);
    go('/inbox');
    const heading = await screen.findByRole('heading', { level: 1, name: 'Eingang' });
    expect(heading.querySelector('svg')).toBeTruthy();
    expect(screen.getByLabelText('Sortierung')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Aufgabe hinzufügen' })).toBeTruthy();
  });

  it('Einstellungen beginnen mit „Erledigt und Papierkorb“', async () => {
    setupPlanner([]);
    go('/settings');
    await screen.findByRole('heading', { level: 1, name: 'Einstellungen' });
    const first = document.querySelector('#main section h2');
    expect(first?.textContent).toBe('Erledigt und Papierkorb');
  });
});

describe('W9: Duplizieren', () => {
  it('Menü „Duplizieren“ legt die Kopie an, öffnet ihren Editor mit markiertem Titel; Rückgängig löscht sie', async () => {
    const { env, user } = setupPlanner([
      task('a', { title: 'Umzug', sortOrder: 1 }),
      task('s', { title: 'Kartons', parentId: 'a', sortOrder: 1 }),
      task('b', { title: 'Brief', sortOrder: 2 }),
    ]);
    go('/inbox');
    await screen.findByRole('heading', { level: 1, name: 'Eingang' });
    await user.click(screen.getByRole('button', { name: 'Aktionen für Umzug' }));
    await user.click(screen.getByRole('menuitem', { name: 'Duplizieren' }));
    await waitFor(() => expect(liveTasks(env)).toHaveLength(5));
    const copy = liveTasks(env).find((t) => t.title === 'Umzug' && t.id !== 'a') as Task;
    expect(copy.sortOrder).toBeGreaterThan(1);
    expect(copy.sortOrder).toBeLessThan(2);
    expect(liveTasks(env).find((t) => t.parentId === copy.id)?.title).toBe('Kartons');
    expect(window.location.hash).toBe(`#/inbox?edit=${copy.id}&select=title`);
    const title = (await screen.findByLabelText('Titel')) as HTMLInputElement;
    await waitFor(() => expect(document.activeElement).toBe(title));
    expect([title.selectionStart, title.selectionEnd]).toEqual([0, 'Umzug'.length]);

    fireEvent.keyDown(title, { key: 'Escape' });
    await user.click(await screen.findByRole('button', { name: 'Rückgängig' }));
    await waitFor(() => expect(liveTasks(env)).toHaveLength(3));
  });

  it('Kürzel c dupliziert die fokussierte Aufgabe', async () => {
    const { env, user } = setupPlanner([task('a', { title: 'Brief', sortOrder: 1 })]);
    go('/inbox');
    await screen.findByRole('heading', { level: 1, name: 'Eingang' });
    await user.keyboard('j');
    await user.keyboard('c');
    await waitFor(() => expect(liveTasks(env).filter((t) => t.title === 'Brief')).toHaveLength(2));
    expect(await screen.findByRole('dialog', { name: 'Aufgabe bearbeiten' })).toBeTruthy();
  });

  it('„Duplizieren“ im Editor speichert zuerst und ersetzt den Editor des Originals', async () => {
    const { env, user } = setupPlanner([task('a', { title: 'Brief', sortOrder: 1 })]);
    go('/inbox?edit=a');
    fireEvent.change(await screen.findByLabelText('Titel'), { target: { value: 'Brief an Oma' } });
    await user.click(await screen.findByRole('button', { name: 'Duplizieren' }));
    await waitFor(() => expect(liveTasks(env)).toHaveLength(2));
    expect(stored(env, 'a')?.title).toBe('Brief an Oma');
    const copy = liveTasks(env).find((t) => t.id !== 'a') as Task;
    expect(copy.title).toBe('Brief an Oma');
    await waitFor(() => expect(window.location.hash).toBe(`#/inbox?edit=${copy.id}&select=title`));
  });
});

describe('W11: Unteraufgaben im Board', () => {
  it('Zähler klappt die Unteraufgaben auf; Abhaken mit Rückgängig, Erledigtes bleibt durchgestrichen', async () => {
    const { env, user } = setupPlanner([
      { ...project('P'), name: 'Haus', viewMode: 'board' },
      task('a', { title: 'Umzug', projectId: 'P', sortOrder: 1 }),
      task('s1', { title: 'Kartons', projectId: 'P', parentId: 'a', sortOrder: 1 }),
      task('s2', { title: 'Wagen', projectId: 'P', parentId: 'a', sortOrder: 2, completedAt: '2026-11-20T10:00:00.000Z' }),
    ]);
    go('/project/P');
    const toggle = await screen.findByRole('button', { name: 'Unteraufgaben anzeigen, 1 von 2 erledigt' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    await user.click(toggle);
    const list = screen.getByRole('list', { name: 'Unteraufgaben von Umzug' });
    expect([...list.querySelectorAll('li')].map((li) => li.textContent)).toEqual(['Kartons', 'Wagen']);
    expect(screen.getByRole('button', { name: 'Unteraufgaben ausblenden, 1 von 2 erledigt' }).getAttribute('aria-expanded')).toBe('true');

    await user.click(screen.getByRole('button', { name: 'Erledigen: Kartons' }));
    await waitFor(() => expect(stored(env, 's1')?.completedAt).not.toBeNull());
    // Bleibt sichtbar und durchgestrichen
    expect(screen.getByRole('button', { name: 'Kartons' }).className).toMatch(/line-through/);
    await user.click(screen.getByRole('button', { name: 'Rückgängig' }));
    await waitFor(() => expect(stored(env, 's1')?.completedAt).toBeNull());

    await user.click(screen.getByRole('button', { name: 'Wagen' }));
    expect(window.location.hash).toBe('#/project/P?edit=s2');
  });
});

describe('W14: Einrücken', () => {
  const handle = (title: string) => screen.getByRole('button', { name: new RegExp(`^Verschieben: ${title}\\.`) });
  const drag = (el: HTMLElement, dx: number, dy: number) => {
    fireEvent.pointerDown(el, { clientX: 100, clientY: 100, pointerId: 1, pointerType: 'mouse', button: 0 });
    fireEvent.pointerMove(el, { clientX: 100 + dx, clientY: 100 + dy, pointerId: 1, pointerType: 'mouse' });
    fireEvent.pointerUp(el, { clientX: 100 + dx, clientY: 100 + dy, pointerId: 1, pointerType: 'mouse' });
  };

  it('nach rechts gezogen wird die Aufgabe Unteraufgabe der Aufgabe darüber; Rückgängig', async () => {
    const { env, user } = setupPlanner([task('a', { title: 'Umzug', sortOrder: 1 }), task('b', { title: 'Kartons', sortOrder: 2 })]);
    go('/inbox');
    await screen.findByRole('heading', { level: 1, name: 'Eingang' });
    drag(handle('Kartons'), 50, 1);
    await waitFor(() => expect(stored(env, 'b')?.parentId).toBe('a'));
    await user.click(await screen.findByRole('button', { name: 'Rückgängig' }));
    await waitFor(() => expect(stored(env, 'b')?.parentId).toBeNull());
  });

  it('nach links gezogen wird die Unteraufgabe wieder Hauptaufgabe', async () => {
    const { env } = setupPlanner([
      task('a', { title: 'Umzug', sortOrder: 1 }),
      task('s', { title: 'Kartons', parentId: 'a', sortOrder: 1 }),
      task('b', { title: 'Brief', sortOrder: 2 }),
    ]);
    go('/inbox');
    await screen.findByRole('heading', { level: 1, name: 'Eingang' });
    drag(handle('Kartons'), -50, 0);
    await waitFor(() => expect(stored(env, 's')?.parentId).toBeNull());
    expect(stored(env, 's')?.sortOrder).toBeGreaterThan(1);
    expect(stored(env, 's')?.sortOrder).toBeLessThan(2);
  });

  it('Menü: „Unteraufgabe von …“ und „Zur Hauptaufgabe machen“', async () => {
    const { env, user } = setupPlanner([task('a', { title: 'Umzug', sortOrder: 1 }), task('b', { title: 'Kartons', sortOrder: 2 })]);
    go('/inbox');
    await screen.findByRole('heading', { level: 1, name: 'Eingang' });
    await user.click(screen.getByRole('button', { name: 'Aktionen für Kartons' }));
    await user.click(screen.getByRole('menuitem', { name: 'Unteraufgabe von …' }));
    const dialog = await screen.findByRole('dialog', { name: 'Unteraufgabe von …' });
    await user.click(within(dialog).getByRole('button', { name: 'Umzug' }));
    await waitFor(() => expect(stored(env, 'b')?.parentId).toBe('a'));

    await user.click(await screen.findByRole('button', { name: 'Aktionen für Kartons' }));
    await user.click(screen.getByRole('menuitem', { name: 'Zur Hauptaufgabe machen' }));
    await waitFor(() => expect(stored(env, 'b')?.parentId).toBeNull());
  });

  it('nicht in Heute (keine eigene Reihenfolge)', async () => {
    const { user } = setupPlanner([
      task('a', { title: 'Umzug', sortOrder: 1, deadlineDate: '2026-11-16' }),
      task('b', { title: 'Kartons', sortOrder: 2, deadlineDate: '2026-11-16' }),
    ]);
    go('/today');
    await screen.findByRole('heading', { level: 1, name: 'Heute' });
    await user.click(screen.getByRole('button', { name: 'Aktionen für Kartons' }));
    expect(screen.queryByRole('menuitem', { name: 'Unteraufgabe von …' })).toBeNull();
  });
});

describe('W13: Beschreibungsauszug', () => {
  it('Liste zeigt den Auszug unter dem Titel, Aufzählungen auf eigenen Zeilen', async () => {
    setupPlanner([
      task('a', { title: 'Einkauf', description: 'Für das Fest:\n- Brot\n- Käse\n- Wein\n- Kerzen', sortOrder: 1 }),
      task('b', { title: 'Brief', description: 'Bitte  bald\nschreiben', sortOrder: 2 }),
    ]);
    go('/inbox');
    await screen.findByRole('heading', { level: 1, name: 'Eingang' });
    const lines = (title: string) =>
      [...(rowOf(title).querySelector('[data-task-excerpt]')?.children ?? [])].map((c) => c.textContent?.replace(/^, /, ''));
    expect(lines('Einkauf')).toEqual(['Für das Fest:', '- Brot', '- Käse…']);
    expect(lines('Brief')).toEqual(['Bitte bald schreiben']);
  });

  it('Board-Karte zeigt bis zu vier Zeilen', async () => {
    setupPlanner([
      { ...project('P'), name: 'Haus', viewMode: 'board' },
      task('a', { title: 'Einkauf', projectId: 'P', description: '- a\n- b\n- c\n- d\n- e', sortOrder: 1 }),
    ]);
    go('/project/P');
    const card = (await screen.findByText('Einkauf')).closest('[data-board-card]') as HTMLElement;
    const excerpt = card.querySelector('[data-task-excerpt]') as HTMLElement;
    expect([...excerpt.children].map((c) => c.textContent?.replace(/^, /, ''))).toEqual(['- a', '- b', '- c', '- d…']);
  });
});

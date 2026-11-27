/** @vitest-environment jsdom */
/** Erledigt-Ansicht (O17, AP19): Gruppen, Projektwahl, Nachladen, Wiederöffnen, Verlauf, Leertexte, Tastatur. */
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppRecord, Completion, Project, Task } from '../../core';
import { App } from '../../app/App';
import { createMemoryEnvironment } from '../../app/data/memoryEnvironment';
import { T0, task } from '../planner/logic/fixtures';
import { ALL_PROJECTS, groupEntries, projectOptions, setSessionProjectFilter } from './logic';

const NOW = '2026-11-25T12:00:00.000Z'; // Mittwoch, 13:00 in Berlin

function project(id: string, name: string, patch: Partial<Project> = {}): Project {
  return { type: 'project', id, createdAt: T0, updatedAt: T0, deleted: false, name, color: 'teal', sortOrder: 1024, archived: false, viewMode: 'list', ...patch };
}
function completion(id: string, taskId: string, completedAt: string, deadlineDate: string | null = null): Completion {
  return { type: 'completion', id, createdAt: T0, updatedAt: T0, deleted: false, taskId, completedAt, deadlineDate };
}

const PROJECTS: AppRecord[] = [
  project('P', 'Uni', { sortOrder: 1024 }),
  project('Q', 'Haushalt', { sortOrder: 2048 }),
  project('A', 'Alt', { archived: true, sortOrder: 512 }),
  project('X', 'Weg', { deleted: true }),
];

function setup(initial: AppRecord[], hash = '/completed') {
  window.history.replaceState(null, '', `#${hash}`);
  const env = createMemoryEnvironment({ clock: { now: () => Date.parse(NOW), zone: 'Europe/Berlin' }, initial });
  const user = userEvent.setup();
  render(<App env={env} />);
  return { env, user };
}
type Env = ReturnType<typeof setup>['env'];
const stored = (env: Env, id: string): Task => env.repository.getSnapshot().tasks.find((t) => t.id === id) as Task;
const reopenButtons = () => screen.queryAllByRole('button', { name: /^Wieder öffnen:/ });
const headings = () => within(screen.getByRole('main')).getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
const projectSelect = () => screen.getByRole('combobox', { name: 'Projekt' }) as HTMLSelectElement;
const notice = () => screen.findByText('Wieder geöffnet', { selector: '[role="status"] span' });

beforeEach(() => {
  localStorage.clear();
  setSessionProjectFilter(ALL_PROJECTS);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Hilfen', () => {
  it('ordnet die Projektauswahl: Alle, Eingang, Projekte, archivierte am Ende, ohne gelöschte', () => {
    const projects = PROJECTS.filter((r): r is Project => r.type === 'project');
    expect(projectOptions(projects).map((o) => o.label)).toEqual(['Alle Projekte', 'Eingang', 'Uni', 'Haushalt', 'Alt (archiviert)']);
  });

  it('fasst nur aufeinanderfolgende Einträge zusammen', () => {
    const e = (id: string, group: 'today' | 'older') => ({ kind: 'task' as const, id, taskId: id, at: NOW, group });
    expect(groupEntries([e('a', 'today'), e('b', 'today'), e('c', 'older')]).map((g) => [g.group, g.entries.length])).toEqual([
      ['today', 2],
      ['older', 1],
    ]);
  });
});

describe('Erledigt-Ansicht', () => {
  it('zeigt Gruppen mit Überschriften, die neuesten zuerst, und lässt leere Gruppen weg', async () => {
    setup([
      ...PROJECTS,
      task('a', { title: 'Referat', projectId: 'P', completedAt: '2026-11-25T10:00:00.000Z' }),
      task('b', { title: 'Einkauf', completedAt: '2026-11-24T17:30:00.000Z' }),
      task('c', { title: 'Steuer', completedAt: '2026-11-10T08:15:00.000Z' }),
      task('open', { title: 'Offen' }),
    ]);
    expect(await screen.findByRole('heading', { level: 1, name: 'Erledigt' })).toBeTruthy();
    expect(headings()).toEqual(['Heute', 'Gestern', 'Älter']);
    const titles = screen.getAllByRole('button', { name: /, erledigt / }).map((b) => b.textContent);
    expect(titles[0]).toMatch(/^Referat/);
    expect(titles[1]).toMatch(/^Einkauf/);
    expect(titles[2]).toMatch(/^Steuer/);
    expect(screen.queryByText('Offen')).toBeNull();

    // Nebenangaben: Projekt bzw. Eingang; bei Heute/Gestern nur die Uhrzeit, sonst Datum und Uhrzeit.
    const today = within(screen.getByRole('list', { name: 'Erledigt: Heute' }));
    expect(today.getByText('Uni')).toBeTruthy();
    expect(today.getByText('11:00')).toBeTruthy();
    const older = within(screen.getByRole('list', { name: 'Erledigt: Älter' }));
    expect(older.getByText('Eingang')).toBeTruthy();
    expect(older.getByText('Di., 10. Nov. 09:15')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Referat, erledigt Heute 11:00' })).toBeTruthy();
  });

  it('nennt bei Unteraufgaben die Elternaufgabe', async () => {
    setup([
      task('p', { title: 'Umzug', completedAt: '2026-11-25T09:00:00.000Z' }),
      task('s', { title: 'Kisten', parentId: 'p', completedAt: '2026-11-25T08:00:00.000Z' }),
    ]);
    expect(await screen.findByText('in: Umzug')).toBeTruthy();
  });

  it('zeigt den Verlauf wiederkehrender Aufgaben ohne Haken', async () => {
    const { user } = setup([
      task('r', { title: 'Blumen gießen', deadlineDate: '2026-11-26', recurrence: { freq: 'daily', interval: 1, weekdays: [], monthDay: null, basis: 'deadline' } }),
      completion('c1', 'r', '2026-11-25T07:00:00.000Z', '2026-11-25'),
      completion('c2', 'r', '2026-11-20T07:00:00.000Z', '2026-11-20'),
      completion('c3', 'r', '2026-11-19T07:00:00.000Z', '2026-11-19'),
    ]);
    expect(await screen.findByRole('button', { name: 'Blumen gießen, wiederkehrend, erledigt Heute 08:00' })).toBeTruthy();
    expect(screen.getByText('Fällig war Mi., 25. Nov.')).toBeTruthy();
    expect(reopenButtons()).toHaveLength(0);
    // Antippen des Titels öffnet den Editor.
    await user.click(screen.getByRole('button', { name: /Blumen gießen, wiederkehrend, erledigt Heute/ }));
    expect(window.location.hash).toBe('#/completed?edit=r');
  });

  it('zeigt Leertexte ohne und mit Projektwahl', async () => {
    const { user } = setup([...PROJECTS, task('a', { title: 'Referat', projectId: 'P', completedAt: '2026-11-25T10:00:00.000Z' })]);
    expect(await screen.findByText('Referat')).toBeTruthy();
    await user.selectOptions(projectSelect(), 'Haushalt');
    expect(screen.getByText('In diesem Projekt ist nichts erledigt')).toBeTruthy();
    cleanup();
    setSessionProjectFilter(ALL_PROJECTS);
    setup([]);
    expect(await screen.findByText('Noch nichts erledigt')).toBeTruthy();
  });

  it('filtert nach Projekt und Eingang; die Wahl bleibt beim Wechsel der Ansicht', async () => {
    const { user } = setup([
      ...PROJECTS,
      task('a', { title: 'Referat', projectId: 'P', completedAt: '2026-11-25T10:00:00.000Z' }),
      task('b', { title: 'Einkauf', completedAt: '2026-11-25T09:00:00.000Z' }),
      task('c', { title: 'Archivkram', projectId: 'A', completedAt: '2026-11-25T08:00:00.000Z' }),
      task('d', { title: 'Gelöschtes Projekt', projectId: 'X', completedAt: '2026-11-25T07:00:00.000Z' }),
    ]);
    await screen.findByText('Referat');
    expect([...projectSelect().options].map((o) => o.text)).toEqual(['Alle Projekte', 'Eingang', 'Uni', 'Haushalt', 'Alt (archiviert)']);
    expect(projectSelect().value).toBe(ALL_PROJECTS);
    expect(reopenButtons()).toHaveLength(4);

    await user.selectOptions(projectSelect(), 'Uni');
    expect(reopenButtons().map((b) => b.getAttribute('aria-label'))).toEqual(['Wieder öffnen: Referat']);
    await user.selectOptions(projectSelect(), 'Eingang');
    expect(reopenButtons().map((b) => b.getAttribute('aria-label'))).toEqual(['Wieder öffnen: Einkauf', 'Wieder öffnen: Gelöschtes Projekt']);
    await user.selectOptions(projectSelect(), 'Alt (archiviert)');
    expect(reopenButtons().map((b) => b.getAttribute('aria-label'))).toEqual(['Wieder öffnen: Archivkram']);

    await user.click(screen.getAllByRole('link', { name: 'Heute' })[0] as HTMLElement);
    // Seit AP27 (W8) über die Einstellungen
    await user.click(screen.getAllByRole('link', { name: 'Einstellungen' })[0] as HTMLElement);
    await user.click(await screen.findByRole('link', { name: /^Erledigt/ }));
    expect(projectSelect().value).toBe('A');
    expect(localStorage.length).toBe(0);
  });

  it('lädt seitenweise je 50 nach, per Knopf „Mehr laden“', async () => {
    const many = Array.from({ length: 120 }, (_, i) =>
      task(`t${String(i).padStart(3, '0')}`, { title: `Aufgabe ${i}`, completedAt: new Date(Date.parse(NOW) - (i + 1) * 3_600_000).toISOString() }),
    );
    const { user } = setup(many);
    await screen.findByText('Aufgabe 0');
    expect(reopenButtons()).toHaveLength(50);
    await user.click(screen.getByRole('button', { name: /^Mehr laden/ }));
    expect(reopenButtons()).toHaveLength(100);
    await user.click(screen.getByRole('button', { name: 'Mehr laden, 100 von 120 angezeigt' }));
    expect(reopenButtons()).toHaveLength(120);
    expect(screen.queryByRole('button', { name: /^Mehr laden/ })).toBeNull();
    // Die Gruppenüberschriften passen über Seitengrenzen: keine doppelten.
    const h = headings();
    expect(new Set(h).size).toBe(h.length);
  });

  it('lädt kurz vor dem Ende von selbst nach', async () => {
    const callbacks: IntersectionObserverCallback[] = [];
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: IntersectionObserverCallback) {
          callbacks.push(cb);
        }
        observe() {}
        disconnect() {}
      },
    );
    const many = Array.from({ length: 70 }, (_, i) =>
      task(`t${String(i).padStart(3, '0')}`, { title: `Aufgabe ${i}`, completedAt: new Date(Date.parse(NOW) - (i + 1) * 60_000).toISOString() }),
    );
    setup(many);
    await screen.findByText('Aufgabe 0');
    expect(reopenButtons()).toHaveLength(50);
    const last = callbacks[callbacks.length - 1] as IntersectionObserverCallback;
    act(() => last([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(reopenButtons()).toHaveLength(70);
  });

  it('öffnet mit dem Haken wieder, mit Rückgängig; der Eintrag verschwindet', async () => {
    const { env, user } = setup([...PROJECTS, task('a', { title: 'Referat', projectId: 'P', completedAt: '2026-11-25T10:00:00.000Z' })]);
    await user.click(await screen.findByRole('button', { name: 'Wieder öffnen: Referat' }));
    expect(stored(env, 'a').completedAt).toBeNull();
    expect(await notice()).toBeTruthy();
    expect(screen.queryByText('Referat')).toBeNull();
    expect(screen.getByText('Noch nichts erledigt')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Rückgängig' }));
    await waitFor(() => expect(stored(env, 'a').completedAt).toBe('2026-11-25T10:00:00.000Z'));
    expect(await screen.findByRole('button', { name: 'Wieder öffnen: Referat' })).toBeTruthy();

    // Wieder offen erscheint die Aufgabe in ihrer Liste.
    await user.click(screen.getByRole('button', { name: 'Wieder öffnen: Referat' }));
    await user.click(screen.getAllByRole('link', { name: /^Uni(, |$)/ })[0] as HTMLElement);
    expect(await screen.findByRole('button', { name: 'Erledigen: Referat' })).toBeTruthy();
  });

  it('öffnet bei einer Unteraufgabe die erledigte Elternaufgabe mit; Rückgängig in einem Schritt', async () => {
    const { env, user } = setup([
      ...PROJECTS,
      task('p', { title: 'Umzug', projectId: 'P', completedAt: '2026-11-25T09:00:00.000Z' }),
      task('s', { title: 'Kisten', projectId: 'P', parentId: 'p', completedAt: '2026-11-25T08:00:00.000Z' }),
      task('s2', { title: 'Strom', projectId: 'P', parentId: 'p', completedAt: '2026-11-25T07:00:00.000Z' }),
    ]);
    await user.click(await screen.findByRole('button', { name: 'Wieder öffnen: Kisten' }));
    await waitFor(() => expect(stored(env, 's').completedAt).toBeNull());
    expect(stored(env, 'p').completedAt).toBeNull();
    // Die andere Unteraufgabe bleibt erledigt (reopenTask betrifft nur die Aufgabe selbst).
    expect(stored(env, 's2').completedAt).not.toBeNull();
    expect(await notice()).toBeTruthy();
    expect(reopenButtons().map((b) => b.getAttribute('aria-label'))).toEqual(['Wieder öffnen: Strom']);

    await user.click(screen.getByRole('button', { name: 'Rückgängig' }));
    await waitFor(() => expect(stored(env, 's').completedAt).toBe('2026-11-25T08:00:00.000Z'));
    expect(stored(env, 'p').completedAt).toBe('2026-11-25T09:00:00.000Z');
    expect(screen.queryByRole('button', { name: 'Rückgängig' })).toBeNull();
  });

  it('öffnet eine Unteraufgabe unter offener Elternaufgabe allein wieder', async () => {
    const { env, user } = setup([
      task('p', { title: 'Umzug' }),
      task('s', { title: 'Kisten', parentId: 'p', completedAt: '2026-11-25T08:00:00.000Z' }),
    ]);
    await user.click(await screen.findByRole('button', { name: 'Wieder öffnen: Kisten' }));
    await waitFor(() => expect(stored(env, 's').completedAt).toBeNull());
    expect(stored(env, 'p').updatedAt).toBe(T0);
  });

  it('aktualisiert sich bei Datenänderungen', async () => {
    const { env } = setup([task('a', { title: 'Referat' })]);
    expect(await screen.findByText('Noch nichts erledigt')).toBeTruthy();
    await act(() => env.repository.write([{ ...stored(env, 'a'), completedAt: '2026-11-25T11:00:00.000Z' }]));
    expect(await screen.findByRole('button', { name: 'Wieder öffnen: Referat' })).toBeTruthy();
  });
});

describe('Erledigt-Ansicht: Tastatur und Navigation', () => {
  const data = (): AppRecord[] => [
    task('a', { title: 'Referat', completedAt: '2026-11-25T10:00:00.000Z' }),
    task('r', { title: 'Gießen', deadlineDate: '2026-11-26', recurrence: { freq: 'daily', interval: 1, weekdays: [], monthDay: null, basis: 'deadline' } }),
    completion('c1', 'r', '2026-11-25T09:00:00.000Z', '2026-11-25'),
    task('b', { title: 'Einkauf', completedAt: '2026-11-25T08:00:00.000Z' }),
  ];

  it('j/k laufen über alle Zeilen; e öffnet Aufgabenzeilen wieder, Verlaufszeilen nicht', async () => {
    const { env, user } = setup(data());
    await screen.findByText('Referat');
    await user.keyboard('jj');
    expect(document.activeElement?.textContent).toMatch(/^Gießen/);
    await user.keyboard('e');
    expect(stored(env, 'r').updatedAt).toBe(T0);
    expect(screen.queryByText('Wieder geöffnet')).toBeNull();
    await user.keyboard('j');
    expect(document.activeElement?.textContent).toMatch(/^Einkauf/);
    await user.keyboard('e');
    await waitFor(() => expect(stored(env, 'b').completedAt).toBeNull());
    // Die Zeile verschwindet; der Fokus geht an die vorige Zeile.
    await waitFor(() => expect(document.activeElement?.textContent).toMatch(/^Gießen/));
    await user.keyboard('k');
    expect(document.activeElement?.textContent).toMatch(/^Referat/);
  });

  it('Enter öffnet den Editor', async () => {
    const { user } = setup(data());
    await screen.findByText('Referat');
    await user.keyboard('j{Enter}');
    expect(window.location.hash).toBe('#/completed?edit=a');
  });

  it('g c führt zur Ansicht, Einstellungen und „Mehr“ verlinken sie (AP27: nicht mehr die Seitenleiste)', async () => {
    const { user } = setup(data(), '/today');
    await screen.findByRole('heading', { level: 1, name: 'Heute' });
    await user.keyboard('gc');
    expect(window.location.hash).toBe('#/completed');
    expect(await screen.findByRole('heading', { level: 1, name: 'Erledigt' })).toBeTruthy();
    const sidebar = screen.getAllByRole('navigation', { name: 'Hauptnavigation' })[0] as HTMLElement;
    expect(within(sidebar).queryByRole('link', { name: 'Erledigt' })).toBeNull();
    // Die Seite gehört zu den Einstellungen; dort ist sie verlinkt.
    expect(within(sidebar).getByRole('link', { name: 'Einstellungen' }).getAttribute('aria-current')).toBe('page');
    await user.click(within(sidebar).getByRole('link', { name: 'Einstellungen' }));
    const archive = await screen.findByRole('region', { name: 'Erledigt und Papierkorb' });
    expect(within(archive).getByRole('link', { name: /^Erledigt/ }).getAttribute('href')).toBe('#/completed');
    await user.click(within(sidebar).getByRole('link', { name: 'Heute' }));
    window.history.replaceState(null, '', '#/more');
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(await screen.findByRole('link', { name: 'Erledigt' }, {})).toBeTruthy();
    expect(within(screen.getByRole('list', { name: 'Weitere Ansichten' })).getByRole('link', { name: 'Erledigt' }).getAttribute('href')).toBe('#/completed');
  });

  it('die Kürzel-Übersicht nennt g c', async () => {
    const { user } = setup(data());
    await screen.findByText('Referat');
    await user.keyboard('?');
    const dialog = await screen.findByRole('dialog', { name: 'Tastenkürzel' });
    expect(within(dialog).getByText('Gehe zu Erledigt')).toBeTruthy();
  });

  it('die Befehlspalette führt zur Ansicht', async () => {
    const { user } = setup(data(), '/inbox');
    await user.keyboard('{Control>}k{/Control}');
    await user.keyboard('erled{Enter}');
    expect(window.location.hash).toBe('#/completed');
  });
});

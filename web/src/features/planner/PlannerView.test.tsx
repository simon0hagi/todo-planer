/** @vitest-environment jsdom */
/** Anzeige des Planers: Ansichten, Navigation, Blöcke, Deadlines, Jetzt-Linie, Einplan-Liste. */
import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { T0, block, project, settings, task } from './logic/fixtures';
import { mockWide, setupPlanner } from './testSupport';

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const blockButton = (title: string) => screen.getByRole('button', { name: new RegExp(`^${title}\\. Priorität`) });

describe('Planer anzeigen', () => {
  it('opens on today in day view with the now line and the tray', () => {
    setupPlanner([task('a', { title: 'Steuer', deadlineDate: '2026-11-16' })]);
    expect(screen.getByText('Mo., 16. Nov.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tag', pressed: true })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Woche' })).toBeNull();
    expect(screen.getByTestId('now-line')).toBeTruthy();
    expect(screen.getByRole('heading', { name: /Montag, 16\. November 2026, Heute/ })).toBeTruthy();
    const tray = screen.getByRole('list', { name: 'Aufgaben zum Einplanen' });
    expect(within(tray).getByRole('button', { name: /^Einplanen: Steuer/ })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Einplanen (1)' })).toBeTruthy();
  });

  it('pages by the shown days, returns to today and switches to three days', async () => {
    const { user } = setupPlanner();
    await user.click(screen.getByRole('button', { name: /Späterer Zeitraum/ }));
    expect(screen.getByText('Di., 17. Nov.')).toBeTruthy();
    expect(screen.queryByTestId('now-line')).toBeNull();
    await user.click(screen.getByRole('button', { name: '3 Tage' }));
    expect(screen.getByText('17.–19. Nov.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /Früherer Zeitraum \(3 Tage zurück\)/ }));
    expect(screen.getByText('14.–16. Nov.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Heute' }));
    expect(screen.getByText('16.–18. Nov.')).toBeTruthy();
    // Die Wahl bleibt auf dem Gerät gespeichert.
    expect(localStorage.getItem('todo-planer.pref.planner.narrowMode')).toBe('threeDays');
  });

  it('shows the week when wide, starting on the configured weekday', async () => {
    mockWide(true);
    const { user, env } = setupPlanner();
    expect(screen.getByText('16.–22. Nov.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Woche', pressed: true })).toBeTruthy();
    expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(7);
    await env.repository.write([settings({ weekStart: 7 })]);
    expect(await screen.findByText('15.–21. Nov.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Tag' }));
    expect(screen.getByText('Mo., 16. Nov.')).toBeTruthy();
  });

  it('blocks show title, time, priority as left edge and completion', () => {
    setupPlanner([
      task('a', { title: 'Bericht', priority: 1 }),
      task('d', { title: 'Erledigt', completedAt: T0 }),
      block('b1', '2026-11-16T13:00:00Z', '2026-11-16T14:30:00Z', 'a'),
      block('b2', '2026-11-16T07:00:00Z', '2026-11-16T08:00:00Z', 'd'),
    ]);
    const b1 = blockButton('Bericht');
    expect(b1.getAttribute('aria-label')).toBe('Bericht. Priorität 1. Zeitblock 14:00 bis 15:30');
    expect(within(b1).getByText('14:00–15:30')).toBeTruthy();
    expect((b1.firstElementChild as HTMLElement).style.backgroundColor).toBe('var(--prio-1)');
    const b2 = blockButton('Erledigt');
    expect(b2.getAttribute('aria-label')).toMatch(/erledigt$/);
    expect(b2.style.opacity).toBe('0.5');
    expect(within(b2).getByText('Erledigt').className).toMatch(/line-through/);
  });

  it('overlapping blocks stand side by side, narrow blocks show only their start', () => {
    mockWide(true);
    setupPlanner([
      task('a', { title: 'Eins' }),
      task('b', { title: 'Zwei' }),
      block('a1', '2026-11-16T09:00:00Z', '2026-11-16T10:00:00Z', 'a'),
      block('b1', '2026-11-16T09:30:00Z', '2026-11-16T10:30:00Z', 'b'),
    ]);
    const one = blockButton('Eins');
    const two = blockButton('Zwei');
    expect(one.style.left).not.toBe(two.style.left);
    expect(parseFloat(one.style.width)).toBeLessThan(60);
    // In der Woche ist ein Tag schmaler als 100 px: nur der Beginn, keine abgeschnittene Spanne.
    expect(within(one).getByText('10:00')).toBeTruthy();
    expect(within(one).queryByText(/–/)).toBeNull();
  });

  it('a block over midnight appears on both days', async () => {
    const { user } = setupPlanner([task('n', { title: 'Nacht' }), block('n1', '2026-11-16T22:00:00Z', '2026-11-17T01:00:00Z', 'n')]);
    await user.click(screen.getByRole('button', { name: '3 Tage' }));
    const parts = screen.getAllByRole('button', { name: /^Nacht\. Priorität/ });
    expect(parts.map((p) => p.getAttribute('aria-label'))).toEqual([
      'Nacht. Priorität 4. Zeitblock 23:00 bis 24:00',
      'Nacht. Priorität 4. Zeitblock 00:00 bis 02:00',
    ]);
  });

  it('deadlines without time are marked in the day header, with time as a line', () => {
    setupPlanner([
      task('x', { title: 'Abgabe', deadlineDate: '2026-11-16', priority: 2 }),
      task('y', { title: 'Anruf', deadlineDate: '2026-11-16', deadlineTime: '16:30' }),
    ]);
    expect(screen.getByRole('button', { name: '1 Deadline ohne Uhrzeit: Abgabe' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Deadline 16:30: Anruf' })).toBeTruthy();
  });

  it('several header deadlines open a menu', async () => {
    const { user } = setupPlanner([task('x', { title: 'Abgabe', deadlineDate: '2026-11-16' }), task('y', { title: 'Steuer', deadlineDate: '2026-11-16' })]);
    await user.click(screen.getByRole('button', { name: '2 Deadlines ohne Uhrzeit: Abgabe, Steuer' }));
    await user.click(screen.getByRole('menuitem', { name: 'Steuer' }));
    expect(screen.getByRole('dialog', { name: 'Aufgabe bearbeiten' })).toBeTruthy();
  });

  it('the tray leaves out tasks planned on the shown day and can be searched', async () => {
    const { user } = setupPlanner([
      project('p'),
      task('late', { title: 'Alt', deadlineDate: '2026-11-15', projectId: 'p' }),
      task('inbox', { title: 'Einkaufen' }),
      task('planned', { title: 'Geplant' }),
      task('other', { title: 'Einkauf planen', projectId: 'p' }),
      block('pb', '2026-11-16T12:00:00Z', '2026-11-16T13:00:00Z', 'planned'),
    ]);
    const tray = screen.getByRole('list', { name: 'Aufgaben zum Einplanen' });
    expect(within(tray).getAllByRole('button', { name: /^Einplanen:/ }).map((b) => b.getAttribute('aria-label')?.split('.')[0])).toEqual([
      'Einplanen: Alt',
      'Einplanen: Einkaufen',
      'Einplanen: Einkauf planen',
    ]);
    expect(within(tray).getByText('Gestern').className).toMatch(/text-danger/);
    await user.click(screen.getByRole('button', { name: 'Aufgaben suchen' }));
    await user.type(screen.getByRole('searchbox', { name: 'Aufgaben suchen' }), 'einkauf');
    const found = screen.getByRole('list', { name: 'Aufgaben zum Einplanen' });
    expect(within(found).getAllByRole('button', { name: /^Einplanen:/ })).toHaveLength(2);
    await user.clear(screen.getByRole('searchbox', { name: 'Aufgaben suchen' }));
    await user.type(screen.getByRole('searchbox', { name: 'Aufgaben suchen' }), 'gibtsnicht');
    expect(screen.getByText('Keine Treffer')).toBeTruthy();
  });

  it('tray rows show folder, remaining time and subtasks; the sort choice is remembered (AP27, W7/W10)', async () => {
    const { user } = setupPlanner([
      project('p'),
      task('move', { title: 'Umzug', projectId: 'p', deadlineDate: '2026-11-20' }),
      task('boxes', { title: 'Kartons', projectId: 'p', parentId: 'move' }),
      task('long', { title: 'Steuer', durationMin: 240, priority: 1 }),
      task('trip', { title: 'Reise', durationMin: 30 }),
      task('pack', { title: 'Packen', parentId: 'trip' }),
      block('x', '2026-11-12T09:00:00Z', '2026-11-12T10:00:00Z', 'long'),
      block('y', '2026-11-12T11:00:00Z', '2026-11-12T11:30:00Z', 'trip'),
    ]);
    expect(screen.getByRole('heading', { name: 'Einplanen (4)' })).toBeTruthy();
    const labels = () =>
      within(screen.getByRole('list', { name: 'Aufgaben zum Einplanen' }))
        .getAllByRole('button', { name: /^Einplanen:/ })
        .map((b) => b.getAttribute('aria-label') ?? '');
    expect(labels().map((l) => l.split('.')[0])).toEqual(['Einplanen: Umzug', 'Einplanen: Kartons', 'Einplanen: Steuer', 'Einplanen: Reise › Packen']);
    expect(labels()[1]).toMatch(/^Einplanen: Kartons\. Unteraufgabe\./);
    expect(labels()[2]).toMatch(/Eingang\. Noch 3 h einzuplanen$/);
    const tray = screen.getByRole('list', { name: 'Aufgaben zum Einplanen' });
    expect(within(tray).getByText('· noch 3 h')).toBeTruthy();
    expect(within(tray).getAllByText('p')).toHaveLength(2);

    const sort = screen.getByRole('combobox', { name: 'Sortierung' }) as HTMLSelectElement;
    expect(sort.value).toBe('deadline');
    await user.selectOptions(sort, 'priority');
    expect(labels()[0]?.split('.')[0]).toBe('Einplanen: Steuer');
    expect(localStorage.getItem('todo-planer.pref.sort.planTray')).toBe('priority');
  });

  it('the tray can be collapsed', async () => {
    const { user } = setupPlanner([task('a')]);
    await user.click(screen.getByRole('button', { name: 'Aufgabenliste schließen' }));
    expect(screen.queryByRole('list', { name: 'Aufgaben zum Einplanen' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Aufgabenliste öffnen' }));
    expect(screen.getByRole('list', { name: 'Aufgaben zum Einplanen' })).toBeTruthy();
  });

  it('the grid starts earlier when a block lies before the first planner hour', () => {
    setupPlanner([settings({ plannerStartHour: 8 }), task('e', { title: 'Früh' }), block('e1', '2026-11-16T04:30:00Z', '2026-11-16T05:00:00Z', 'e')]);
    const region = screen.getByRole('region', { name: 'Zeitraster' });
    expect(within(region).getByText('05:00')).toBeTruthy();
    expect(within(region).queryByText('04:00')).toBeNull();
  });
  it('shows the day load and warns with icon and text when over capacity', async () => {
    const { env } = setupPlanner([
      settings({ dailyCapacityMin: 120 }),
      task('a'),
      block('b1', '2026-11-16T08:00:00Z', '2026-11-16T09:30:00Z', 'a'),
    ]);
    const load = screen.getByTestId('day-load');
    expect(load.textContent).toContain('1 h 30 / 2 h');
    expect(load.getAttribute('data-over')).toBeNull();
    expect(load.textContent).toContain('1 h 30 min von 2 h verplant');
    await env.repository.write([block('b2', '2026-11-16T10:00:00Z', '2026-11-16T11:00:00Z', 'a')]);
    const over = await screen.findByText(/überbucht um 30 min/);
    expect(over.closest('[data-testid="day-load"]')?.getAttribute('data-over')).toBe('true');
    expect(screen.getByTestId('day-load').textContent).toContain('2 h 30 / 2 h');
    expect(screen.getByTestId('day-load').textContent).toContain('+30 min');
  });

  it('capacity 0 shows only the sum without a warning', () => {
    setupPlanner([settings({ dailyCapacityMin: 0 }), task('a'), block('b1', '2026-11-16T08:00:00Z', '2026-11-16T09:00:00Z', 'a')]);
    const load = screen.getByTestId('day-load');
    expect(load.textContent).toBe('1 h verplant1 h');
    expect(load.getAttribute('data-over')).toBeNull();
  });

  it('shows a load line for every day of the week', () => {
    mockWide(true);
    setupPlanner([task('a'), block('b1', '2026-11-17T08:00:00Z', '2026-11-17T08:45:00Z', 'a')]);
    expect(screen.getAllByTestId('day-load')).toHaveLength(7);
    expect(screen.getAllByTestId('day-load')[1]?.textContent).toContain('45 min / 8 h');
  });
});

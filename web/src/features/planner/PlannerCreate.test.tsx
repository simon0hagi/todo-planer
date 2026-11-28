/** @vitest-environment jsdom */
/**
 * Anlegen im Planer (W20): Zeitraum auf freier Fläche ziehen oder klicken → Editor „Neue Aufgabe“
 * mit Zeitblock; Speichern legt Aufgabe und Block zusammen an. Raster wie in PlannerDrag.test.tsx:
 * Inhalt bei (0, 100), Tagesansicht mit Zeitspalte 48 px, 64 px je Stunde ab 6:00.
 */
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Task, TimeBlock } from '../../core/model';
import { block, iso, task } from './logic/fixtures';
import { setupPlanner } from './testSupport';

const TOP = 100;
const y = (minute: number) => TOP + ((minute - 360) * 64) / 60;

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    left: 0,
    top: TOP,
    right: 720,
    bottom: 600,
    width: 720,
    height: 500,
    x: 0,
    y: TOP,
    toJSON: () => ({}),
  } as DOMRect);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

type Env = ReturnType<typeof setupPlanner>['env'];
const liveBlocks = (env: Env): TimeBlock[] => env.repository.getSnapshot().timeBlocks.filter((b) => !b.deleted);
const liveTasks = (env: Env): Task[] => env.repository.getSnapshot().tasks.filter((t) => !t.deleted);
const content = () => screen.getByRole('region', { name: 'Zeitraster' }).firstElementChild as HTMLElement;

function down(el: Element, x: number, yy: number, pointerType = 'mouse') {
  fireEvent.pointerDown(el, { clientX: x, clientY: yy, pointerId: 1, pointerType, button: 0, isPrimary: true });
}
function move(x: number, yy: number, pointerType = 'mouse') {
  act(() => {
    fireEvent.pointerMove(window, { clientX: x, clientY: yy, pointerId: 1, pointerType });
  });
}
function up(x: number, yy: number, pointerType = 'mouse') {
  act(() => {
    fireEvent.pointerUp(window, { clientX: x, clientY: yy, pointerId: 1, pointerType });
  });
}

describe('Anlegen im Planer (W20)', () => {
  it('dragging shows a snapped preview; release opens the editor; saving creates task and block in one write', async () => {
    const { env, user } = setupPlanner([]);
    down(content(), 300, y(9 * 60 + 5));
    move(300, y(9 * 60 + 6));
    // Unter 4 px: noch keine Vorschau.
    expect(screen.queryByTestId('create-preview')).toBeNull();
    move(300, y(10 * 60 + 20));
    expect(screen.getByTestId('create-preview').textContent).toBe('09:00–10:30');
    up(300, y(10 * 60 + 20));

    const dialog = await screen.findByRole('dialog', { name: 'Neue Aufgabe' });
    expect(within(dialog).getByText('Zeitblock: Mo., 16. Nov., 09:00–10:30')).toBeTruthy();
    // Projekt Eingang, Dauer leer.
    expect((within(dialog).getByLabelText('Projekt') as HTMLSelectElement).value).toBe('');
    expect((within(dialog).getByLabelText('Dauer (optional)') as HTMLInputElement).value).toBe('');
    // Die Vorschau bleibt stehen, solange der Editor offen ist.
    expect(screen.getByTestId('create-preview').textContent).toBe('09:00–10:30');

    const writes = vi.spyOn(env.repository, 'write');
    await user.type(within(dialog).getByLabelText('Titel'), 'Lernen');
    await user.click(within(dialog).getByRole('button', { name: 'Anlegen' }));

    expect(writes).toHaveBeenCalledTimes(1);
    const created = liveTasks(env).find((t) => t.title === 'Lernen');
    expect(created).toMatchObject({ projectId: null, durationMin: null });
    expect(liveBlocks(env)).toEqual([
      expect.objectContaining({ taskId: created?.id, startAt: iso('2026-11-16T08:00:00Z'), endAt: iso('2026-11-16T09:30:00Z') }),
    ]);
    expect(await screen.findByText('Eingeplant')).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: 'Neue Aufgabe' })).toBeNull();
    expect(screen.queryByTestId('create-preview')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Rückgängig' }));
    expect(liveTasks(env)).toHaveLength(0);
    expect(liveBlocks(env)).toHaveLength(0);
  });

  it('dragging upwards works too', async () => {
    setupPlanner([]);
    down(content(), 300, y(11 * 60 + 10));
    move(300, y(9 * 60 + 50));
    expect(screen.getByTestId('create-preview').textContent).toBe('09:45–11:15');
    up(300, y(9 * 60 + 50));
    expect(await screen.findByText('Zeitblock: Mo., 16. Nov., 09:45–11:15')).toBeTruthy();
  });

  it('a plain click takes defaultBlockMin from the clicked time, rounded down to 15 minutes', async () => {
    setupPlanner([]);
    down(content(), 300, y(14 * 60 + 13));
    up(300, y(14 * 60 + 13));
    expect(await screen.findByText('Zeitblock: Mo., 16. Nov., 14:00–15:00')).toBeTruthy();
  });

  it('removing the time block with „×“ creates only the task', async () => {
    const { env, user } = setupPlanner([]);
    down(content(), 300, y(9 * 60));
    up(300, y(9 * 60));
    const dialog = await screen.findByRole('dialog', { name: 'Neue Aufgabe' });
    await user.click(within(dialog).getByRole('button', { name: 'Zeitblock entfernen' }));
    expect(within(dialog).queryByText(/^Zeitblock:/)).toBeNull();
    await user.type(within(dialog).getByLabelText('Titel'), 'Ohne Block');
    await user.click(within(dialog).getByRole('button', { name: 'Anlegen' }));
    expect(liveTasks(env).map((t) => t.title)).toEqual(['Ohne Block']);
    expect(liveBlocks(env)).toHaveLength(0);
  });

  it('Escape while dragging creates nothing and removes the preview', () => {
    const { env } = setupPlanner([]);
    down(content(), 300, y(9 * 60));
    move(300, y(10 * 60));
    expect(screen.getByTestId('create-preview')).toBeTruthy();
    act(() => {
      fireEvent.keyDown(window, { key: 'Escape' });
    });
    expect(screen.queryByTestId('create-preview')).toBeNull();
    up(300, y(10 * 60));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(liveTasks(env)).toHaveLength(0);
  });

  it('Escape in the editor creates nothing and removes the preview', async () => {
    const { env, user } = setupPlanner([]);
    down(content(), 300, y(9 * 60));
    move(300, y(10 * 60));
    up(300, y(10 * 60));
    const dialog = await screen.findByRole('dialog', { name: 'Neue Aufgabe' });
    await user.type(within(dialog).getByLabelText('Titel'), 'Doch nicht');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Neue Aufgabe' })).toBeNull();
    expect(screen.queryByTestId('create-preview')).toBeNull();
    expect(liveTasks(env)).toHaveLength(0);
    expect(liveBlocks(env)).toHaveLength(0);
  });

  it('a click on a block opens its menu and creates nothing', async () => {
    const { env, user } = setupPlanner([task('a', { title: 'Bericht' }), block('b1', '2026-11-16T09:00:00Z', '2026-11-16T10:00:00Z', 'a')]);
    await user.click(screen.getByRole('button', { name: /^Bericht\. Priorität/ }));
    expect(screen.getByRole('menu', { name: 'Aktionen für Zeitblock Bericht' })).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: 'Neue Aufgabe' })).toBeNull();
    expect(screen.queryByTestId('create-preview')).toBeNull();
    expect(liveTasks(env)).toHaveLength(1);
  });

  it('touch creates nothing (swiping scrolls)', async () => {
    const { env } = setupPlanner([]);
    down(content(), 300, y(9 * 60), 'touch');
    await act(() => new Promise((r) => setTimeout(r, 400)));
    move(300, y(10 * 60), 'touch');
    up(300, y(10 * 60), 'touch');
    expect(screen.queryByTestId('create-preview')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(liveTasks(env)).toHaveLength(0);
  });
});

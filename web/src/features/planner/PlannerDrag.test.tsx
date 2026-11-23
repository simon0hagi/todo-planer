/** @vitest-environment jsdom */
/**
 * Ziehen mit Zeigerereignissen: Aufgabe ins Raster, Block verschieben, Dauer ziehen, Abbrechen.
 * jsdom misst nichts; Raster und Inhalt liegen hier fest bei (0, 100) bis (720, 600), ohne Scrollen.
 * Tagesansicht: Zeitspalte 48 px, Tag 672 px, 64 px je Stunde ab 6:00.
 */
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TimeBlock } from '../../core/model';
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
const live = (env: Env): TimeBlock[] => env.repository.getSnapshot().timeBlocks.filter((b) => !b.deleted);
const blockButton = (title: string) => screen.getByRole('button', { name: new RegExp(`^${title}\\. Priorität`) });

function down(el: Element, x: number, yy: number, pointerType = 'mouse') {
  fireEvent.pointerDown(el, { clientX: x, clientY: yy, pointerId: 1, pointerType, button: 0, isPrimary: true });
}
function move(x: number, yy: number, pointerType = 'mouse') {
  act(() => {
    fireEvent.pointerMove(window, { clientX: x, clientY: yy, pointerId: 1, pointerType });
  });
}
function up(el: Element, x: number, yy: number) {
  act(() => {
    fireEvent.pointerUp(window, { clientX: x, clientY: yy, pointerId: 1, pointerType: 'mouse' });
  });
  // Der Browser schickt danach einen Klick auf das gedrückte Element; der darf nichts öffnen.
  fireEvent.click(el);
}

describe('Ziehen im Planer', () => {
  it('drags a task from the tray into the grid: snaps to 15 minutes, length from the settings', async () => {
    const { env } = setupPlanner([task('a', { title: 'Steuer' })]);
    const row = screen.getByRole('button', { name: /^Einplanen: Steuer/ });
    down(row, 100, 650);
    move(110, 640);
    expect(screen.getByTestId('drag-chip').textContent).toBe('Steuer');
    expect(screen.queryByTestId('drag-ghost')).toBeNull();
    move(300, y(10 * 60 + 8));
    expect(screen.queryByTestId('drag-chip')).toBeNull();
    expect(screen.getByTestId('drag-ghost').textContent).toBe('10:15–11:15');
    up(row, 300, y(10 * 60 + 8));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(live(env)).toHaveLength(1);
    expect(live(env)[0]).toMatchObject({ taskId: 'a', startAt: iso('2026-11-16T09:15:00Z'), endAt: iso('2026-11-16T10:15:00Z') });
    expect(await screen.findByText('Eingeplant')).toBeTruthy();
    expect(screen.queryByTestId('drag-ghost')).toBeNull();
  });

  it('dropping outside the grid does nothing', () => {
    const { env } = setupPlanner([task('a', { title: 'Steuer', durationMin: 30 })]);
    const row = screen.getByRole('button', { name: /^Einplanen: Steuer/ });
    down(row, 100, 650);
    move(300, y(9 * 60));
    move(300, 700);
    up(row, 300, 700);
    expect(live(env)).toHaveLength(0);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('moves a block later and keeps its real duration; undo restores', async () => {
    const { env, user } = setupPlanner([task('a', { title: 'Bericht' }), block('b1', '2026-11-16T09:00:00Z', '2026-11-16T10:00:00Z', 'a')]);
    const b = blockButton('Bericht');
    down(b, 200, y(10 * 60 + 10));
    move(200, y(11 * 60 + 40));
    expect(screen.getByTestId('drag-ghost').textContent).toBe('11:30–12:30');
    expect(b.style.opacity).toBe('0.35');
    up(b, 200, y(11 * 60 + 40));
    expect(screen.queryByRole('menu')).toBeNull();
    expect(live(env)[0]).toMatchObject({ id: 'b1', startAt: iso('2026-11-16T10:30:00Z'), endAt: iso('2026-11-16T11:30:00Z') });
    expect(await screen.findByText('Zeitblock geändert')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Rückgängig' }));
    expect(live(env)[0]).toMatchObject({ startAt: iso('2026-11-16T09:00:00Z'), endAt: iso('2026-11-16T10:00:00Z') });
  });

  it('moves a block to another day in the three day view', async () => {
    const { env, user } = setupPlanner([task('a', { title: 'Bericht' }), block('b1', '2026-11-16T09:00:00Z', '2026-11-16T10:00:00Z', 'a')]);
    await user.click(screen.getByRole('button', { name: '3 Tage' }));
    const b = blockButton('Bericht');
    // Tage zu je 224 px ab x = 48.
    down(b, 100, y(10 * 60));
    move(100 + 2 * 224, y(10 * 60));
    up(b, 100 + 2 * 224, y(10 * 60));
    expect(live(env)[0]).toMatchObject({ startAt: iso('2026-11-18T09:00:00Z'), endAt: iso('2026-11-18T10:00:00Z') });
  });

  it('a click without movement still opens the block menu', async () => {
    const { user } = setupPlanner([task('a', { title: 'Bericht' }), block('b1', '2026-11-16T09:00:00Z', '2026-11-16T10:00:00Z', 'a')]);
    await user.click(blockButton('Bericht'));
    expect(screen.getByRole('menu', { name: 'Aktionen für Zeitblock Bericht' })).toBeTruthy();
  });

  it('dragging the lower edge changes the duration, snapped, at least 15 minutes', () => {
    const { env } = setupPlanner([task('a', { title: 'Bericht' }), block('b1', '2026-11-16T09:00:00Z', '2026-11-16T10:00:00Z', 'a')]);
    const handle = document.querySelector('[data-resize-handle="b1"]') as HTMLElement;
    down(handle, 200, y(11 * 60) - 4);
    move(200, y(12 * 60 + 20));
    expect(screen.getByTestId('drag-ghost').textContent).toBe('10:00–12:15');
    up(handle, 200, y(12 * 60 + 20));
    expect(live(env)[0]).toMatchObject({ startAt: iso('2026-11-16T09:00:00Z'), endAt: iso('2026-11-16T11:15:00Z') });

    const handle2 = document.querySelector('[data-resize-handle="b1"]') as HTMLElement;
    down(handle2, 200, y(12 * 60 + 15) - 4);
    move(200, y(8 * 60));
    up(handle2, 200, y(8 * 60));
    expect(live(env)[0]).toMatchObject({ startAt: iso('2026-11-16T09:00:00Z'), endAt: iso('2026-11-16T09:15:00Z') });
  });

  it('Escape cancels the drag', () => {
    const { env } = setupPlanner([task('a', { title: 'Bericht' }), block('b1', '2026-11-16T09:00:00Z', '2026-11-16T10:00:00Z', 'a')]);
    const b = blockButton('Bericht');
    down(b, 200, y(10 * 60 + 10));
    move(200, y(11 * 60));
    act(() => {
      fireEvent.keyDown(window, { key: 'Escape' });
    });
    expect(screen.queryByTestId('drag-ghost')).toBeNull();
    up(b, 200, y(11 * 60));
    expect(live(env)[0]).toMatchObject({ startAt: iso('2026-11-16T09:00:00Z') });
  });

  it('touch: moving before the long press scrolls instead of dragging, holding lifts the task', async () => {
    const { env } = setupPlanner([task('a', { title: 'Steuer' })]);
    const row = screen.getByRole('button', { name: /^Einplanen: Steuer/ });
    down(row, 100, 650, 'touch');
    move(100, 620, 'touch');
    move(300, y(10 * 60), 'touch');
    expect(screen.queryByTestId('drag-ghost')).toBeNull();
    act(() => {
      fireEvent.pointerUp(window, { clientX: 300, clientY: y(10 * 60), pointerId: 1, pointerType: 'touch' });
    });
    expect(live(env)).toHaveLength(0);

    down(row, 100, 650, 'touch');
    await act(() => new Promise((r) => setTimeout(r, 400)));
    move(300, y(10 * 60), 'touch');
    expect(screen.getByTestId('drag-ghost').textContent).toBe('10:00–11:00');
    act(() => {
      fireEvent.pointerUp(window, { clientX: 300, clientY: y(10 * 60), pointerId: 1, pointerType: 'touch' });
    });
    expect(live(env)[0]).toMatchObject({ startAt: iso('2026-11-16T09:00:00Z'), endAt: iso('2026-11-16T10:00:00Z') });
  });
});

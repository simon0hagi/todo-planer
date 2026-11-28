/** @vitest-environment jsdom */
/**
 * W21 in der Planer-Ablage und in der Seitenleiste: Ring als Erledigt-Knopf (mit Rückgängig, startet
 * kein Ziehen), Ordner-Symbol statt Farbpunkt.
 */
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { project, task } from './logic/fixtures';
import { setupPlanner } from './testSupport';

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const tray = () => screen.getByRole('region', { name: /^Einplanen/ });

describe('Planer-Ablage (W21)', () => {
  it('the ring completes the task the same way as in lists, with undo', async () => {
    const { env, user } = setupPlanner([task('a', { title: 'Steuer', priority: 1 })]);
    const ring = within(tray()).getByRole('button', { name: 'Erledigen: Steuer' });
    expect(ring.querySelector('[data-priority-ring]')).not.toBeNull();
    await user.click(ring);
    expect(env.repository.getSnapshot().tasks.find((t) => t.id === 'a')?.completedAt).not.toBeNull();
    expect(await screen.findByText('Erledigt')).toBeTruthy();
    expect(within(tray()).queryByRole('button', { name: 'Erledigen: Steuer' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Rückgängig' }));
    expect(env.repository.getSnapshot().tasks.find((t) => t.id === 'a')?.completedAt).toBeNull();
  });

  it('pressing the ring does not start a drag', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      left: 0, top: 100, right: 720, bottom: 600, width: 720, height: 500, x: 0, y: 100, toJSON: () => ({}),
    } as DOMRect);
    setupPlanner([task('a', { title: 'Steuer' })]);
    const ring = within(tray()).getByRole('button', { name: 'Erledigen: Steuer' });
    fireEvent.pointerDown(ring, { clientX: 100, clientY: 650, pointerId: 1, pointerType: 'mouse', button: 0, isPrimary: true });
    act(() => {
      fireEvent.pointerMove(window, { clientX: 300, clientY: 300, pointerId: 1, pointerType: 'mouse' });
    });
    expect(screen.queryByTestId('drag-chip')).toBeNull();
    expect(screen.queryByTestId('drag-ghost')).toBeNull();
    act(() => {
      fireEvent.pointerUp(window, { clientX: 300, clientY: 300, pointerId: 1, pointerType: 'mouse' });
    });
  });

  it('pressing the grip still starts a drag', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      left: 0, top: 100, right: 720, bottom: 600, width: 720, height: 500, x: 0, y: 100, toJSON: () => ({}),
    } as DOMRect);
    setupPlanner([task('a', { title: 'Steuer' })]);
    const grip = tray().querySelector('[data-candidate-id="a"] [data-tray-grip]') as HTMLElement;
    fireEvent.pointerDown(grip, { clientX: 100, clientY: 650, pointerId: 1, pointerType: 'mouse', button: 0, isPrimary: true });
    act(() => {
      fireEvent.pointerMove(window, { clientX: 110, clientY: 640, pointerId: 1, pointerType: 'mouse' });
    });
    expect(screen.getByTestId('drag-chip').textContent).toBe('Steuer');
    act(() => {
      fireEvent.keyDown(window, { key: 'Escape' });
    });
  });

  it('folder groups show the folder icon in the project colour instead of a dot', () => {
    setupPlanner([project('P'), task('a', { title: 'Steuer', projectId: 'P' })]);
    const header = within(tray()).getByRole('button', { name: /^P, 1 Aufgabe/ });
    const icon = header.querySelector('[data-folder-icon]') as SVGElement | null;
    expect(icon).not.toBeNull();
    expect(icon?.getAttribute('style')).toContain('var(--c-teal)');
    expect(header.querySelector('.rounded-full')).toBeNull();
  });
});

describe('Seitenleiste (W21)', () => {
  it('projects show the folder icon, labels keep their symbol', () => {
    setupPlanner([project('Uni')]);
    const nav = screen.getAllByRole('navigation', { name: 'Hauptnavigation' })[0] as HTMLElement;
    const link = within(nav).getByRole('link', { name: /^Uni/ });
    expect(link.querySelector('[data-folder-icon]')).not.toBeNull();
    expect(link.querySelector('.rounded-full')).toBeNull();
  });
});

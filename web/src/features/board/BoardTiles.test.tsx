/** @vitest-environment jsdom */
/**
 * Board als Kacheln (W23): Spaltenzahl aus der Breite, Verteilung in die kürzeste Spalte,
 * DOM-Reihenfolge = Abschnittsreihenfolge, feste Verteilung während des Ziehens.
 * jsdom misst nichts: Breite des Boards 912 px (drei Spalten zu 296 px), Höhe einer Kachel
 * 60 px plus 50 px je Karte plus `extra[Schlüssel]`.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Project, Section } from '../../core';
import { App } from '../../app/App';
import { createMemoryEnvironment } from '../../app/data/memoryEnvironment';
import { T0, task } from '../planner/logic/fixtures';
import { mockWide } from '../planner/testSupport';
import { placeTiles, targetAt, tileColumnCount } from './logic';

describe('tileColumnCount', () => {
  it('n = max(1, ⌊(B + 12) / 300⌋)', () => {
    expect(tileColumnCount(0)).toBe(1);
    expect(tileColumnCount(287)).toBe(1);
    expect(tileColumnCount(588)).toBe(2);
    expect(tileColumnCount(587)).toBe(1);
    expect(tileColumnCount(888)).toBe(3);
    expect(tileColumnCount(1400)).toBe(4);
    expect(tileColumnCount(Number.NaN)).toBe(1);
  });
});

describe('placeTiles', () => {
  it('puts each tile into the currently shortest column, ties go left', () => {
    const { placements, height } = placeTiles([300, 100, 150, 50, 50], 3, 12);
    expect(placements.map((p) => p.column)).toEqual([0, 1, 2, 1, 2]);
    expect(placements.map((p) => p.top)).toEqual([0, 0, 0, 112, 162]);
    expect(height).toBe(300);
  });

  it('all equal: left to right, then again from the left', () => {
    expect(placeTiles([10, 10, 10, 10], 3, 12).placements.map((p) => p.column)).toEqual([0, 1, 2, 0]);
  });

  it('one column stacks everything', () => {
    const r = placeTiles([10, 20, 30], 1, 12);
    expect(r.placements).toEqual([
      { column: 0, top: 0 },
      { column: 0, top: 22 },
      { column: 0, top: 54 },
    ]);
    expect(r.height).toBe(84);
  });

  it('a fixed assignment keeps the columns even if heights change; tops follow the heights', () => {
    const fixed = placeTiles([300, 100, 150, 50], 3, 12).placements.map((p) => p.column);
    const r = placeTiles([300, 500, 150, 50], 3, 12, fixed);
    expect(r.placements.map((p) => p.column)).toEqual([0, 1, 2, 1]);
    expect(r.placements[3]?.top).toBe(512);
    // Ohne feste Zuordnung käme die letzte Kachel in die jetzt kürzeste Spalte 2.
    expect(placeTiles([300, 500, 150, 50], 3, 12).placements[3]?.column).toBe(2);
  });

  it('ignores an unsuitable fixed assignment', () => {
    expect(placeTiles([10, 10], 2, 12, [0]).placements.map((p) => p.column)).toEqual([0, 1]);
    expect(placeTiles([10, 10], 2, 12, [0, 5]).placements.map((p) => p.column)).toEqual([0, 1]);
  });
});

describe('targetAt with tiles', () => {
  const rect = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom });
  it('takes the tile under the pointer, otherwise the nearest one', () => {
    const tiles = [
      { sectionId: 'A', rect: rect(0, 0, 280, 300), cards: [] },
      { sectionId: 'B', rect: rect(0, 312, 280, 400), cards: [] },
      { sectionId: 'C', rect: rect(300, 0, 580, 100), cards: [] },
    ];
    expect(targetAt(tiles, { x: 100, y: 350 }, 'x')?.sectionId).toBe('B');
    expect(targetAt(tiles, { x: 100, y: 50 }, 'x')?.sectionId).toBe('A');
    expect(targetAt(tiles, { x: 400, y: 50 }, 'x')?.sectionId).toBe('C');
    // Unter „C“ (in der Lücke rechts) liegt „C“ näher als „A“.
    expect(targetAt(tiles, { x: 450, y: 130 }, 'x')?.sectionId).toBe('C');
  });
});

// ---------------------------------------------------------------------------

const NOW = '2026-11-16T09:00:00.000Z';
const extra: Record<string, number> = {};

function project(): Project {
  return { type: 'project', id: 'P', createdAt: T0, updatedAt: T0, deleted: false, name: 'Uni', color: 'teal', sortOrder: 1024, archived: false, viewMode: 'board' };
}
function section(id: string, sortOrder: number): Section {
  return { type: 'section', id, createdAt: T0, updatedAt: T0, deleted: false, projectId: 'P', name: `Abschnitt ${id}`, sortOrder };
}

function data(): unknown[] {
  const cards = (sectionId: string, n: number) =>
    Array.from({ length: n }, (_, i) => task(`${sectionId}${i}`, { title: `${sectionId}${i}`, projectId: 'P', sectionId, sortOrder: 1024 * (i + 1) }));
  return [project(), section('A', 1024), section('B', 2048), section('C', 3072), section('D', 4096), ...cards('A', 5), ...cards('B', 1), ...cards('C', 2)];
}

function setup() {
  window.history.replaceState(null, '', '#/project/P');
  const env = createMemoryEnvironment({ clock: { now: () => Date.parse(NOW), zone: 'Europe/Berlin' }, initial: data() });
  render(<App env={env} />);
  return env;
}

const tile = (key: string) => document.querySelector(`[data-board-tile="${key}"]`) as HTMLElement;
const place = (key: string) => ({ left: tile(key).style.left, top: tile(key).style.top });

beforeEach(() => {
  localStorage.clear();
  for (const k of Object.keys(extra)) delete extra[k];
  mockWide(true);
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return this.hasAttribute('data-board-columns') ? 912 : 0;
  });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
    const key = this.dataset.boardTile;
    if (key === undefined) return 0;
    return 60 + 50 * this.querySelectorAll('[data-board-card]').length + (extra[key] ?? 0);
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Board als Kacheln (W23)', () => {
  it('distributes tiles into the shortest column; DOM order stays the section order', () => {
    setup();
    const board = screen.getByRole('region', { name: 'Board Uni' });
    expect(board.getAttribute('data-board-columns')).toBe('3');
    // Höhen A 310, B 110, C 160, D 60, „Abschnitt hinzufügen“ 60; Spalten 296 px breit, Abstand 12.
    expect(place('A')).toEqual({ left: '0px', top: '0px' });
    expect(place('B')).toEqual({ left: '308px', top: '0px' });
    expect(place('C')).toEqual({ left: '616px', top: '0px' });
    expect(place('D')).toEqual({ left: '308px', top: '122px' });
    expect(place('+')).toEqual({ left: '616px', top: '172px' });
    expect(tile('A').style.width).toBe('296px');
    expect([...board.querySelectorAll('[data-board-tile]')].map((el) => el.getAttribute('data-board-tile'))).toEqual(['A', 'B', 'C', 'D', '+']);
    // j/k und Bildschirmleser: Überschriften in Abschnittsreihenfolge.
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Abschnitt A', 'Abschnitt B', 'Abschnitt C', 'Abschnitt D']);
  });

  it('narrow: one column, tiles in full width below each other', () => {
    mockWide(false);
    setup();
    const board = screen.getByRole('region', { name: 'Board Uni' });
    expect(board.getAttribute('data-board-columns')).toBe('1');
    expect(tile('A').style.position).toBe('');
    expect(board.className).toContain('flex-col');
  });

  it('redistributes once when the drag starts, then keeps the distribution until the drop', () => {
    setup();
    const card = document.querySelector('[data-board-card="A0"]') as HTMLElement;
    fireEvent.pointerDown(card, { clientX: 50, clientY: 50, pointerId: 1, pointerType: 'mouse', button: 0, isPrimary: true });
    act(() => {
      fireEvent.pointerMove(window, { clientX: 60, clientY: 60, pointerId: 1, pointerType: 'mouse' });
    });
    // „Ohne Abschnitt“ erscheint vorn als Ablageziel; einmal neu verteilt: '-' 60, A 310, B 110, C 160, D 60.
    expect(place('-')).toEqual({ left: '0px', top: '0px' });
    expect(place('A')).toEqual({ left: '308px', top: '0px' });
    expect(place('C')).toEqual({ left: '0px', top: '72px' });
    expect(place('D')).toEqual({ left: '616px', top: '122px' });

    // Eine Kachel wird höher (z. B. Einfügemarke): die Spalten bleiben, nur die Lage folgt.
    extra['-'] = 200;
    act(() => {
      fireEvent.pointerMove(window, { clientX: 70, clientY: 70, pointerId: 1, pointerType: 'mouse' });
    });
    expect(place('C')).toEqual({ left: '0px', top: '272px' });
    expect(place('D')).toEqual({ left: '616px', top: '122px' });

    // Nach dem Ende wird neu verteilt.
    act(() => {
      fireEvent.keyDown(window, { key: 'Escape' });
    });
    delete extra['-'];
    act(() => {
      fireEvent.pointerMove(window, { clientX: 70, clientY: 70, pointerId: 1, pointerType: 'mouse' });
    });
    expect(document.querySelector('[data-board-tile="-"]')).toBeNull();
    expect(place('C')).toEqual({ left: '616px', top: '0px' });
  });
});

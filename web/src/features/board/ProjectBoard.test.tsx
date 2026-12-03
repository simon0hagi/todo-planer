/** @vitest-environment jsdom */
/**
 * Board-Ansicht im Projekt: Umschalter, Karten, Menü ohne Ziehen, Ziehen mit Maus und Touch,
 * Rückgängig, archivierte Projekte. jsdom misst nichts; die Lage der Spalten und Karten wird
 * hier nachgebildet: Spalte i bei x = 300·i … 300·i + 280, Karte k bei y = 100 + 60·k (50 hoch).
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Label, Project, Section, Task } from '../../core';
import { App } from '../../app/App';
import { createMemoryEnvironment } from '../../app/data/memoryEnvironment';
import { T0, task } from '../planner/logic/fixtures';

const NOW = '2026-11-16T09:00:00.000Z';

function project(patch: Partial<Project> = {}): Project {
  return { type: 'project', id: 'P', createdAt: T0, updatedAt: T0, deleted: false, name: 'Umzug', color: 'teal', sortOrder: 1024, archived: false, viewMode: 'board', ...patch };
}
function section(id: string, name: string, sortOrder: number): Section {
  return { type: 'section', id, createdAt: T0, updatedAt: T0, deleted: false, projectId: 'P', name, sortOrder };
}
const label: Label = { type: 'label', id: 'L', createdAt: T0, updatedAt: T0, deleted: false, name: 'Wichtig', color: 'red' };

function data(p: Partial<Project> = {}): unknown[] {
  return [
    project(p),
    section('A', 'Offen', 1024),
    section('B', 'In Arbeit', 2048),
    label,
    task('a1', { title: 'Kisten', projectId: 'P', sectionId: 'A', sortOrder: 1024, priority: 1, deadlineDate: '2026-11-20', labelIds: ['L'] }),
    task('a2', { title: 'Strom', projectId: 'P', sectionId: 'A', sortOrder: 2048 }),
    task('b1', { title: 'Malern', projectId: 'P', sectionId: 'B', sortOrder: 1024 }),
    task('s1', { title: 'Farbe', projectId: 'P', sectionId: 'A', parentId: 'a1', sortOrder: 1, completedAt: T0 }),
    task('s2', { title: 'Rolle', projectId: 'P', sectionId: 'A', parentId: 'a1', sortOrder: 2 }),
  ];
}

function setup(initial: unknown[] = data()) {
  window.history.replaceState(null, '', '#/project/P');
  const env = createMemoryEnvironment({ clock: { now: () => Date.parse(NOW), zone: 'Europe/Berlin' }, initial });
  const user = userEvent.setup();
  render(<App env={env} />);
  return { env, user };
}

type Env = ReturnType<typeof setup>['env'];
const stored = (env: Env, id: string): Task => env.repository.getSnapshot().tasks.find((t) => t.id === id) as Task;
const column = (name: string) => screen.getByRole('list', { name: `Aufgaben in ${name}` });
const titles = (name: string) =>
  within(column(name))
    .queryAllByRole('listitem')
    .map((li) => li.getAttribute('data-board-card'))
    .filter((id) => id !== null);

function mockLayout() {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const r = (left: number, top: number, right: number, bottom: number) =>
      ({ left, top, right, bottom, width: right - left, height: bottom - top, x: left, y: top, toJSON: () => ({}) }) as DOMRect;
    const cols = [...document.querySelectorAll('[data-board-column]')];
    if (this.hasAttribute('data-board-column')) {
      const i = cols.indexOf(this);
      return r(300 * i, 0, 300 * i + 280, 700);
    }
    if (this.hasAttribute('data-board-card')) {
      const col = this.closest('[data-board-column]') as Element;
      const i = cols.indexOf(col);
      const k = [...col.querySelectorAll('[data-board-card]')].indexOf(this);
      return r(300 * i, 100 + 60 * k, 300 * i + 280, 150 + 60 * k);
    }
    if (this.getAttribute('role') === 'region') return r(0, 0, 1000, 700);
    return r(0, 0, 0, 0);
  });
}

function down(el: Element, x: number, y: number, pointerType = 'mouse') {
  fireEvent.pointerDown(el, { clientX: x, clientY: y, pointerId: 1, pointerType, button: 0, isPrimary: true });
}
function move(x: number, y: number, pointerType = 'mouse') {
  act(() => {
    fireEvent.pointerMove(window, { clientX: x, clientY: y, pointerId: 1, pointerType });
  });
}
function up(el: Element, x: number, y: number, pointerType = 'mouse') {
  act(() => {
    fireEvent.pointerUp(window, { clientX: x, clientY: y, pointerId: 1, pointerType });
  });
  fireEvent.click(el);
}
const card = (id: string) => document.querySelector(`[data-board-card="${id}"]`) as HTMLElement;

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('Board anzeigen', () => {
  it('switches between list and board and stores the choice in the project', async () => {
    const { env, user } = setup(data({ viewMode: 'list' }));
    expect(screen.getByRole('button', { name: 'Liste', pressed: true })).toBeTruthy();
    expect(screen.getByLabelText('Sortierung')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Board' }));
    expect(env.repository.getSnapshot().projects[0]?.viewMode).toBe('board');
    expect(screen.getByRole('region', { name: 'Board Umzug' })).toBeTruthy();
    expect(screen.queryByLabelText('Sortierung')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Liste' }));
    expect(env.repository.getSnapshot().projects[0]?.viewMode).toBe('list');
  });

  it('shows columns with name and count; „Ohne Abschnitt“ only when it has tasks', async () => {
    const { env } = setup();
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(['Offen', 'In Arbeit']);
    expect(titles('Offen')).toEqual(['a1', 'a2']);
    expect(titles('In Arbeit')).toEqual(['b1']);
    await act(() => env.repository.write([task('u', { title: 'Lose', projectId: 'P', sortOrder: 1 })]));
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Ohne Abschnitt', 'Offen', 'In Arbeit']);
  });

  it('cards show priority, deadline, labels and subtasks; tapping opens the editor, the circle completes', async () => {
    const { env, user } = setup();
    const kisten = within(card('a1'));
    expect(kisten.getByText('P1')).toBeTruthy();
    expect(kisten.getByText('Freitag')).toBeTruthy();
    expect(kisten.getByText('Wichtig')).toBeTruthy();
    expect(kisten.getByText('1/2')).toBeTruthy();
    await user.click(kisten.getByRole('button', { name: /^Kisten, Priorität 1, Platz 1 von 2 in Offen/ }));
    expect(window.location.hash).toContain('edit=a1');
    window.history.replaceState(null, '', '#/project/P');
    await user.click(within(card('a2')).getByRole('button', { name: 'Erledigen: Strom' }));
    expect(stored(env, 'a2').completedAt).not.toBeNull();
    expect(titles('Offen')).toEqual(['a1']);
  });

  it('adds a task with the column’s section prefilled', async () => {
    const { user } = setup();
    const buttons = screen.getAllByRole('button', { name: /^Aufgabe hinzufügen\s*in In Arbeit$/ });
    expect(buttons).toHaveLength(1);
    await user.click(buttons[0] as HTMLElement);
    expect(window.location.hash).toContain('edit=new');
    expect(window.location.hash).toContain('section=B');
  });
});

describe('Verschieben ohne Ziehen', () => {
  it('moves down within the column from the card menu, with undo', async () => {
    const { env, user } = setup();
    await user.click(within(card('a1')).getByRole('button', { name: 'Aktionen für Kisten' }));
    await user.click(screen.getByRole('menuitem', { name: 'Nach unten' }));
    expect(titles('Offen')).toEqual(['a2', 'a1']);
    expect(screen.getByRole('status').textContent).toContain('Verschoben, Platz 2 von 2');
    await user.click(screen.getByRole('button', { name: 'Rückgängig' }));
    expect(titles('Offen')).toEqual(['a1', 'a2']);
    expect(stored(env, 'a1').sortOrder).toBe(1024);
  });

  it('„Verschieben nach …“ puts the card at the end of the chosen section; subtasks follow', async () => {
    const { env, user } = setup();
    await user.click(within(card('a1')).getByRole('button', { name: 'Aktionen für Kisten' }));
    await user.click(screen.getByRole('menuitem', { name: 'Verschieben nach …' }));
    const dialog = screen.getByRole('dialog', { name: 'Verschieben nach …' });
    expect((within(dialog).getByRole('button', { name: /Offen/ }) as HTMLButtonElement).disabled).toBe(true);
    // Auch „Ohne Abschnitt“ ist wählbar, obwohl die Spalte gerade nicht zu sehen ist.
    expect(within(dialog).getByRole('button', { name: /Ohne Abschnitt/ })).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: /In Arbeit/ }));
    expect(titles('In Arbeit')).toEqual(['b1', 'a1']);
    expect(stored(env, 'a1')).toMatchObject({ sectionId: 'B', sortOrder: 2048 });
    expect(stored(env, 's1').sectionId).toBe('B');
    expect(stored(env, 's2').sectionId).toBe('B');
    expect(screen.getByRole('status').textContent).toContain('Verschoben nach „In Arbeit“, Platz 2 von 2');
    await user.click(screen.getByRole('button', { name: 'Rückgängig' }));
    expect(stored(env, 'a1').sectionId).toBe('A');
    expect(stored(env, 's2').sectionId).toBe('A');
  });

  it('section menu: „Nach vorne“ / „Nach hinten“ (AP32) move the section', async () => {
    const { env, user } = setup();
    await user.click(screen.getByRole('button', { name: 'Aktionen für Abschnitt Offen' }));
    const items = screen.getAllByRole('menuitem').map((m) => m.textContent);
    expect(items).toContain('Nach vorne');
    expect(items).toContain('Nach hinten');
    expect(items.some((s) => /links|rechts/.test(s ?? ''))).toBe(false);
    expect((screen.getByRole('menuitem', { name: 'Nach vorne' }) as HTMLButtonElement).disabled).toBe(true);
    await user.click(screen.getByRole('menuitem', { name: 'Nach hinten' }));
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['In Arbeit', 'Offen']);
    const order = [...env.repository.getSnapshot().sections].sort((a, b) => a.sortOrder - b.sortOrder).map((s) => s.id);
    expect(order).toEqual(['B', 'A']);
  });
});

describe('Ziehen', () => {
  it('drags a card with the mouse into another column at the pointer position', () => {
    mockLayout();
    const { env } = setup();
    const el = card('b1');
    down(el, 350, 120);
    move(352, 122); // unter 4 px: noch kein Ziehen
    expect(document.querySelector('[data-testid="drop-marker"]')).toBeNull();
    move(100, 140);
    // Angehoben: „Ohne Abschnitt“ erscheint als Ablage vorn, die Spalten rücken nach rechts.
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Ohne Abschnitt', 'Offen', 'In Arbeit']);
    move(400, 140); // Spalte „Offen“ (jetzt die zweite), zwischen a1 und a2
    expect(within(column('Offen')).getByTestId('drop-marker')).toBeTruthy();
    up(el, 400, 140);
    expect(stored(env, 'b1')).toMatchObject({ sectionId: 'A', sortOrder: 1536 });
    expect(titles('Offen')).toEqual(['a1', 'b1', 'a2']);
    // Der Klick nach dem Loslassen öffnet keinen Editor.
    expect(window.location.hash).not.toContain('edit=');
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(2);
  });

  it('Escape cancels a drag', () => {
    mockLayout();
    const { env } = setup();
    const el = card('a2');
    down(el, 50, 170);
    move(400, 140);
    act(() => {
      fireEvent.keyDown(window, { key: 'Escape' });
    });
    expect(stored(env, 'a2').sectionId).toBe('A');
    expect(document.querySelector('[data-testid="drop-marker"]')).toBeNull();
  });

  it('touch needs a long press; moving earlier scrolls instead', () => {
    vi.useFakeTimers();
    mockLayout();
    const { env } = setup();
    const el = card('a1');
    down(el, 50, 120, 'touch');
    move(50, 160, 'touch'); // vor dem langen Drücken: kein Ziehen
    act(() => {
      vi.advanceTimersByTime(500);
    });
    up(el, 650, 120, 'touch');
    expect(stored(env, 'a1').sectionId).toBe('A');

    down(card('a1'), 50, 120, 'touch');
    act(() => {
      vi.advanceTimersByTime(400);
    });
    move(650, 300, 'touch'); // „In Arbeit“ ist jetzt die dritte Spalte (x 600–880), unter b1
    up(card('a1'), 650, 300, 'touch');
    expect(stored(env, 'a1')).toMatchObject({ sectionId: 'B', sortOrder: 2048 });
    expect(stored(env, 's2').sectionId).toBe('B');
  });
});

describe('Archiviertes Projekt', () => {
  it('is read only: no adding, no moving, no completing; tapping still opens the editor', async () => {
    mockLayout();
    const { env, user } = setup(data({ archived: true }));
    expect(screen.queryByRole('button', { name: /Aufgabe hinzufügen in/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Abschnitt hinzufügen' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Erledigen: Kisten' })).toBeNull();
    down(card('b1'), 350, 120);
    move(100, 140);
    up(card('b1'), 100, 140);
    expect(stored(env, 'b1').sectionId).toBe('B');
    await user.click(within(card('a1')).getByRole('button', { name: 'Aktionen für Kisten' }));
    expect(screen.getAllByRole('menuitem').map((m) => m.textContent)).toEqual(['Bearbeiten']);
  });
});

describe('Farben (AP22b)', () => {
  it('shows priority and label colors only on symbols, never as text color', () => {
    setup();
    const chip = card('a1').querySelector('[data-priority-chip]') as HTMLElement;
    expect(chip.textContent).toBe('P1');
    expect(chip.style.color).toBe('');
    const colored = [...document.querySelectorAll<HTMLElement>('[style]')].filter((el) => /var\(--(prio|c)-/.test(el.style.color));
    expect(colored.length).toBeGreaterThan(0);
    for (const el of colored) expect(el.textContent?.trim()).toBe('');
  });
});

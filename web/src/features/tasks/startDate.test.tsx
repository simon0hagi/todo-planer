/** @vitest-environment jsdom */
/**
 * „Sichtbar ab“ (W5, AP25): Editor-Feld mit Prüfung gegen die Deadline; vor dem Start fehlt die
 * Aufgabe in Heute, Eingang, Label, Planer-Ablage und Zählern und erscheint im Projekt (Liste, Board)
 * und in der Suche blass mit „ab …“.
 */
import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Label, Recurrence, Task } from '../../core';
import { block, project, T0, task } from '../planner/logic/fixtures';
import { go, mockWide, setupPlanner } from '../planner/testSupport';

// Uhr der Planer-Tests: Montag, 2026-11-16, 10:00 in Berlin.
const label: Label = { type: 'label', id: 'L', createdAt: T0, updatedAt: T0, deleted: false, name: 'Haus', color: 'teal' };
const weekly: Recurrence = { freq: 'weekly', interval: 1, weekdays: [], monthDay: null, basis: 'deadline' };

function data(): unknown[] {
  return [
    { ...project('P'), name: 'Uni' },
    label,
    // startet Mittwoch, Deadline Donnerstag, wöchentlich
    task('fut', { title: 'Wochenbericht', projectId: 'P', labelIds: ['L'], deadlineDate: '2026-11-19', startDate: '2026-11-18', recurrence: weekly, sortOrder: 1 }),
    // startet morgen, hat aber heute einen Zeitblock (Raster ja, Heute nein)
    task('blk', { title: 'Lesen', startDate: '2026-11-17', sortOrder: 2 }),
    block('b1', '2026-11-16T12:00:00Z', '2026-11-16T13:00:00Z', 'blk'),
    // startet heute
    task('now', { title: 'Abgabe', projectId: 'P', labelIds: ['L'], deadlineDate: '2026-11-16', startDate: '2026-11-16', sortOrder: 3 }),
    task('inb', { title: 'Briefe', sortOrder: 4 }),
    task('sub', { title: 'Folien', projectId: 'P', parentId: 'now', sortOrder: 5 }),
  ];
}

function setup(path: string) {
  const s = setupPlanner(data());
  go(path);
  return s;
}

const stored = (env: ReturnType<typeof setupPlanner>['env'], id: string): Task | undefined =>
  env.repository.getSnapshot().tasks.find((t) => t.id === id);
const rowOf = (title: string) => screen.getByRole('button', { name: new RegExp(`^${title},`) }).closest('[data-task-id]') as HTMLElement;

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Sichtbar ab – Ansichten', () => {
  it('Heute zeigt nur gestartete Aufgaben, auch ohne die eingeplante künftige', async () => {
    setup('/today');
    await screen.findByRole('heading', { level: 1, name: 'Heute' });
    expect(screen.getByText('Abgabe')).toBeTruthy();
    expect(screen.queryByText('Lesen')).toBeNull();
    expect(screen.queryByText('Wochenbericht')).toBeNull();
  });

  it('Eingang und Zähler lassen nicht gestartete Aufgaben weg', async () => {
    setup('/inbox');
    await screen.findByRole('heading', { level: 1, name: 'Eingang' });
    expect(screen.getByText('Briefe')).toBeTruthy();
    expect(screen.queryByText('Lesen')).toBeNull();
    const sidebar = screen.getAllByRole('navigation', { name: 'Hauptnavigation' })[0] as HTMLElement;
    expect(within(sidebar).getByRole('link', { name: /^Eingang/ }).textContent).toBe('Eingang1 Aufgaben');
    expect(within(sidebar).getByRole('link', { name: /^Heute/ }).textContent).toBe('Heute1 Aufgaben');
  });

  it('Label-Ansicht lässt nicht gestartete Aufgaben weg', async () => {
    setup('/label/L');
    await screen.findByRole('heading', { level: 1, name: 'Haus' });
    expect(screen.getByText('Abgabe')).toBeTruthy();
    expect(screen.queryByText('Wochenbericht')).toBeNull();
  });

  it('Projektliste zeigt die künftige Aufgabe blass mit „ab …“', async () => {
    setup('/project/P');
    await screen.findByRole('heading', { level: 1, name: 'Uni' });
    const row = rowOf('Wochenbericht');
    expect(row.hasAttribute('data-task-not-started')).toBe(true);
    expect(row.className).toContain('opacity-60');
    expect(within(row).getByText('ab Mittwoch')).toBeTruthy();
    expect(within(row).getByText('Sichtbar ab Mittwoch, 18. November')).toBeTruthy();
    // nicht durchgestrichen, Abhaken bleibt möglich
    expect(within(row).getByText('Wochenbericht').className).not.toContain('line-through');
    expect(within(row).getByRole('button', { name: 'Erledigen: Wochenbericht' })).toBeTruthy();
    const started = rowOf('Abgabe');
    expect(started.hasAttribute('data-task-not-started')).toBe(false);
    expect(within(started).queryByText(/^ab /)).toBeNull();
  });

  it('Board zeigt die künftige Aufgabe blass mit „ab …“', async () => {
    setupPlanner([...data().map((r) => (r as { id: string }).id === 'P' ? { ...project('P'), name: 'Uni', viewMode: 'board' } : r)]);
    go('/project/P');
    await screen.findByRole('heading', { level: 1, name: 'Uni' });
    const card = document.querySelector('[data-board-card="fut"]') as HTMLElement;
    expect(card.hasAttribute('data-task-not-started')).toBe(true);
    expect(card.className).toContain('opacity-60');
    expect(within(card).getByText('ab Mittwoch')).toBeTruthy();
    const other = document.querySelector('[data-board-card="now"]') as HTMLElement;
    expect(other.hasAttribute('data-task-not-started')).toBe(false);
  });

  it('Suche findet die künftige Aufgabe blass mit „ab …“', async () => {
    const { user } = setup('/search');
    await user.type(await screen.findByLabelText('Aufgaben durchsuchen'), 'Lesen');
    const row = rowOf('Lesen');
    expect(row.hasAttribute('data-task-not-started')).toBe(true);
    expect(within(row).getByText('ab Morgen')).toBeTruthy();
  });

  it('Planer-Ablage lässt nicht gestartete Aufgaben weg, der Block bleibt im Raster', async () => {
    mockWide(true);
    setupPlanner(data());
    expect(await screen.findByRole('button', { name: /^Einplanen: Abgabe/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Einplanen: Briefe/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Einplanen: Lesen/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Einplanen: Wochenbericht/ })).toBeNull();
    expect(screen.getByRole('button', { name: /^Lesen\. Priorität/ })).toBeTruthy();
  });
});

describe('Sichtbar ab – Editor', () => {
  it('speichert und entfernt startDate', async () => {
    const { env, user } = setup('/inbox?edit=inb');
    const dialog = await screen.findByRole('dialog', { name: 'Aufgabe bearbeiten' });
    const group = within(dialog).getByRole('group', { name: 'Sichtbar ab' });
    await user.click(within(group).getByRole('button', { name: 'Morgen' }));
    expect(within(group).getByText('Ab Morgen')).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: 'Speichern' }));
    expect(stored(env, 'inb')?.startDate).toBe('2026-11-17');
    // Nach dem Speichern fehlt sie im Eingang.
    expect(screen.queryByText('Briefe')).toBeNull();

    go('/project/P?edit=fut');
    const again = await screen.findByRole('dialog', { name: 'Aufgabe bearbeiten' });
    const g2 = within(again).getByRole('group', { name: 'Sichtbar ab' });
    expect((within(g2).getByLabelText('Datum wählen') as HTMLInputElement).value).toBe('2026-11-18');
    expect(within(g2).getByText('Rückt bei jeder Wiederholung mit')).toBeTruthy();
    await user.click(within(g2).getByRole('button', { name: 'Entfernen' }));
    expect(within(g2).getByText('Ohne Datum sofort sichtbar.')).toBeTruthy();
    await user.click(within(again).getByRole('button', { name: 'Speichern' }));
    expect(stored(env, 'fut')?.startDate).toBeNull();
  });

  it('sperrt das Speichern, wenn der Start nach der Deadline liegt', async () => {
    const { env, user } = setup('/project/P?edit=now');
    const dialog = await screen.findByRole('dialog', { name: 'Aufgabe bearbeiten' });
    const group = within(dialog).getByRole('group', { name: 'Sichtbar ab' });
    await user.click(within(group).getByRole('button', { name: 'Morgen' }));
    expect(within(group).getByText('Liegt nach der Deadline')).toBeTruthy();
    const save = within(dialog).getByRole('button', { name: 'Speichern' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    await user.click(save);
    expect(stored(env, 'now')?.startDate).toBe('2026-11-16');

    // Deadline entfernen: der Start bleibt, Speichern geht wieder.
    const deadline = within(dialog).getByRole('group', { name: 'Deadline' });
    await user.click(within(deadline).getByRole('button', { name: 'Keine' }));
    expect(within(group).queryByText('Liegt nach der Deadline')).toBeNull();
    expect(save.disabled).toBe(false);
    await user.click(save);
    expect(stored(env, 'now')).toMatchObject({ deadlineDate: null, startDate: '2026-11-17' });
  });

  it('Unteraufgaben haben kein eigenes Feld', async () => {
    const { env, user } = setup('/project/P?edit=sub');
    const dialog = await screen.findByRole('dialog', { name: 'Unteraufgabe bearbeiten' });
    expect(within(dialog).queryByRole('group', { name: 'Sichtbar ab' })).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Speichern' }));
    expect(stored(env, 'sub')?.startDate).toBeNull();
  });

  it('neue Aufgabe mit Start in der Zukunft', async () => {
    const { env, user } = setup('/inbox?edit=new');
    const dialog = await screen.findByRole('dialog', { name: 'Neue Aufgabe' });
    await user.type(within(dialog).getByLabelText('Titel'), 'Müll');
    const group = within(dialog).getByRole('group', { name: 'Sichtbar ab' });
    await user.type(within(group).getByLabelText('Datum wählen'), '2026-11-30');
    await user.click(within(dialog).getByRole('button', { name: 'Anlegen' }));
    const created = env.repository.getSnapshot().tasks.find((t) => t.title === 'Müll');
    expect(created?.startDate).toBe('2026-11-30');
  });
});

/** @vitest-environment jsdom */
/** Tastenkürzel, Befehlspalette, Kürzel-Übersicht und die Einstellung – durch die ganze App. */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Filter, Label, Project, Section, Task } from '../../core';
import { T0, task } from '../../features/planner/logic/fixtures';
import { App } from '../App';
import { createMemoryEnvironment } from '../data/memoryEnvironment';

const NOW = '2026-11-16T09:00:00.000Z'; // Montag

function project(patch: Partial<Project> = {}): Project {
  return { type: 'project', id: 'P', createdAt: T0, updatedAt: T0, deleted: false, name: 'Umzug', color: 'teal', sortOrder: 1024, archived: false, viewMode: 'list', ...patch };
}
const label: Label = { type: 'label', id: 'L', createdAt: T0, updatedAt: T0, deleted: false, name: 'Zuhause', color: 'blue' };
const filter: Filter = {
  type: 'filter',
  id: 'F',
  createdAt: T0,
  updatedAt: T0,
  deleted: false,
  name: 'Dringend',
  color: 'red',
  sortOrder: 1024,
  criteria: { priorities: [1], projectIds: [], labelIds: [], deadline: 'any', includeDone: false },
} as unknown as Filter;
const sections: Section[] = [
  { type: 'section', id: 'A', createdAt: T0, updatedAt: T0, deleted: false, projectId: 'P', name: 'Offen', sortOrder: 1024 },
  { type: 'section', id: 'B', createdAt: T0, updatedAt: T0, deleted: false, projectId: 'P', name: 'Läuft', sortOrder: 2048 },
];

function data(p: Partial<Project> = {}): unknown[] {
  return [
    project(p),
    ...sections,
    label,
    filter,
    task('a1', { title: 'Kisten', projectId: 'P', sectionId: 'A', sortOrder: 1024 }),
    task('a2', { title: 'Strom', projectId: 'P', sectionId: 'A', sortOrder: 2048 }),
    task('b1', { title: 'Malern', projectId: 'P', sectionId: 'B', sortOrder: 1024 }),
    task('t1', { title: 'Steuer', deadlineDate: '2026-11-16', sortOrder: 1024 }),
    task('t2', { title: 'Zahnarzt', deadlineDate: '2026-11-16', sortOrder: 2048 }),
  ];
}

function setup(hash = '/today', initial: unknown[] = data()) {
  window.history.replaceState(null, '', `#${hash}`);
  const env = createMemoryEnvironment({ clock: { now: () => Date.parse(NOW), zone: 'Europe/Berlin' }, initial });
  const user = userEvent.setup();
  render(<App env={env} />);
  return { env, user };
}
const stored = (env: ReturnType<typeof setup>['env'], id: string): Task => env.repository.getSnapshot().tasks.find((t) => t.id === id) as Task;
const focusedText = () => document.activeElement?.textContent ?? '';
const hash = () => window.location.hash;
const palette = () => screen.getByRole('dialog', { name: 'Befehlspalette' });
const box = (name: RegExp | string = /./) => within(palette()).getByRole('combobox', { name });

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Gehe zu: g dann …', () => {
  it.each([
    ['h', '#/today'],
    ['e', '#/inbox'],
    ['d', '#/upcoming'],
    ['p', '#/planner'],
    ['s', '#/search'],
    ['f', '#/filters'],
    ['l', '#/labels'],
    ['o', '#/projects'],
  ])('g %s öffnet %s', async (second, target) => {
    const { user } = setup('/settings');
    await user.keyboard(`g${second}`);
    expect(hash()).toBe(target);
  });

  it('läuft nach 1,5 s ab und bricht bei anderer Taste ab', () => {
    vi.useFakeTimers();
    setup('/inbox');
    fireEvent.keyDown(document.body, { key: 'g' });
    act(() => {
      vi.advanceTimersByTime(1600);
    });
    fireEvent.keyDown(document.body, { key: 'h' });
    expect(hash()).toBe('#/inbox');
    fireEvent.keyDown(document.body, { key: 'g' });
    fireEvent.keyDown(document.body, { key: 'x' });
    fireEvent.keyDown(document.body, { key: 'h' });
    expect(hash()).toBe('#/inbox');
    fireEvent.keyDown(document.body, { key: 'g' });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    fireEvent.keyDown(document.body, { key: 'h' });
    expect(hash()).toBe('#/today');
  });
});

describe('Neue Aufgabe: q und n', () => {
  it('q auf einer Projektseite legt die Aufgabe im Projekt an', async () => {
    const { user } = setup('/project/P');
    await user.keyboard('q');
    expect(hash()).toContain('edit=new');
    expect(hash()).toContain('project=P');
    const dialog = await screen.findByRole('dialog', { name: 'Neue Aufgabe' });
    expect(document.activeElement).toBe(within(dialog).getByLabelText('Titel'));
  });

  it('n in „Heute“ setzt die Deadline auf heute, in Label und Filter deren Vorgaben', async () => {
    const { user } = setup('/today');
    await user.keyboard('n');
    expect(hash()).toContain('date=2026-11-16');
    await user.keyboard('{Escape}');
    await act(async () => {
      window.location.hash = '#/label/L';
    });
    await user.keyboard('q');
    expect(hash()).toContain('label=L');
    await user.keyboard('{Escape}');
    await act(async () => {
      window.location.hash = '#/filter/F';
    });
    await user.keyboard('q');
    expect(hash()).toContain('priority=1');
  });

  it('q im Eingang hat keine Vorgaben', async () => {
    const { user } = setup('/inbox');
    await user.keyboard('q');
    expect(hash()).toBe('#/inbox?edit=new');
  });

  it('q im archivierten Projekt öffnet die Aufgabe ohne Projekt-Vorgabe', async () => {
    const { user } = setup('/project/P', data({ archived: true }));
    await user.keyboard('q');
    expect(hash()).toBe('#/project/P?edit=new');
  });
});

describe('Suche: /', () => {
  it('springt zur Suche und fokussiert das Suchfeld, ohne „/“ einzutippen', async () => {
    const { user } = setup('/today');
    await user.keyboard('/');
    expect(hash()).toBe('#/search');
    const field = screen.getByRole('searchbox', { name: 'Aufgaben durchsuchen' });
    expect(document.activeElement).toBe(field);
    expect((field as HTMLInputElement).value).toBe('');
  });

  it('fokussiert das Suchfeld auch, wenn man schon auf der Suche ist', async () => {
    const { user } = setup('/search');
    (document.activeElement as HTMLElement).blur();
    await user.keyboard('/');
    expect(document.activeElement).toBe(screen.getByRole('searchbox'));
  });
});

describe('Aufgabenzeilen: j, k, e, Enter', () => {
  it('j und k bewegen den Fokus in Lesereihenfolge über Abschnitte hinweg', async () => {
    const { user } = setup('/project/P');
    await user.keyboard('j');
    expect(focusedText()).toContain('Kisten');
    await user.keyboard('jj');
    expect(focusedText()).toContain('Malern');
    await user.keyboard('j');
    expect(focusedText()).toContain('Malern');
    await user.keyboard('kk');
    expect(focusedText()).toContain('Kisten');
    await user.keyboard('k');
    expect(focusedText()).toContain('Kisten');
  });

  it('k ohne Fokus beginnt bei der letzten Zeile', async () => {
    const { user } = setup('/project/P');
    await user.keyboard('k');
    expect(focusedText()).toContain('Malern');
  });

  it('j j e erledigt die zweite Aufgabe, Rückgängig stellt sie wieder her', async () => {
    const { env, user } = setup('/today');
    await user.keyboard('jj');
    expect(focusedText()).toContain('Zahnarzt');
    await user.keyboard('e');
    await waitFor(() => expect(stored(env, 't2').completedAt).not.toBeNull());
    expect(stored(env, 't1').completedAt).toBeNull();
    // Die Zeile verschwindet; der Fokus geht an die Nachbarzeile.
    await waitFor(() => expect(focusedText()).toContain('Steuer'));
    await user.click(await screen.findByRole('button', { name: 'Rückgängig' }));
    await waitFor(() => expect(stored(env, 't2').completedAt).toBeNull());
  });

  it('e öffnet eine erledigte Aufgabe wieder', async () => {
    const { env, user } = setup('/search', [...data(), task('d1', { title: 'Fertig', sortOrder: 4096, completedAt: T0 })]);
    await user.type(screen.getByRole('searchbox'), 'fertig');
    await user.click(screen.getByRole('checkbox', { name: 'Erledigte einbeziehen' }));
    const row = await screen.findByRole('button', { name: /^Fertig/ });
    row.focus();
    await user.keyboard('e');
    await waitFor(() => expect(stored(env, 'd1').completedAt).toBeNull());
  });

  it('Enter öffnet die fokussierte Aufgabe', async () => {
    const { user } = setup('/today');
    await user.keyboard('j');
    await user.keyboard('{Enter}');
    expect(hash()).toContain('edit=t1');
    expect(await screen.findByRole('dialog')).toBeTruthy();
  });

  it('e in einem archivierten Projekt wirkt nicht', async () => {
    const { env, user } = setup('/project/P', data({ archived: true }));
    await user.keyboard('j');
    expect(focusedText()).toContain('Kisten');
    await user.keyboard('e');
    await new Promise((r) => setTimeout(r, 80));
    expect(stored(env, 'a1').completedAt).toBeNull();
    expect(screen.queryByRole('button', { name: 'Rückgängig' })).toBeNull();
  });

  it('arbeiten im Board über die Spalten hinweg', async () => {
    const { env, user } = setup('/project/P', data({ viewMode: 'board' }));
    await user.keyboard('jjj');
    expect(focusedText()).toContain('Malern');
    await user.keyboard('e');
    await waitFor(() => expect(stored(env, 'b1').completedAt).not.toBeNull());
    // Die Karte verschwindet; der Fokus geht an die vorige Karte.
    await waitFor(() => expect(focusedText()).toContain('Strom'));
    await user.keyboard('k');
    expect(focusedText()).toContain('Kisten');
  });
});

describe('Kürzel greifen nicht in Textfeldern und Dialogen', () => {
  it('„q“ im Suchfeld wird getippt und löst nichts aus', async () => {
    const { user } = setup('/search');
    const field = screen.getByRole('searchbox');
    await user.click(field);
    await user.keyboard('qnj/?e');
    expect((field as HTMLInputElement).value).toBe('qnj/?e');
    expect(hash()).toBe('#/search');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('„q“ im Titel des Editors wird getippt', async () => {
    const { user } = setup('/inbox');
    await user.keyboard('q');
    const title = await screen.findByLabelText('Titel');
    await user.type(title, 'quark gehen');
    expect((title as HTMLInputElement).value).toBe('quark gehen');
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(hash()).toBe('#/inbox?edit=new');
  });

  it('bei offenem Dialog gelten die Kürzel nicht, auch nicht Strg+K', async () => {
    const { user } = setup('/inbox');
    await user.keyboard('q');
    await screen.findByRole('dialog', { name: 'Neue Aufgabe' });
    (document.activeElement as HTMLElement).blur();
    await user.keyboard('?');
    await user.keyboard('{Control>}k{/Control}');
    expect(screen.queryByRole('dialog', { name: 'Tastenkürzel' })).toBeNull();
    expect(screen.queryByRole('dialog', { name: 'Befehlspalette' })).toBeNull();
  });

  it('nicht bei gehaltener Taste oder mit Strg/Alt/Meta', () => {
    setup('/today');
    fireEvent.keyDown(document.body, { key: 'q', repeat: true });
    fireEvent.keyDown(document.body, { key: 'q', ctrlKey: true });
    fireEvent.keyDown(document.body, { key: 'q', altKey: true });
    fireEvent.keyDown(document.body, { key: 'q', metaKey: true });
    fireEvent.keyDown(document.body, { key: 'q', isComposing: true });
    expect(hash()).toBe('#/today');
  });

  it('Strg+K greift auch im Textfeld und lässt den Browser in Ruhe', async () => {
    const { user } = setup('/search');
    const field = screen.getByRole('searchbox');
    await user.click(field);
    const ev = new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true });
    act(() => {
      field.dispatchEvent(ev);
    });
    expect(ev.defaultPrevented).toBe(true);
    expect(palette()).toBeTruthy();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(field);
  });
});

describe('Kürzel-Übersicht: ?', () => {
  it('öffnet mit „?“ als event.key (auch Umschalt+ß), zeigt die Tabelle und gibt den Fokus zurück', async () => {
    const { user } = setup('/inbox');
    const before = screen.getAllByRole('link', { name: /^Eingang/ })[0] as HTMLElement;
    before.focus();
    fireEvent.keyDown(before, { key: '?', code: 'Minus', shiftKey: true });
    const dialog = await screen.findByRole('dialog', { name: 'Tastenkürzel' });
    const table = within(dialog).getByRole('table', { name: 'Tastenkürzel und ihre Wirkung' });
    expect(within(table).getAllByRole('row').length).toBeGreaterThan(14);
    expect(within(table).getByText('Fokussierte Aufgabe öffnen')).toBeTruthy();
    expect(within(dialog).getByRole('link', { name: /Einstellungen unter „Tastatur“/ })).toBeTruthy();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(before);
  });
});

describe('Befehlspalette', () => {
  it('Strg+K öffnet und schließt, ⌘K ebenso', async () => {
    const { user } = setup('/inbox');
    await user.keyboard('{Control>}k{/Control}');
    expect(palette()).toBeTruthy();
    await user.keyboard('{Control>}k{/Control}');
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.keyboard('{Meta>}k{/Meta}');
    expect(palette()).toBeTruthy();
  });

  it('zeigt ohne Eingabe Aktionen und Ansichten und fokussiert das Suchfeld', async () => {
    const { user } = setup('/inbox');
    await user.keyboard('{Control>}k{/Control}');
    const field = box();
    expect(document.activeElement).toBe(field);
    const options = within(palette()).getAllByRole('option');
    expect(options.map((o) => o.firstElementChild?.textContent)).toEqual([
      'Neue Aufgabe',
      'Neues Projekt',
      'Neues Label',
      'Neuer Filter',
      'Einstellungen',
      'Tastenkürzel anzeigen',
      'Heute',
      'Eingang',
      'Demnächst',
      'Planer',
      'Suche',
      'Projekte',
      'Labels',
      'Filter',
      'Erledigt',
      'Papierkorb',
    ]);
    expect(within(options[6] as HTMLElement).getByText('g h')).toBeTruthy();
    expect(field.getAttribute('aria-activedescendant')).toBe(options[0]?.id);
    expect(options[0]?.getAttribute('aria-selected')).toBe('true');
  });

  it('filtert, Projekte, Labels und Filter kommen mit der Eingabe, Wortanfang zuerst', async () => {
    const { user } = setup('/inbox');
    await user.keyboard('{Control>}k{/Control}');
    await user.keyboard('zu');
    expect(within(palette()).getAllByRole('option').map((o) => o.textContent)).toEqual(['ZuhauseLabel', 'UmzugProjekt']);
    await user.clear(box());
    await user.keyboard('u');
    // Wortanfang zuerst: „Umzug“ (Projekt) vor allem, was „u“ nur in der Mitte hat.
    const names = within(palette())
      .getAllByRole('option')
      .map((o) => o.firstElementChild?.textContent);
    expect(names.indexOf('Umzug')).toBeLessThan(names.indexOf('Neue Aufgabe'));
    expect(names.indexOf('Zuhause')).toBeGreaterThan(names.indexOf('Umzug'));
  });

  it('Pfeiltasten bewegen die Auswahl, Enter führt aus', async () => {
    const { user } = setup('/inbox');
    await user.keyboard('{Control>}k{/Control}');
    await user.keyboard('{ArrowDown}{ArrowDown}');
    const options = within(palette()).getAllByRole('option');
    expect(options[2]?.getAttribute('aria-selected')).toBe('true');
    expect(box().getAttribute('aria-activedescendant')).toBe(options[2]?.id);
    await user.keyboard('{ArrowUp}');
    expect(box().getAttribute('aria-activedescendant')).toBe(options[1]?.id);
    await user.keyboard('{ArrowUp}{ArrowUp}');
    expect(box().getAttribute('aria-activedescendant')).toBe(options[options.length - 1]?.id);
    await user.keyboard('{Enter}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(hash()).toBe('#/trash');
  });

  it('Eingabe und Enter springen zu einem Projekt', async () => {
    const { user } = setup('/inbox');
    await user.keyboard('{Control>}k{/Control}');
    await user.keyboard('umz{Enter}');
    expect(hash()).toBe('#/project/P');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('„Neue Aufgabe“ nutzt die Vorgaben der Ansicht, „Neues Projekt“ öffnet den Dialog', async () => {
    const { user } = setup('/project/P');
    await user.keyboard('{Control>}k{/Control}{Enter}');
    expect(hash()).toContain('project=P');
    await user.keyboard('{Escape}');
    await user.keyboard('{Control>}k{/Control}');
    await user.keyboard('neues pro{Enter}');
    expect(await screen.findByRole('dialog', { name: 'Neues Projekt' })).toBeTruthy();
  });

  it('„Tastenkürzel anzeigen“ öffnet die Übersicht', async () => {
    const { user } = setup('/inbox');
    await user.keyboard('{Control>}k{/Control}');
    await user.keyboard('tastenk{Enter}');
    expect(await screen.findByRole('dialog', { name: 'Tastenkürzel' })).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: 'Befehlspalette' })).toBeNull();
  });

  it('zeigt „Nichts gefunden“, Enter tut dann nichts', async () => {
    const { user } = setup('/inbox');
    await user.keyboard('{Control>}k{/Control}');
    await user.keyboard('xyzzy');
    expect(within(palette()).getByText('Nichts gefunden')).toBeTruthy();
    expect(within(palette()).queryByRole('option')).toBeNull();
    expect(box().getAttribute('aria-activedescendant')).toBeNull();
    await user.keyboard('{Enter}');
    expect(palette()).toBeTruthy();
    expect(hash()).toBe('#/inbox');
  });

  it('Esc schließt und der Fokus geht an den alten Platz zurück', async () => {
    const { user } = setup('/inbox');
    const link = screen.getAllByRole('link', { name: /^Demnächst/ })[0] as HTMLElement;
    link.focus();
    await user.keyboard('{Control>}k{/Control}');
    expect(document.activeElement).toBe(box());
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(link);
  });

  it('archivierte Projekte tauchen nicht auf', async () => {
    const { user } = setup('/inbox', data({ archived: true }));
    await user.keyboard('{Control>}k{/Control}');
    await user.keyboard('umz');
    expect(within(palette()).getByText('Nichts gefunden')).toBeTruthy();
  });
});

describe('Einstellung „Einzeltasten-Kürzel“', () => {
  it('ist unter „Tastatur“ vorhanden, standardmäßig an, schaltet die Einzeltasten ab und lässt Strg+K an', async () => {
    const { user } = setup('/settings');
    const card = screen.getByRole('region', { name: 'Tastatur' });
    const box_ = within(card).getByRole('checkbox', { name: 'Einzeltasten-Kürzel' }) as HTMLInputElement;
    expect(box_.checked).toBe(true);
    await user.click(box_);
    expect(box_.checked).toBe(false);
    expect(localStorage.getItem('todo-planer.pref.shortcuts.single')).toBe('off');

    (document.activeElement as HTMLElement).blur();
    await user.keyboard('gh');
    await user.keyboard('q?');
    expect(hash()).toBe('#/settings');
    expect(screen.queryByRole('dialog')).toBeNull();

    await user.keyboard('{Control>}k{/Control}');
    expect(palette()).toBeTruthy();
  });

  it('merkt sich „aus“ beim nächsten Start', async () => {
    localStorage.setItem('todo-planer.pref.shortcuts.single', 'off');
    const { user } = setup('/inbox');
    await user.keyboard('q');
    expect(hash()).toBe('#/inbox');
  });

  it('der Link in den Einstellungen öffnet die Kürzel-Übersicht und der Fokus kehrt zurück', async () => {
    const { user } = setup('/settings');
    const open = within(screen.getByRole('region', { name: 'Tastatur' })).getByRole('button', { name: 'Tastenkürzel anzeigen' });
    await user.click(open);
    expect(await screen.findByRole('dialog', { name: 'Tastenkürzel' })).toBeTruthy();
    await user.keyboard('{Escape}');
    expect(document.activeElement).toBe(open);
  });
});

/** @vitest-environment jsdom */
/**
 * AP31 (W26): screens in English and German, the language row in the settings, the rule for
 * "System" and a scan of the English screens for German text.
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Project, Reminder, Section, Task, TimeBlock } from '../../core';
import { App } from '../App';
import { createMemoryEnvironment } from '../data/memoryEnvironment';
import { navigate } from '../router';
import { LANGUAGE_KEY } from './language';
import { hasGerman } from './testing';

const NOW = '2026-11-30T09:00:00.000Z'; // Monday, 10:00 in Berlin
const T0 = '2026-01-01T00:00:00.000Z';
const base = { createdAt: T0, updatedAt: T0, deleted: false } as const;

function task(id: string, title: string, patch: Partial<Task> = {}): Task {
  return {
    type: 'task',
    id,
    ...base,
    title,
    description: '',
    priority: 4,
    projectId: null,
    sectionId: null,
    parentId: null,
    labelIds: [],
    deadlineDate: null,
    deadlineTime: null,
    startDate: null,
    durationMin: null,
    recurrence: null,
    completedAt: null,
    sortOrder: 1024,
    ...patch,
  };
}

// User data in English, so a German word on screen can only come from the app.
const home: Project = { type: 'project', id: 'p1', ...base, name: 'Home', color: 'green', sortOrder: 1024, archived: false, viewMode: 'board' };
const kitchen: Section = { type: 'section', id: 's1', ...base, projectId: 'p1', name: 'Kitchen', sortOrder: 1024 };
const report = task('t1', 'Write report', {
  priority: 1,
  deadlineDate: '2026-11-30',
  deadlineTime: '14:00',
  durationMin: 90,
  recurrence: { freq: 'weekly', interval: 1, weekdays: [], monthDay: null, basis: 'deadline' },
});
const fridge = task('t2', 'Clean fridge', { projectId: 'p1', sectionId: 's1', deadlineDate: '2026-12-02' });
const plants = task('t3', 'Water plants', { projectId: 'p1', deadlineDate: '2026-11-29' });
const done = task('t4', 'Old errand', { completedAt: '2026-11-30T08:00:00.000Z' });
const reminder: Reminder = { type: 'reminder', id: 'r1', ...base, taskId: 't1', kind: 'beforeDeadline', at: null, offsetMin: 30 };
const block: TimeBlock = { type: 'timeBlock', id: 'b1', ...base, taskId: 't1', startAt: '2026-11-30T12:00:00.000Z', endAt: '2026-11-30T12:30:00.000Z', doneAt: null };
const DATA = [home, kitchen, report, fridge, plants, done, reminder, block];

function setup(hash: string, initial: unknown[] = DATA) {
  window.history.replaceState(null, '', `#${hash}`);
  const env = createMemoryEnvironment({ clock: { now: () => Date.parse(NOW), zone: 'Europe/Berlin' }, initial });
  const user = userEvent.setup();
  render(<App env={env} />);
  return { env, user };
}

function go(path: string) {
  act(() => navigate(path));
}

function setBrowserLanguages(tags: string[]) {
  Object.defineProperty(navigator, 'languages', { value: tags, configurable: true });
  Object.defineProperty(navigator, 'language', { value: tags[0] ?? '', configurable: true });
}

/** Visible text plus the texts only screen readers or tooltips get. */
function shownTexts(): string[] {
  const texts = [document.body.textContent ?? '', document.title];
  for (const el of document.body.querySelectorAll('[aria-label], [title], [placeholder]')) {
    for (const attr of ['aria-label', 'title', 'placeholder']) {
      const v = el.getAttribute(attr);
      if (v) texts.push(v);
    }
  }
  return texts;
}

function germanOnScreen(): string[] {
  return shownTexts()
    .flatMap((t) => t.split(/\n|(?<=[.:])\s/))
    .filter((t) => hasGerman(t))
    .map((t) => t.trim().slice(0, 100));
}

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  setBrowserLanguages(['de-DE', 'de']);
});

describe('English screens', () => {
  beforeEach(() => {
    localStorage.setItem(LANGUAGE_KEY, 'en');
  });

  it('navigation and Today', async () => {
    setup('/today');
    const nav = screen.getAllByRole('navigation', { name: 'Main navigation' })[0] as HTMLElement;
    for (const name of ['Inbox', 'Today', 'Upcoming', 'Planner']) expect(within(nav).getAllByText(name).length).toBeGreaterThan(0);
    expect(await screen.findByRole('heading', { level: 1, name: 'Today' })).toBeTruthy();
    expect(screen.getByText('Today 14:00')).toBeTruthy();
    expect(document.documentElement.lang).toBe('en');
    expect(document.title).toContain('Today');
  });

  it('task editor with reminder and repeat', async () => {
    setup('/today?edit=t1');
    const dialog = await screen.findByRole('dialog', { name: 'Edit task' });
    expect(within(dialog).getByLabelText('Title')).toBeTruthy();
    expect(within(dialog).getAllByText(/Weekly/).length).toBeGreaterThan(0);
    expect(within(dialog).getAllByText(/30 min before/).length).toBeGreaterThan(0);
    expect(within(dialog).getByRole('button', { name: 'Save' })).toBeTruthy();
    expect(germanOnScreen()).toEqual([]);
  });

  it('planner with the tray', async () => {
    const t5 = task('t5', 'Plan trip', { durationMin: 90 });
    setup('/planner', [...DATA, t5]);
    expect(await screen.findByRole('heading', { name: /^To schedule \(\d+\)$/ })).toBeTruthy();
    expect(screen.getByText('Drag into the grid or click')).toBeTruthy();
    expect(screen.getAllByText('1 h 30 min left').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Day', pressed: true })).toBeTruthy();
    expect(germanOnScreen()).toEqual([]);
  });

  it('settings with the language row', async () => {
    setup('/settings');
    const group = await screen.findByRole('group', { name: 'Language' });
    const system = within(group).getByRole('radio', { name: 'System' }) as HTMLInputElement;
    const english = within(group).getByRole('radio', { name: 'English' }) as HTMLInputElement;
    expect(english.checked).toBe(true);
    expect(system.checked).toBe(false);
    expect(within(group).getByRole('radio', { name: 'Deutsch' })).toBeTruthy();
    expect(germanOnScreen()).toEqual([]);
  });

  it('no German on the other screens, in the shortcut help and in the command palette', async () => {
    const { user } = setup('/inbox');
    const problems: string[] = [];
    const check = async (path: string, heading: string | RegExp) => {
      go(path);
      await screen.findByRole('heading', { level: 1, name: heading });
      problems.push(...germanOnScreen().map((t) => `${path}: ${t}`));
    };
    await check('/inbox', 'Inbox');
    await check('/upcoming', 'Upcoming');
    await check('/projects', 'Projects');
    await check('/project/p1', /Home/);
    await check('/labels', 'Labels');
    await check('/filters', 'Filters');
    await check('/completed', 'Completed');
    await check('/trash', 'Trash');
    await check('/search', 'Search');
    go('/today');
    await screen.findByRole('heading', { level: 1, name: 'Today' });
    await user.keyboard('?');
    await screen.findByRole('dialog', { name: 'Keyboard shortcuts' });
    problems.push(...germanOnScreen().map((t) => `help: ${t}`));
    await user.keyboard('{Escape}');
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    await screen.findByRole('dialog', { name: 'Command palette' });
    problems.push(...germanOnScreen().map((t) => `palette: ${t}`));
    expect(problems).toEqual([]);
  });

  it('the snackbar after completing a task offers Undo', async () => {
    const { user } = setup('/today');
    await user.click(await screen.findByRole('button', { name: 'Complete: Write report' }));
    expect(await screen.findByText('Completed, repeats')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeTruthy();
  });
});

describe('German screen', () => {
  it('shows German with the choice "Deutsch"', async () => {
    localStorage.setItem(LANGUAGE_KEY, 'de');
    setup('/today');
    expect(await screen.findByRole('heading', { level: 1, name: 'Heute' })).toBeTruthy();
    const nav = screen.getAllByRole('navigation', { name: 'Hauptnavigation' })[0] as HTMLElement;
    expect(within(nav).getAllByText('Eingang').length).toBeGreaterThan(0);
    expect(screen.getByText('Heute 14:00')).toBeTruthy();
    expect(document.documentElement.lang).toBe('de');
  });
});

describe('System follows the browser', () => {
  it('de-AT → German', async () => {
    setBrowserLanguages(['de-AT', 'en']);
    setup('/today');
    expect(await screen.findByRole('heading', { level: 1, name: 'Heute' })).toBeTruthy();
  });

  it('en-US → English', async () => {
    setBrowserLanguages(['en-US', 'de']);
    setup('/today');
    expect(await screen.findByRole('heading', { level: 1, name: 'Today' })).toBeTruthy();
  });

  it('fr → English', async () => {
    setBrowserLanguages(['fr-FR']);
    setup('/today');
    expect(await screen.findByRole('heading', { level: 1, name: 'Today' })).toBeTruthy();
  });
});

describe('switching the language in the settings', () => {
  it('changes the texts at once and keeps the choice per device', async () => {
    setBrowserLanguages(['en-GB']);
    const { user } = setup('/settings');
    const group = await screen.findByRole('group', { name: 'Language' });
    expect((within(group).getByRole('radio', { name: 'System' }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeTruthy();

    await user.click(within(group).getByRole('radio', { name: 'Deutsch' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Einstellungen' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Sprache' })).toBeTruthy();
    expect(localStorage.getItem(LANGUAGE_KEY)).toBe('de');
    expect(document.documentElement.lang).toBe('de');

    await user.click(screen.getByRole('radio', { name: 'English' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeTruthy();
    expect(localStorage.getItem(LANGUAGE_KEY)).toBe('en');

    await user.click(screen.getByRole('radio', { name: 'System' }));
    expect(localStorage.getItem(LANGUAGE_KEY)).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeTruthy();
    expect(document.documentElement.lang).toBe('en');
  });
});

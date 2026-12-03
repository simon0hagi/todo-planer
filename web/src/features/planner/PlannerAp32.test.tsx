/** @vitest-environment jsdom */
/**
 * AP32 in the planner: check off a single block (W25), missed tasks in the tray (W24) and the
 * origin line in a block (W27). German as in the other planner tests; one screen in English.
 */
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TimeBlock } from '../../core/model';
import { LANGUAGE_KEY } from '../../app/i18n';
import { T0, block, iso, project, section, task } from './logic/fixtures';
import { mockWide, setupPlanner } from './testSupport';

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

type Env = ReturnType<typeof setupPlanner>['env'];
const stored = (env: Env, id: string): TimeBlock => env.repository.getSnapshot().timeBlocks.find((b) => b.id === id) as TimeBlock;
const blockButton = (title: string) => screen.getByRole('button', { name: new RegExp(`^${title}\\. Priorit`) });
const circleOf = (blockId: string) => document.querySelector(`[data-block-check="${blockId}"]`) as HTMLElement | null;

const work = { ...project('w'), name: 'Arbeit', color: 'blue' };
const planning = { ...section('s', 'w'), name: 'Planung' };

describe('Block abhaken (W25)', () => {
  const initial = () => [task('a', { title: 'Bericht', priority: 2 }), block('b1', '2026-11-16T13:00:00Z', '2026-11-16T14:00:00Z', 'a')];

  it('the circle checks off with Undo; a second tap reopens; the task stays open', async () => {
    const { env, user } = setupPlanner(initial());
    const circle = screen.getByRole('switch', { name: 'Block abhaken' });
    expect(circle.getAttribute('aria-checked')).toBe('false');
    expect(circle.getAttribute('title')).toBe('Block abhaken: Bericht');

    await user.click(circle);
    expect(stored(env, 'b1').doneAt).toBe(iso('2026-11-16T09:00:00Z'));
    expect(env.repository.getSnapshot().tasks[0]?.completedAt).toBeNull();
    expect(await screen.findByText('Block abgehakt')).toBeTruthy();
    expect(screen.getByRole('switch', { name: 'Block abhaken' }).getAttribute('aria-checked')).toBe('true');
    // No menu opened by the circle.
    expect(screen.queryByRole('menu')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Rückgängig' }));
    expect(stored(env, 'b1').doneAt).toBeNull();

    await user.click(screen.getByRole('switch', { name: 'Block abhaken' }));
    expect(stored(env, 'b1').doneAt).not.toBeNull();
    await user.click(screen.getByRole('switch', { name: 'Block abhaken' }));
    expect(stored(env, 'b1').doneAt).toBeNull();
    expect(await screen.findByText('Block wieder offen')).toBeTruthy();
    expect(env.repository.getSnapshot().tasks[0]?.completedAt).toBeNull();
  });

  it('checking off the last block does not complete the task; the block looks faded and struck through', async () => {
    const { env, user } = setupPlanner(initial());
    await user.click(screen.getByRole('switch', { name: 'Block abhaken' }));
    const b = blockButton('Bericht');
    expect(b.getAttribute('aria-label')).toBe('Bericht. Priorität 2. Zeitblock 14:00 bis 15:00, im Eingang, abgehakt');
    expect(b.style.opacity).toBe('0.5');
    expect(within(b).getByText('Bericht').className).toMatch(/line-through/);
    // The origin line takes the paler look but is not struck through (W27).
    const origin = b.querySelector('[data-block-origin]') as HTMLElement;
    expect(origin.textContent).toBe('Eingang');
    expect(origin.className).not.toMatch(/line-through/);
    expect(env.repository.getSnapshot().tasks[0]?.completedAt).toBeNull();
    // Completing the task later leaves `doneAt` alone.
    const doneAt = stored(env, 'b1').doneAt;
    await user.click(b);
    await user.click(screen.getByRole('menuitem', { name: 'Erledigen' }));
    expect(env.repository.getSnapshot().tasks[0]?.completedAt).not.toBeNull();
    expect(stored(env, 'b1').doneAt).toBe(doneAt);
  });

  it('pressing the circle does not start a drag', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 100,
      right: 720,
      bottom: 600,
      width: 720,
      height: 500,
      x: 0,
      y: 100,
      toJSON: () => ({}),
    } as DOMRect);
    const { env } = setupPlanner(initial());
    const circle = circleOf('b1') as HTMLElement;
    fireEvent.pointerDown(circle, { clientX: 60, clientY: 300, pointerId: 1, pointerType: 'mouse', button: 0, isPrimary: true });
    act(() => {
      fireEvent.pointerMove(window, { clientX: 60, clientY: 420, pointerId: 1, pointerType: 'mouse' });
    });
    expect(screen.queryByTestId('drag-ghost')).toBeNull();
    expect(screen.queryByTestId('create-preview')).toBeNull();
    act(() => {
      fireEvent.pointerUp(window, { clientX: 60, clientY: 420, pointerId: 1, pointerType: 'mouse' });
    });
    expect(stored(env, 'b1')).toMatchObject({ startAt: iso('2026-11-16T13:00:00Z'), endAt: iso('2026-11-16T14:00:00Z') });
  });

  it('the block menu offers „Block abhaken“ and „Block wieder öffnen“', async () => {
    const { env, user } = setupPlanner(initial());
    await user.click(blockButton('Bericht'));
    const first = screen.getAllByRole('menuitem')[0] as HTMLElement;
    expect(first.textContent).toBe('Block abhaken');
    await user.click(first);
    expect(stored(env, 'b1').doneAt).not.toBeNull();
    expect(await screen.findByText('Block abgehakt')).toBeTruthy();
    await user.click(blockButton('Bericht'));
    await user.click(screen.getByRole('menuitem', { name: 'Block wieder öffnen' }));
    expect(stored(env, 'b1').doneAt).toBeNull();
    expect(env.repository.getSnapshot().tasks[0]?.completedAt).toBeNull();
  });

  it('a block that is too short shows no circle, the menu remains', async () => {
    const { env, user } = setupPlanner([task('a', { title: 'Kurz' }), block('b1', '2026-11-16T13:00:00Z', '2026-11-16T13:15:00Z', 'a')]);
    expect(circleOf('b1')).toBeNull();
    expect(screen.queryByRole('switch')).toBeNull();
    await user.click(blockButton('Kurz'));
    await user.click(screen.getByRole('menuitem', { name: 'Block abhaken' }));
    expect(stored(env, 'b1').doneAt).not.toBeNull();
  });

  it('narrow overlapping blocks in the week keep the title width: no circle, the menu remains', async () => {
    mockWide(true);
    const { env, user } = setupPlanner([
      task('a', { title: 'Allein' }),
      task('b', { title: 'Links' }),
      task('c', { title: 'Rechts' }),
      block('b1', '2026-11-16T07:00:00Z', '2026-11-16T08:00:00Z', 'a'),
      block('b2', '2026-11-16T13:00:00Z', '2026-11-16T14:00:00Z', 'b'),
      block('b3', '2026-11-16T13:00:00Z', '2026-11-16T14:00:00Z', 'c'),
    ]);
    expect(screen.getByRole('button', { name: 'Woche' }).getAttribute('aria-pressed')).toBe('true');
    expect(circleOf('b1')).not.toBeNull();
    expect(circleOf('b2')).toBeNull();
    expect(circleOf('b3')).toBeNull();
    // Without the circle the title starts at the left edge.
    const title = blockButton('Links').querySelector('[data-block-title]') as HTMLElement;
    expect(title.style.marginLeft).toBe('');
    await user.click(blockButton('Links'));
    await user.click(screen.getByRole('menuitem', { name: 'Block abhaken' }));
    expect(stored(env, 'b2').doneAt).not.toBeNull();
  });

  it('tall blocks clamp the title to two lines, short blocks to one', () => {
    setupPlanner([
      task('a', { title: 'Hoch' }),
      task('b', { title: 'Flach' }),
      block('b1', '2026-11-16T07:00:00Z', '2026-11-16T08:00:00Z', 'a'),
      block('b2', '2026-11-16T11:00:00Z', '2026-11-16T11:30:00Z', 'b'),
    ]);
    const titleOf = (title: string) => (blockButton(title).querySelector('[data-block-title]') as HTMLElement).className.split(/\s+/);
    expect(titleOf('Hoch')).toContain('line-clamp-2');
    // `block` would set display: block and cancel the clamp.
    expect(titleOf('Hoch')).not.toContain('block');
    expect(titleOf('Flach')).toEqual(expect.arrayContaining(['block', 'truncate']));
    expect(titleOf('Flach')).not.toContain('line-clamp-2');
  });

  it('blocks of completed tasks have no circle and no menu entry', async () => {
    const { user } = setupPlanner([task('d', { title: 'Fertig', completedAt: T0 }), block('b1', '2026-11-16T13:00:00Z', '2026-11-16T14:00:00Z', 'd')]);
    expect(circleOf('b1')).toBeNull();
    await user.click(blockButton('Fertig'));
    expect(screen.queryByRole('menuitem', { name: 'Block abhaken' })).toBeNull();
  });

  it('past blocks can be checked off; the circle is a separate button before the block in the tab order', async () => {
    const { env, user } = setupPlanner([task('a', { title: 'Früher' }), block('b1', '2026-11-16T06:00:00Z', '2026-11-16T07:00:00Z', 'a')]);
    const circle = circleOf('b1') as HTMLElement;
    const b = blockButton('Früher');
    expect(circle.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    circle.focus();
    await user.keyboard(' ');
    expect(stored(env, 'b1').doneAt).not.toBeNull();
    await user.tab();
    expect(document.activeElement).toBe(blockButton('Früher'));
  });
});

describe('Herkunft im Block (W27)', () => {
  it('shows „Projekt · Abschnitt“, only the project, or the Inbox with an icon', () => {
    setupPlanner([
      work,
      planning,
      task('a', { title: 'Mit', projectId: 'w', sectionId: 's' }),
      task('b', { title: 'Ohne', projectId: 'w' }),
      task('c', { title: 'Eingang', projectId: null }),
      block('b1', '2026-11-16T07:00:00Z', '2026-11-16T08:00:00Z', 'a'),
      block('b2', '2026-11-16T09:00:00Z', '2026-11-16T10:00:00Z', 'b'),
      block('b3', '2026-11-16T11:00:00Z', '2026-11-16T12:00:00Z', 'c'),
    ]);
    const originOf = (title: string) => blockButton(title).querySelector('[data-block-origin]') as HTMLElement;
    expect(originOf('Mit').textContent).toBe('Arbeit · Planung');
    expect(originOf('Ohne').textContent).toBe('Arbeit');
    expect(originOf('Eingang').textContent).toBe('Eingang');
    expect(originOf('Mit').querySelector('svg')).toBeTruthy();
    expect(originOf('Mit').className).toMatch(/text-muted/);
    expect(originOf('Mit').className).toMatch(/whitespace-nowrap/);
    expect(blockButton('Mit').getAttribute('aria-label')).toBe('Mit. Priorität 4. Zeitblock 08:00 bis 09:00, in Arbeit · Planung');
    expect(blockButton('Eingang').getAttribute('aria-label')).toBe('Eingang. Priorität 4. Zeitblock 12:00 bis 13:00, im Eingang');
  });

  it('a short block drops the origin line first, then the time line; the description keeps the origin', () => {
    setupPlanner([
      work,
      task('a', { title: 'Lang', projectId: 'w' }),
      task('b', { title: 'Mittel', projectId: 'w' }),
      task('c', { title: 'Kurz', projectId: 'w' }),
      block('b1', '2026-11-16T07:00:00Z', '2026-11-16T08:00:00Z', 'a'),
      block('b2', '2026-11-16T09:00:00Z', '2026-11-16T09:45:00Z', 'b'),
      block('b3', '2026-11-16T11:00:00Z', '2026-11-16T11:30:00Z', 'c'),
    ]);
    const lines = (title: string) => {
      const b = blockButton(title);
      return { origin: b.querySelector('[data-block-origin]') !== null, time: within(b).queryByText(/^\d\d:\d\d–\d\d:\d\d$/) !== null };
    };
    expect(lines('Lang')).toEqual({ origin: true, time: true });
    expect(lines('Mittel')).toEqual({ origin: false, time: true });
    expect(lines('Kurz')).toEqual({ origin: false, time: false });
    expect(blockButton('Kurz').getAttribute('aria-label')).toMatch(/, in Arbeit$/);
  });

  it('moving the task to another project updates the line at once', async () => {
    const { env } = setupPlanner([work, planning, task('a', { title: 'Bericht', projectId: 'w', sectionId: 's' }), block('b1', '2026-11-16T07:00:00Z', '2026-11-16T08:00:00Z', 'a')]);
    const origin = () => blockButton('Bericht').querySelector('[data-block-origin]')?.textContent;
    expect(origin()).toBe('Arbeit · Planung');
    const home = { ...project('h'), name: 'Haus' };
    const moved = { ...env.repository.getSnapshot().tasks[0]!, projectId: 'h', sectionId: null };
    await act(() => env.repository.write([home, moved]));
    expect(origin()).toBe('Haus');
    await act(() => env.repository.write([{ ...home, name: 'Zuhause' }]));
    expect(origin()).toBe('Zuhause');
  });
});

describe('Verpasste Aufgaben (W24)', () => {
  it('a missed task is back in the tray with the hint; scheduling creates a new block and the old one stays', async () => {
    const { env, user } = setupPlanner([
      task('m', { title: 'Steuer', durationMin: 60, deadlineDate: '2026-11-20' }),
      block('old', '2026-11-13T13:00:00Z', '2026-11-13T13:45:00Z', 'm'),
      // Done earlier in the same span: counts for the remaining time (LOGIC §21), so the rest is 0.
      block('done', '2026-11-12T13:00:00Z', '2026-11-12T13:15:00Z', 'm', false, '2026-11-12T13:15:00Z'),
      task('ok', { title: 'Post', durationMin: 30 }),
      task('rest', { title: 'Lesen', durationMin: 90 }),
      block('r', '2026-11-15T08:00:00Z', '2026-11-15T09:00:00Z', 'rest'),
    ]);
    expect(screen.getByRole('heading', { name: 'Einplanen (3)' })).toBeTruthy();
    const row = screen.getByRole('button', { name: /^Einplanen: Steuer/ });
    expect(row.getAttribute('aria-label')).toBe('Einplanen: Steuer. Priorität 4. verpasst am Freitag, 13. November, 14:00. Deadline Freitag. Blocklänge 45 min');
    const hint = within(row).getByText('verpasst: Fr., 13. Nov. 14:00');
    expect(hint.className).toMatch(/text-danger/);
    // Remaining time 0: no „noch …“; with remaining time it follows the deadline as before.
    expect(within(row).queryByText(/^noch/)).toBeNull();
    const rest = screen.getByRole('button', { name: /^Einplanen: Lesen/ });
    expect(within(rest).getByText('verpasst: Gestern 09:00')).toBeTruthy();
    expect(within(rest).getByText('noch 30 min')).toBeTruthy();

    await user.click(row);
    const dialog = screen.getByRole('dialog', { name: 'Einplanen' });
    expect((within(dialog).getByLabelText('Dauer in Minuten') as HTMLInputElement).value).toBe('45');
    await user.click(within(dialog).getByRole('button', { name: 'Einplanen' }));
    const live = env.repository.getSnapshot().timeBlocks.filter((b) => !b.deleted);
    expect(live.filter((b) => b.taskId === 'm')).toHaveLength(3);
    expect(stored(env, 'old')).toMatchObject({ startAt: iso('2026-11-13T13:00:00Z'), deleted: false });
    // Now it has a future block: no longer missed, and fully scheduled → out of the tray.
    expect(screen.queryByRole('button', { name: /^Einplanen: Steuer/ })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Einplanen (2)' })).toBeTruthy();
  });

  it('a checked-off past block is not missed', () => {
    setupPlanner([
      task('m', { title: 'Steuer', durationMin: 60 }),
      block('old', '2026-11-13T13:00:00Z', '2026-11-13T14:00:00Z', 'm', false, '2026-11-13T14:00:00Z'),
    ]);
    expect(screen.queryByRole('button', { name: /^Einplanen: Steuer/ })).toBeNull();
  });

  it('the search shows the hint too', async () => {
    const { user } = setupPlanner([task('m', { title: 'Steuer' }), block('old', '2026-11-15T08:30:00Z', '2026-11-15T09:00:00Z', 'm')]);
    await user.click(screen.getByRole('button', { name: 'Aufgaben suchen' }));
    await user.type(screen.getByRole('searchbox', { name: 'Aufgaben suchen' }), 'steuer');
    const row = screen.getByRole('button', { name: /^Einplanen: Steuer/ });
    expect(within(row).getByText('verpasst: Gestern 09:30')).toBeTruthy();
  });

  it('a task appears once its last block is over (the tray follows the clock)', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    let now = Date.parse('2026-11-16T09:00:00.000Z');
    try {
      const { env } = setupPlanner([task('m', { title: 'Steuer', durationMin: 30 }), block('b', '2026-11-16T09:00:00Z', '2026-11-16T09:30:00Z', 'm')]);
      vi.spyOn(env.clock, 'now').mockImplementation(() => now);
      expect(screen.queryByRole('button', { name: /^Einplanen: Steuer/ })).toBeNull();
      now = Date.parse('2026-11-16T09:30:00.000Z');
      act(() => {
        vi.advanceTimersByTime(60_000);
      });
      expect(screen.getByRole('button', { name: /^Einplanen: Steuer/ })).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('English (AP32)', () => {
  it('origin, check-off and missed texts in English', async () => {
    localStorage.setItem(LANGUAGE_KEY, 'en');
    const { user } = setupPlanner([
      { ...work, name: 'Work' },
      { ...planning, name: 'Planning' },
      task('a', { title: 'Report', projectId: 'w', sectionId: 's' }),
      task('b', { title: 'Shopping' }),
      block('b1', '2026-11-16T07:00:00Z', '2026-11-16T08:00:00Z', 'a'),
      block('b2', '2026-11-16T10:00:00Z', '2026-11-16T11:00:00Z', 'b'),
      task('m', { title: 'Taxes' }),
      block('old', '2026-11-16T06:00:00Z', '2026-11-16T06:30:00Z', 'm'),
    ]);
    const report = screen.getByRole('button', { name: /^Report\. Priority/ });
    expect(report.getAttribute('aria-label')).toBe('Report. Priority 4. Time block 08:00 to 09:00, in Work · Planning');
    expect(report.querySelector('[data-block-origin]')?.textContent).toBe('Work · Planning');
    expect(screen.getByRole('button', { name: /^Shopping\. Priority/ }).getAttribute('aria-label')).toMatch(/, in Inbox$/);
    const row = screen.getByRole('button', { name: /^Schedule: Taxes/ });
    expect(within(row).getByText('missed: Today 07:00')).toBeTruthy();
    expect(row.getAttribute('aria-label')).toContain('missed on Monday, 16 November, 07:00');

    const circle = circleOf('b1') as HTMLElement;
    expect(circle.getAttribute('aria-label')).toBe('Check off block');
    await user.click(circle);
    expect(await screen.findByText('Block checked off')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeTruthy();
    expect(report.getAttribute('aria-label')).toMatch(/, in Work · Planning, checked off$/);
    await user.click(report);
    expect(screen.getAllByRole('menuitem')[0]?.textContent).toBe('Reopen block');
  });
});

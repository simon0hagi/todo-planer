/** @vitest-environment jsdom */
/**
 * Einplanen und Ändern ohne Ziehen (Dialog „Einplanen …“, Block-Menü), mit Rückgängig –
 * vergleichbar mit android/.../ui/planner/PlannerActionsTest.kt.
 */
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TimeBlock } from '../../core/model';
import { T0, block, iso, task } from './logic/fixtures';
import { go, mockWide, setupPlanner } from './testSupport';

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const blocksOf = (env: ReturnType<typeof setupPlanner>['env']): TimeBlock[] => env.repository.getSnapshot().timeBlocks;
const live = (env: ReturnType<typeof setupPlanner>['env']) => blocksOf(env).filter((b) => !b.deleted);
const blockButton = (title: string) => screen.getByRole('button', { name: new RegExp(`^${title}\\. Priorität`) });

describe('Einplanen ohne Ziehen', () => {
  it('a click in the tray opens the dialog with today, the next quarter hour and the default length; undo removes the block', async () => {
    const { env, user } = setupPlanner([task('a', { title: 'Steuer' })]);
    await user.click(screen.getByRole('button', { name: /^Einplanen: Steuer/ }));
    const dialog = screen.getByRole('dialog', { name: 'Einplanen' });
    expect(within(dialog).getByText('Steuer')).toBeTruthy();
    const date = within(dialog).getByLabelText('Datum') as HTMLInputElement;
    expect(document.activeElement).toBe(date);
    expect(date.value).toBe('2026-11-16');
    expect((within(dialog).getByLabelText('Beginn') as HTMLInputElement).value).toBe('10:15');
    expect((within(dialog).getByLabelText('Dauer in Minuten') as HTMLInputElement).value).toBe('60');
    await user.click(within(dialog).getByRole('button', { name: 'Einplanen' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(live(env)).toHaveLength(1);
    expect(live(env)[0]).toMatchObject({ taskId: 'a', startAt: iso('2026-11-16T09:15:00Z'), endAt: iso('2026-11-16T10:15:00Z') });
    expect(live(env)[0]?.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(await screen.findByText('Eingeplant')).toBeTruthy();
    expect(blockButton('Steuer')).toBeTruthy();
    // Eingeplant → nicht mehr in der Liste.
    expect(screen.queryByRole('button', { name: /^Einplanen: Steuer/ })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Rückgängig' }));
    expect(live(env)).toHaveLength(0);
    expect(blocksOf(env)[0]?.deleted).toBe(true);
  });

  it('on another shown day the dialog suggests that day at 9:00 and the task duration', async () => {
    const { env, user } = setupPlanner([task('a', { title: 'Lesen', durationMin: 25, deadlineDate: '2026-11-17' })]);
    await user.click(screen.getByRole('button', { name: /Späterer Zeitraum/ }));
    await user.click(screen.getByRole('button', { name: 'Aktionen für Lesen' }));
    await user.click(screen.getByRole('menuitem', { name: 'Einplanen …' }));
    const dialog = screen.getByRole('dialog', { name: 'Einplanen' });
    expect((within(dialog).getByLabelText('Datum') as HTMLInputElement).value).toBe('2026-11-17');
    expect((within(dialog).getByLabelText('Beginn') as HTMLInputElement).value).toBe('09:00');
    expect((within(dialog).getByLabelText('Dauer in Minuten') as HTMLInputElement).value).toBe('25');
    await user.click(within(dialog).getByRole('button', { name: '1 h 30 min' }));
    await user.click(within(dialog).getByRole('button', { name: 'Einplanen' }));
    expect(live(env)[0]).toMatchObject({ startAt: iso('2026-11-17T08:00:00Z'), endAt: iso('2026-11-17T09:30:00Z') });
  });

  it('invalid input shows a message and writes nothing', async () => {
    const { env, user } = setupPlanner([task('a', { title: 'Steuer' })]);
    await user.click(screen.getByRole('button', { name: /^Einplanen: Steuer/ }));
    const dialog = screen.getByRole('dialog', { name: 'Einplanen' });
    const duration = within(dialog).getByLabelText('Dauer in Minuten');
    await user.clear(duration);
    await user.type(duration, '3');
    await user.click(within(dialog).getByRole('button', { name: 'Einplanen' }));
    expect(within(dialog).getByText('Die Dauer muss zwischen 5 und 1440 Minuten liegen.')).toBeTruthy();
    expect(duration.getAttribute('aria-invalid')).toBe('true');
    fireEvent.change(within(dialog).getByLabelText('Datum'), { target: { value: '' } });
    await user.click(within(dialog).getByRole('button', { name: 'Einplanen' }));
    expect(within(dialog).getByText('Wähl ein gültiges Datum.')).toBeTruthy();
    expect(blocksOf(env)).toHaveLength(0);
    await user.click(within(dialog).getByRole('button', { name: 'Abbrechen' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('a time in the spring gap lands after it (Europe/Berlin, 29.03.2026)', async () => {
    const { env, user } = setupPlanner([task('a', { title: 'Uhr' })], '2026-03-28T09:00:00.000Z');
    await user.click(screen.getByRole('button', { name: /^Einplanen: Uhr/ }));
    const dialog = screen.getByRole('dialog', { name: 'Einplanen' });
    fireEvent.change(within(dialog).getByLabelText('Datum'), { target: { value: '2026-03-29' } });
    fireEvent.change(within(dialog).getByLabelText('Beginn'), { target: { value: '02:30' } });
    await user.click(within(dialog).getByRole('button', { name: 'Einplanen' }));
    // 02:30 gibt es nicht → 03:30 MESZ = 01:30Z; 60 echte Minuten.
    expect(live(env)[0]).toMatchObject({ startAt: iso('2026-03-29T01:30:00Z'), endAt: iso('2026-03-29T02:30:00Z') });
  });

  it('the task row in the lists offers "Einplanen …" for open tasks only', async () => {
    const { env, user } = setupPlanner([task('a', { title: 'Steuer' }), task('d', { title: 'Fertig', completedAt: T0, deadlineDate: '2026-11-16' })]);
    go('/inbox');
    await user.click(screen.getByRole('button', { name: 'Aktionen für Steuer' }));
    const items = screen.getAllByRole('menuitem').map((i) => i.textContent);
    expect(items.indexOf('Einplanen …')).toBe(items.indexOf('Löschen') - 1);
    await user.click(screen.getByRole('menuitem', { name: 'Einplanen …' }));
    const dialog = screen.getByRole('dialog', { name: 'Einplanen' });
    fireEvent.change(within(dialog).getByLabelText('Beginn'), { target: { value: '14:00' } });
    await user.click(within(dialog).getByRole('button', { name: 'Einplanen' }));
    expect(live(env)[0]).toMatchObject({ taskId: 'a', startAt: iso('2026-11-16T13:00:00Z'), endAt: iso('2026-11-16T14:00:00Z') });
    expect(screen.getByText('Heute 14:00')).toBeTruthy();

    go('/search');
    await user.type(screen.getByRole('searchbox'), 'Fertig');
    await user.click(screen.getByRole('checkbox', { name: 'Erledigte einbeziehen' }));
    await user.click(await screen.findByRole('button', { name: 'Aktionen für Fertig' }));
    expect(screen.queryByRole('menuitem', { name: 'Einplanen …' })).toBeNull();
  });
});

describe('Rückgängig-Leiste im Planer (AP22)', () => {
  const following = (a: Node, b: Node) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

  it.each([false, true])('sits in the page flow below the grid and before the tray, wide = %s', async (wide) => {
    mockWide(wide);
    const { user } = setupPlanner([task('a', { title: 'Steuer' }), task('b', { title: 'Post' })]);
    await user.click(screen.getByRole('button', { name: /^Einplanen: Steuer/ }));
    await user.click(within(screen.getByRole('dialog', { name: 'Einplanen' })).getByRole('button', { name: 'Einplanen' }));
    const undo = await screen.findByRole('button', { name: 'Rückgängig' });
    const slot = undo.closest('[data-notice-slot]');
    expect(slot).not.toBeNull();
    // Nicht schwebend: kein fester Rahmen um die Leiste.
    expect(undo.closest('.fixed')).toBeNull();
    const tray = screen.getByRole('list', { name: 'Aufgaben zum Einplanen' });
    expect(following(slot as Node, tray)).toBe(true);
    expect(following(screen.getByTestId('now-line'), slot as Node)).toBe(true);
    // Alle Zeilen der Einplan-Liste bleiben erreichbar.
    expect(within(tray).getByRole('button', { name: /^Einplanen: Post/ })).toBeTruthy();
  });

  it('other pages keep the floating bar', async () => {
    const { user } = setupPlanner([task('a', { title: 'Steuer' })]);
    go('/inbox');
    await user.click(screen.getByRole('button', { name: 'Erledigen: Steuer' }));
    const undo = await screen.findByRole('button', { name: 'Rückgängig' });
    expect(undo.closest('[data-notice-slot]')).toBeNull();
    expect(undo.closest('.fixed')).not.toBeNull();
  });
});

describe('Block-Menü', () => {
  const initial = () => [task('a', { title: 'Bericht', priority: 2 }), block('b1', '2026-11-16T13:00:00Z', '2026-11-16T14:00:00Z', 'a')];

  it('"Verschieben …" changes date, start and duration, undo restores', async () => {
    const { env, user } = setupPlanner(initial());
    await user.click(blockButton('Bericht'));
    const menu = screen.getByRole('menu', { name: 'Aktionen für Zeitblock Bericht' });
    // AP32 (W25): „Block abhaken“ is the new first entry.
    expect(within(menu).getAllByRole('menuitem').map((i) => i.textContent)).toEqual([
      'Block abhaken',
      'Aufgabe öffnen',
      'Erledigen',
      'Verschieben …',
      'Aufteilen …',
      'Block entfernen',
    ]);
    await user.click(within(menu).getByRole('menuitem', { name: 'Verschieben …' }));
    const dialog = screen.getByRole('dialog', { name: 'Zeitblock verschieben' });
    expect((within(dialog).getByLabelText('Datum') as HTMLInputElement).value).toBe('2026-11-16');
    expect((within(dialog).getByLabelText('Beginn') as HTMLInputElement).value).toBe('14:00');
    expect((within(dialog).getByLabelText('Dauer in Minuten') as HTMLInputElement).value).toBe('60');
    fireEvent.change(within(dialog).getByLabelText('Datum'), { target: { value: '2026-11-18' } });
    fireEvent.change(within(dialog).getByLabelText('Beginn'), { target: { value: '08:30' } });
    await user.click(within(dialog).getByRole('button', { name: '45 min' }));
    await user.click(within(dialog).getByRole('button', { name: 'Speichern' }));
    expect(blocksOf(env)).toHaveLength(1);
    expect(blocksOf(env)[0]).toMatchObject({ id: 'b1', startAt: iso('2026-11-18T07:30:00Z'), endAt: iso('2026-11-18T08:15:00Z') });
    expect(await screen.findByText('Zeitblock geändert')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Rückgängig' }));
    expect(blocksOf(env)[0]).toMatchObject({ startAt: iso('2026-11-16T13:00:00Z'), endAt: iso('2026-11-16T14:00:00Z'), deleted: false });
  });

  it('"Aufteilen …" shortens the block, the rest goes back to the tray; undo restores (AP27, W10)', async () => {
    const { env, user } = setupPlanner(initial());
    expect(screen.queryByRole('button', { name: /^Einplanen: Bericht/ })).toBeNull();
    await user.click(blockButton('Bericht'));
    await user.click(screen.getByRole('menuitem', { name: 'Aufteilen …' }));
    const dialog = screen.getByRole('dialog', { name: 'Block aufteilen' });
    const first = within(dialog).getByLabelText('Länge des ersten Teils') as HTMLSelectElement;
    expect(document.activeElement).toBe(first);
    expect([...first.options].map((o) => o.textContent)).toEqual(['15 min', '30 min', '45 min']);
    expect(first.value).toBe('30');
    await user.selectOptions(first, '45');
    await user.click(within(dialog).getByRole('button', { name: 'Aufteilen' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(blocksOf(env)[0]).toMatchObject({ id: 'b1', startAt: iso('2026-11-16T13:00:00Z'), endAt: iso('2026-11-16T13:45:00Z') });
    expect(env.repository.getSnapshot().tasks[0]?.durationMin).toBe(60);
    expect(await screen.findByText('Block aufgeteilt')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Einplanen: Bericht\..*Noch 15 min einzuplanen$/ })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Rückgängig' }));
    expect(blocksOf(env)[0]).toMatchObject({ endAt: iso('2026-11-16T14:00:00Z') });
    expect(env.repository.getSnapshot().tasks[0]?.durationMin).toBeNull();
  });

  it('a new block from the tray gets the remaining time (W10)', async () => {
    const { env, user } = setupPlanner([task('a', { title: 'Bericht', durationMin: 150 }), block('b1', '2026-11-16T13:00:00Z', '2026-11-16T14:00:00Z', 'a')]);
    await user.click(screen.getByRole('button', { name: /^Einplanen: Bericht/ }));
    const dialog = screen.getByRole('dialog', { name: 'Einplanen' });
    expect((within(dialog).getByLabelText('Dauer in Minuten') as HTMLInputElement).value).toBe('90');
    await user.click(within(dialog).getByRole('button', { name: 'Einplanen' }));
    expect(live(env)).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /^Einplanen: Bericht/ })).toBeNull();
  });

  it('short blocks cannot be split', async () => {
    const { user } = setupPlanner([task('a', { title: 'Bericht' }), block('b1', '2026-11-16T13:00:00Z', '2026-11-16T13:15:00Z', 'a')]);
    await user.click(blockButton('Bericht'));
    expect(screen.queryByRole('menuitem', { name: 'Aufteilen …' })).toBeNull();
  });

  it('"Block entfernen" deletes only the block, undo brings it back', async () => {
    const { env, user } = setupPlanner(initial());
    await user.click(blockButton('Bericht'));
    await user.click(screen.getByRole('menuitem', { name: 'Block entfernen' }));
    expect(blocksOf(env)[0]?.deleted).toBe(true);
    expect(env.repository.getSnapshot().tasks[0]?.deleted).toBe(false);
    expect(screen.queryByRole('button', { name: /^Bericht\. Priorität/ })).toBeNull();
    expect(await screen.findByText('Zeitblock entfernt')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Rückgängig' }));
    expect(blocksOf(env)[0]?.deleted).toBe(false);
    expect(blockButton('Bericht')).toBeTruthy();
  });

  it('"Erledigen" completes the task, the block stays dimmed, and can be reopened', async () => {
    const { env, user } = setupPlanner(initial());
    await user.click(blockButton('Bericht'));
    await user.click(screen.getByRole('menuitem', { name: 'Erledigen' }));
    expect(env.repository.getSnapshot().tasks[0]?.completedAt).not.toBeNull();
    // „Erledigt“ steht seit AP19 auch in der Seitenleiste; gemeint ist die Rückgängig-Leiste.
    expect(await screen.findByText('Erledigt', { selector: '[role="status"] span' })).toBeTruthy();
    expect(blockButton('Bericht').getAttribute('aria-label')).toMatch(/erledigt$/);
    await user.click(blockButton('Bericht'));
    await user.click(screen.getByRole('menuitem', { name: 'Wieder öffnen' }));
    expect(env.repository.getSnapshot().tasks[0]?.completedAt).toBeNull();
  });

  it('"Aufgabe öffnen" opens the editor', async () => {
    const { user } = setupPlanner(initial());
    await user.click(blockButton('Bericht'));
    await user.click(screen.getByRole('menuitem', { name: 'Aufgabe öffnen' }));
    expect(screen.getByRole('dialog', { name: 'Aufgabe bearbeiten' })).toBeTruthy();
  });

  it('works with the keyboard only; Escape returns the focus to the block', async () => {
    const { env, user } = setupPlanner(initial());
    const b = blockButton('Bericht');
    b.focus();
    await user.keyboard('{Enter}');
    const menu = screen.getByRole('menu', { name: 'Aktionen für Zeitblock Bericht' });
    expect(document.activeElement?.textContent).toBe('Block abhaken');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(b);
    expect(menu.isConnected).toBe(false);

    await user.keyboard('{Enter}');
    await user.keyboard('{End}');
    expect(document.activeElement?.textContent).toBe('Block entfernen');
    await user.keyboard('{ArrowUp}{ArrowUp}{Enter}');
    const dialog = screen.getByRole('dialog', { name: 'Zeitblock verschieben' });
    expect(document.activeElement).toBe(within(dialog).getByLabelText('Datum'));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(blocksOf(env)[0]?.startAt).toBe(iso('2026-11-16T13:00:00Z'));
  });

  it('a task can get several blocks: search finds planned tasks', async () => {
    const { env, user } = setupPlanner(initial());
    await user.click(screen.getByRole('button', { name: 'Aufgaben suchen' }));
    await user.type(screen.getByRole('searchbox', { name: 'Aufgaben suchen' }), 'bericht');
    await user.click(screen.getByRole('button', { name: /^Einplanen: Bericht/ }));
    await user.click(within(screen.getByRole('dialog', { name: 'Einplanen' })).getByRole('button', { name: 'Einplanen' }));
    expect(live(env)).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: /^Bericht\. Priorität/ })).toHaveLength(2);
  });
});

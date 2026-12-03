/** @vitest-environment jsdom */
/**
 * AP29 (W16, W17, W19): Dauer in Stunden und als Summe der Unteraufgaben, Standard-Erinnerung
 * (Regel „wann“ und Editor), Zähler je Ordner in der Seitenleiste.
 */
import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, resolveSettings, type Reminder, type SettingsValues, type Task } from '../../core';
import { project, settings, T0, task } from '../planner/logic/fixtures';
import { go, setupPlanner } from '../planner/testSupport';
import { applyDefaultReminder, defaultReminderFor, NO_DEFAULT_REMINDER, type DefaultReminderContext } from './editor/defaultReminder';
import { durationError, emptyDraft, taskToDraft } from './editor/validation';
import { texts } from '../../app/i18n';

// AP31: the messages moved into the catalogs; this test keeps checking the German texts.
const DURATION_RANGE = texts('de').editor.durationRange;
const DURATION_UNKNOWN = texts('de').editor.durationUnknown;

const S: SettingsValues = DEFAULT_SETTINGS;
const off = (patch: Partial<SettingsValues>): SettingsValues => ({ ...DEFAULT_SETTINGS, ...patch });

describe('Regel „wann“ der Standard-Erinnerung (W17)', () => {
  it('neue Aufgabe mit Deadline: ohne Uhrzeit 1 Tag, mit Uhrzeit 1 h', () => {
    expect(defaultReminderFor(null, { deadlineDate: '2026-12-03', deadlineTime: null }, false, S)).toBe(1440);
    expect(defaultReminderFor(null, { deadlineDate: '2026-12-03', deadlineTime: '14:00' }, false, S)).toBe(60);
  });

  it('neue Aufgabe ohne Deadline: keine', () => {
    expect(defaultReminderFor(null, { deadlineDate: null, deadlineTime: null }, false, S)).toBeNull();
  });

  it('Deadline nachträglich gesetzt: ja', () => {
    expect(defaultReminderFor({ deadlineDate: null }, { deadlineDate: '2026-12-03', deadlineTime: null }, false, S)).toBe(1440);
  });

  it('Deadline geändert: nein', () => {
    expect(defaultReminderFor({ deadlineDate: '2026-12-01' }, { deadlineDate: '2026-12-03', deadlineTime: '09:00' }, false, S)).toBeNull();
  });

  it('schon eine Erinnerung vorhanden: nein', () => {
    expect(defaultReminderFor(null, { deadlineDate: '2026-12-03', deadlineTime: null }, true, S)).toBeNull();
    expect(defaultReminderFor({ deadlineDate: null }, { deadlineDate: '2026-12-03', deadlineTime: null }, true, S)).toBeNull();
  });

  it('Einstellung aus: nein, die andere Art bleibt an', () => {
    expect(defaultReminderFor(null, { deadlineDate: '2026-12-03', deadlineTime: '14:00' }, false, off({ defaultReminderTimedMin: -1 }))).toBeNull();
    expect(defaultReminderFor(null, { deadlineDate: '2026-12-03', deadlineTime: null }, false, off({ defaultReminderTimedMin: -1 }))).toBe(1440);
    expect(defaultReminderFor(null, { deadlineDate: '2026-12-03', deadlineTime: null }, false, off({ defaultReminderAllDayMin: -1 }))).toBeNull();
  });
});

describe('Standard-Erinnerung im Entwurf (W17)', () => {
  let n = 0;
  const ctx = (before: DefaultReminderContext['before'] = null, values: SettingsValues = S): DefaultReminderContext => ({
    before,
    settings: values,
    newId: () => `r${++n}`,
  });

  it('erscheint beim Setzen der Deadline und folgt der Uhrzeit, solange unverändert', () => {
    const c = ctx();
    const d0 = emptyDraft({ title: 'A' });
    const a = applyDefaultReminder(d0, { ...d0, deadlineDate: '2026-12-03' }, NO_DEFAULT_REMINDER, c);
    expect(a.added).toBe(true);
    expect(a.draft.reminders).toMatchObject([{ kind: 'beforeDeadline', offsetMin: '1440' }]);
    const b = applyDefaultReminder(a.draft, { ...a.draft, deadlineTime: '14:00' }, a.state, c);
    expect(b.draft.reminders).toMatchObject([{ id: a.state.id, offsetMin: '60' }]);
    const back = applyDefaultReminder(b.draft, { ...b.draft, deadlineTime: '' }, b.state, c);
    expect(back.draft.reminders).toMatchObject([{ offsetMin: '1440' }]);
    // Deadline entfernt: Erinnerung entfällt mit.
    const none = applyDefaultReminder(back.draft, { ...back.draft, deadlineDate: '', deadlineTime: '' }, back.state, c);
    expect(none.draft.reminders).toEqual([]);
  });

  it('entfällt mit Uhrzeit, wenn der andere Wert aus ist, und kommt ohne Uhrzeit zurück', () => {
    const c = ctx(null, off({ defaultReminderTimedMin: -1 }));
    const d0 = emptyDraft();
    const a = applyDefaultReminder(d0, { ...d0, deadlineDate: '2026-12-03' }, NO_DEFAULT_REMINDER, c);
    const b = applyDefaultReminder(a.draft, { ...a.draft, deadlineTime: '14:00' }, a.state, c);
    expect(b.draft.reminders).toEqual([]);
    const back = applyDefaultReminder(b.draft, { ...b.draft, deadlineTime: '' }, b.state, c);
    expect(back.draft.reminders).toMatchObject([{ offsetMin: '1440' }]);
  });

  it('vom Nutzer entfernt: kommt in dieser Bearbeitung nicht wieder', () => {
    const c = ctx();
    const d0 = emptyDraft();
    const a = applyDefaultReminder(d0, { ...d0, deadlineDate: '2026-12-03' }, NO_DEFAULT_REMINDER, c);
    const removed = applyDefaultReminder(a.draft, { ...a.draft, reminders: [] }, a.state, c);
    expect(removed.state.dismissed).toBe(true);
    const cleared = applyDefaultReminder(removed.draft, { ...removed.draft, deadlineDate: '' }, removed.state, c);
    const again = applyDefaultReminder(cleared.draft, { ...cleared.draft, deadlineDate: '2026-12-05' }, cleared.state, c);
    expect(again.draft.reminders).toEqual([]);
  });

  it('vom Nutzer geändert: gewöhnliche Erinnerung, folgt der Uhrzeit nicht mehr', () => {
    const c = ctx();
    const d0 = emptyDraft();
    const a = applyDefaultReminder(d0, { ...d0, deadlineDate: '2026-12-03' }, NO_DEFAULT_REMINDER, c);
    const changed = a.draft.reminders.map((r) => ({ ...r, offsetMin: '30' }));
    const b = applyDefaultReminder(a.draft, { ...a.draft, reminders: changed }, a.state, c);
    const t = applyDefaultReminder(b.draft, { ...b.draft, deadlineTime: '14:00' }, b.state, c);
    expect(t.draft.reminders).toMatchObject([{ offsetMin: '30' }]);
  });

  it('bestehende Aufgabe mit Deadline: Ändern der Deadline bringt keine Erinnerung', () => {
    const existing = task('t', { deadlineDate: '2026-12-01' });
    const c = ctx({ deadlineDate: existing.deadlineDate });
    const d0 = taskToDraft(existing, [], 'Europe/Berlin');
    const a = applyDefaultReminder(d0, { ...d0, deadlineDate: '2026-12-03' }, NO_DEFAULT_REMINDER, c);
    expect(a.draft.reminders).toEqual([]);
  });
});

describe('Dauer-Feld (W16)', () => {
  it('meldet unerkannte Eingaben und Werte außerhalb des Bereichs', () => {
    expect(durationError('')).toBeNull();
    expect(durationError('1,5 h')).toBeNull();
    expect(durationError('1:30')).toBeNull();
    expect(durationError('1,5')).toBe(DURATION_UNKNOWN);
    expect(durationError('abc')).toBe(DURATION_UNKNOWN);
    expect(durationError('4')).toBe(DURATION_RANGE);
    expect(durationError('25h')).toBe(DURATION_RANGE);
  });

  it('ein gespeicherter Wert erscheint als Text', () => {
    expect(taskToDraft(task('t', { durationMin: 90 }), [], 'Europe/Berlin').durationMin).toBe('1 h 30 min');
  });
});

// ---------------------------------------------------------------------------
// Oberfläche

function data(extra: unknown[] = []): unknown[] {
  return [
    { ...project('P'), name: 'Uni' },
    { ...project('Q'), name: 'Haus', sortOrder: 2048 },
    task('p', { title: 'Hausarbeit', projectId: 'P', sortOrder: 1 }),
    task('s1', { title: 'Lesen', projectId: 'P', parentId: 'p', durationMin: 60, sortOrder: 1 }),
    task('s2', { title: 'Schreiben', projectId: 'P', parentId: 'p', durationMin: 90, sortOrder: 2 }),
    task('s3', { title: 'Gliederung', projectId: 'P', parentId: 'p', durationMin: 30, sortOrder: 3, completedAt: '2026-11-15T10:00:00.000Z' }),
    task('q', { title: 'Folien', projectId: 'P', sortOrder: 2 }),
    task('i', { title: 'Briefe', sortOrder: 3 }),
    ...extra,
  ];
}

const stored = (env: ReturnType<typeof setupPlanner>['env'], id: string): Task | undefined =>
  env.repository.getSnapshot().tasks.find((t) => t.id === id);
const remindersOf = (env: ReturnType<typeof setupPlanner>['env'], id: string): Reminder[] =>
  env.repository.getSnapshot().reminders.filter((r) => r.taskId === id && !r.deleted);

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Editor (AP29)', () => {
  it('zeigt die Summe der offenen Unteraufgaben als Platzhalter; eigener Wert in Stunden ersetzt sie', async () => {
    const { env, user } = setupPlanner(data());
    go('/project/P?edit=p');
    const dialog = await screen.findByRole('dialog', { name: 'Aufgabe bearbeiten' });
    const field = within(dialog).getByLabelText('Dauer (optional)') as HTMLInputElement;
    expect(field.placeholder).toBe('Summe: 2 h 30 min');
    expect(within(dialog).getByText('aus den Unteraufgaben, eigener Wert ersetzt die Summe')).toBeTruthy();
    await user.type(field, '1,5 h');
    expect(within(dialog).queryByText('aus den Unteraufgaben, eigener Wert ersetzt die Summe')).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Speichern' }));
    expect(stored(env, 'p')?.durationMin).toBe(90);
  });

  it('ohne Summe steht das Beispiel im Platzhalter; die Zeile zeigt die wirksame Dauer', async () => {
    setupPlanner(data());
    go('/project/P');
    const row = (await screen.findByRole('button', { name: /^Hausarbeit,/ })).closest('[data-task-id]') as HTMLElement;
    expect(within(row).getByText('2 h 30 min')).toBeTruthy();
    go('/project/P?edit=q');
    const dialog = await screen.findByRole('dialog', { name: 'Aufgabe bearbeiten' });
    expect((within(dialog).getByLabelText('Dauer (optional)') as HTMLInputElement).placeholder).toBe('z. B. 90, 1,5 h, 1:30');
  });

  it('meldet „1,5“ beim Speichern und speichert nicht', async () => {
    const { env, user } = setupPlanner(data());
    go('/project/P?edit=q');
    const dialog = await screen.findByRole('dialog', { name: 'Aufgabe bearbeiten' });
    await user.type(within(dialog).getByLabelText('Dauer (optional)'), '1,5');
    await user.click(within(dialog).getByRole('button', { name: 'Speichern' }));
    expect(within(dialog).getByText(DURATION_UNKNOWN)).toBeTruthy();
    expect(stored(env, 'q')?.durationMin).toBeNull();
  });

  it('Standard-Erinnerung folgt der Uhrzeit und wird gespeichert', async () => {
    const { env, user } = setupPlanner(data());
    go('/project/P?edit=q');
    const dialog = await screen.findByRole('dialog', { name: 'Aufgabe bearbeiten' });
    const deadline = within(dialog).getByRole('group', { name: 'Deadline' });
    await user.click(within(deadline).getByRole('button', { name: 'Morgen' }));
    expect(within(dialog).getByText('Erinnerungen: 1')).toBeTruthy();
    expect((within(dialog).getByLabelText('Abstand') as HTMLSelectElement).value).toBe('1440');
    await user.type(within(deadline).getByLabelText('Uhrzeit (optional)'), '14:00');
    expect((within(dialog).getByLabelText('Abstand') as HTMLSelectElement).value).toBe('60');
    await user.click(within(dialog).getByRole('button', { name: 'Speichern' }));
    expect(remindersOf(env, 'q')).toMatchObject([{ kind: 'beforeDeadline', offsetMin: 60 }]);
  });

  it('entfernte Standard-Erinnerung bleibt weg', async () => {
    const { env, user } = setupPlanner(data());
    go('/project/P?edit=q');
    const dialog = await screen.findByRole('dialog', { name: 'Aufgabe bearbeiten' });
    const deadline = within(dialog).getByRole('group', { name: 'Deadline' });
    await user.click(within(deadline).getByRole('button', { name: 'Morgen' }));
    await user.click(within(dialog).getByRole('button', { name: 'Erinnerung 1 entfernen' }));
    await user.click(within(deadline).getByRole('button', { name: 'Keine' }));
    await user.click(within(deadline).getByRole('button', { name: 'Heute' }));
    expect(within(dialog).getByText('Erinnerungen: keine')).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: 'Speichern' }));
    expect(stored(env, 'q')?.deadlineDate).toBe('2026-11-16');
    expect(remindersOf(env, 'q')).toEqual([]);
  });

  it('Einstellung aus: keine Standard-Erinnerung', async () => {
    const { user } = setupPlanner(data([settings({ defaultReminderAllDayMin: -1 })]));
    go('/project/P?edit=q');
    const dialog = await screen.findByRole('dialog', { name: 'Aufgabe bearbeiten' });
    await user.click(within(within(dialog).getByRole('group', { name: 'Deadline' })).getByRole('button', { name: 'Morgen' }));
    expect(within(dialog).getByText('Erinnerungen: keine')).toBeTruthy();
  });
});

describe('Einstellungen (W17)', () => {
  it('zwei Auswahlfelder; gespeichert wird im Einstellungs-Datensatz', async () => {
    const { env, user } = setupPlanner([{ type: 'settings', id: 'settings', createdAt: T0, updatedAt: T0, deleted: false, defaultReminderTimedMin: 45 }]);
    go('/settings');
    const allDay = (await screen.findByLabelText('Standard-Erinnerung ohne Uhrzeit')) as HTMLSelectElement;
    const timed = screen.getByLabelText('Standard-Erinnerung mit Uhrzeit') as HTMLSelectElement;
    expect(allDay.value).toBe('1440');
    // Fremder Wert (anderes Gerät) erscheint zusätzlich.
    expect(timed.value).toBe('45');
    expect([...timed.options].map((o) => o.textContent)).toEqual([
      'Aus',
      'Zur Deadline',
      '15 min vorher',
      '30 min vorher',
      '45 min vorher',
      '1 h vorher (Vorgabe)',
      '2 h vorher',
      '1 Tag vorher',
    ]);
    await user.selectOptions(allDay, '-1');
    await user.selectOptions(timed, '120');
    await user.click(within(screen.getByRole('region', { name: 'Planung' })).getByRole('button', { name: 'Speichern' }));
    const values = resolveSettings(env.repository.getSnapshot().settings);
    expect([values.defaultReminderAllDayMin, values.defaultReminderTimedMin]).toEqual([-1, 120]);
  });
});

describe('Zähler je Ordner (W19)', () => {
  it('Eingang und Projekte zeigen die Zahl offener Hauptaufgaben; 0 fehlt', async () => {
    setupPlanner(data());
    go('/inbox');
    await screen.findByRole('heading', { level: 1, name: 'Eingang' });
    const sidebar = screen.getAllByRole('navigation', { name: 'Hauptnavigation' })[0] as HTMLElement;
    expect(within(sidebar).getByRole('link', { name: 'Eingang, 1 offene Aufgabe' })).toBeTruthy();
    const uni = within(sidebar).getByRole('link', { name: 'Uni, 2 offene Aufgaben' });
    expect(uni.querySelector('.text-xs [aria-hidden="true"]')?.textContent).toBe('2');
    expect(within(sidebar).getByRole('link', { name: 'Haus' }).textContent).toBe('Haus');
  });
});

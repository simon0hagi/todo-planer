/** @vitest-environment jsdom */
/** Vorlagen (O15, AP16): speichern, daraus anlegen, verwalten – jeweils mit Rückgängig. */
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { templateFromProject, type AppRecord, type Label, type Project, type Section, type Template } from '../../core';
import { App } from '../../app/App';
import { createMemoryEnvironment } from '../../app/data/memoryEnvironment';
import { T0, task } from '../planner/logic/fixtures';
import { describeTemplate, estimateTemplateBytes, sortedTemplates, templateNameError } from './templates';

const NOW = '2026-11-23T09:00:00.000Z';

function project(id: string, name: string, patch: Partial<Project> = {}): Project {
  return { type: 'project', id, createdAt: T0, updatedAt: T0, deleted: false, name, color: 'violet', sortOrder: 1024, archived: false, viewMode: 'board', ...patch };
}
function section(id: string, projectId: string, name: string, sortOrder: number): Section {
  return { type: 'section', id, createdAt: T0, updatedAt: T0, deleted: false, projectId, name, sortOrder };
}
function label(id: string): Label {
  return { type: 'label', id, createdAt: T0, updatedAt: T0, deleted: false, name: id, color: 'blue' };
}
function template(id: string, name: string, content: Record<string, unknown>, patch: Partial<Template> = {}): Template {
  return { type: 'template', id, createdAt: T0, updatedAt: T0, deleted: false, name, content, ...patch };
}

const BASE: AppRecord[] = [
  project('P', 'Umzug'),
  project('Q', 'Anderes', { sortOrder: 4096, viewMode: 'list', color: 'teal' }),
  section('sA', 'P', 'Planen', 1024),
  section('sB', 'P', 'Packen', 2048),
  label('L1'),
  task('a', { title: 'Kartons', projectId: 'P', deadlineDate: '2026-12-01', labelIds: ['L1'], sortOrder: 1024 }),
  task('b', { title: 'Termin', projectId: 'P', sectionId: 'sA', sortOrder: 1024, priority: 2 }),
  task('b1', { title: 'Kalender', projectId: 'P', sectionId: 'sA', parentId: 'b', sortOrder: 1024 }),
  task('c', { title: 'Bücher', projectId: 'P', sectionId: 'sB', sortOrder: 1024, completedAt: NOW }),
];

function setup(hash: string, extra: AppRecord[] = []) {
  window.history.replaceState(null, '', hash);
  const env = createMemoryEnvironment({ clock: { now: () => Date.parse(NOW), zone: 'Europe/Berlin' }, initial: [...BASE, ...extra] });
  const user = userEvent.setup();
  render(<App env={env} />);
  return { env, user };
}
const snap = (env: ReturnType<typeof setup>['env']) => env.repository.getSnapshot();

beforeEach(() => localStorage.clear());
afterEach(() => cleanup());

describe('Hilfen', () => {
  it('beschreibt Vorlagen und prüft Namen', () => {
    expect(describeTemplate({ version: 1, sections: [{ key: 's1', name: 'A' }], tasks: [] })).toBe('1 Abschnitt · 0 Aufgaben');
    expect(describeTemplate({ version: 7 })).toBe('Diese Vorlage kann diese Version nicht lesen.');
    expect(templateNameError('  ')).toBe('Gib einen Namen ein.');
    expect(templateNameError('😀'.repeat(120))).toBeNull();
    expect(templateNameError('x'.repeat(121))).toBe('Der Name darf höchstens 120 Zeichen lang sein.');
    expect(sortedTemplates([template('2', 'b', {}), template('1', 'Ä', {}), template('3', 'a', {}, { deleted: true })]).map((t) => t.id)).toEqual([
      '1',
      '2',
    ]);
    expect(estimateTemplateBytes('ä', {})).toBeGreaterThan(100);
  });
});

describe('Als Vorlage speichern', () => {
  it('speichert die Struktur mit dem Projektnamen als Vorgabe, mit Rückgängig', async () => {
    const { env, user } = setup('#/project/P');
    await user.click(screen.getByRole('button', { name: 'Aktionen für Projekt Umzug' }));
    await user.click(screen.getByRole('menuitem', { name: 'Als Vorlage speichern' }));
    const dialog = await screen.findByRole('dialog', { name: 'Als Vorlage speichern' });
    const name = within(dialog).getByLabelText('Name der Vorlage') as HTMLInputElement;
    expect(name.value).toBe('Umzug');
    expect(document.activeElement).toBe(name);
    expect(within(dialog).getByText('Enthält 2 Abschnitte · 3 Aufgaben.')).toBeTruthy();
    expect(within(dialog).getByText(/Nicht übernommen werden Deadlines, Wiederholungen, Erinnerungen/)).toBeTruthy();
    await user.clear(name);
    await user.type(name, '  Umzug-Vorlage ');
    await user.click(within(dialog).getByRole('button', { name: 'Speichern' }));

    const saved = snap(env).templates;
    expect(saved).toHaveLength(1);
    expect(saved[0]?.name).toBe('Umzug-Vorlage');
    expect(saved[0]?.content).toEqual(templateFromProject(snap(env), 'P'));
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Rückgängig' }));
    expect(snap(env).templates[0]?.deleted).toBe(true);
  });

  it('lehnt einen leeren Namen ab', async () => {
    const { env, user } = setup('#/project/P');
    await user.click(screen.getByRole('button', { name: 'Aktionen für Projekt Umzug' }));
    await user.click(screen.getByRole('menuitem', { name: 'Als Vorlage speichern' }));
    const dialog = await screen.findByRole('dialog', { name: 'Als Vorlage speichern' });
    await user.clear(within(dialog).getByLabelText('Name der Vorlage'));
    await user.click(within(dialog).getByRole('button', { name: 'Speichern' }));
    expect(within(dialog).getByText('Gib einen Namen ein.')).toBeTruthy();
    expect(snap(env).templates).toHaveLength(0);
  });

  it('warnt ab 80 % und speichert über der Grenze nicht', async () => {
    const big = (id: string, n: number) => task(id, { title: id, projectId: 'Q', description: 'x'.repeat(n), sortOrder: 1 });
    // Etwa 27 KiB: Warnung, Speichern geht.
    const first = setup('#/project/Q', [big('g1', 9000), big('g2', 9000), big('g3', 9000)]);
    await first.user.click(screen.getByRole('button', { name: 'Aktionen für Projekt Anderes' }));
    await first.user.click(screen.getByRole('menuitem', { name: 'Als Vorlage speichern' }));
    let dialog = await screen.findByRole('dialog', { name: 'Als Vorlage speichern' });
    expect(dialog.textContent).toMatch(/Die Vorlage belegt 2[6-9](,\d)? von 32 KiB/);
    await first.user.click(within(dialog).getByRole('button', { name: 'Speichern' }));
    expect(snap(first.env).templates).toHaveLength(1);
    cleanup();

    // Über 32 KiB − 512 Byte: Meldung, nichts gespeichert, Dialog bleibt offen.
    const second = setup('#/project/Q', [big('g1', 9000), big('g2', 9000), big('g3', 9000), big('g4', 5000)]);
    await second.user.click(screen.getByRole('button', { name: 'Aktionen für Projekt Anderes' }));
    await second.user.click(screen.getByRole('menuitem', { name: 'Als Vorlage speichern' }));
    dialog = await screen.findByRole('dialog', { name: 'Als Vorlage speichern' });
    expect(within(dialog).getByRole('alert').textContent).toMatch(/zu groß zum Speichern \(höchstens 32 KiB\)/);
    await second.user.click(within(dialog).getByRole('button', { name: 'Speichern' }));
    expect(snap(second.env).templates).toHaveLength(0);
    expect(screen.getByRole('dialog', { name: 'Als Vorlage speichern' })).toBeTruthy();
  });
});

describe('Aus Vorlage anlegen', () => {
  const content = {
    version: 1,
    project: { color: 'violet', viewMode: 'board' },
    sections: [{ key: 's1', name: 'Planen' }],
    tasks: [
      { key: 't1', sectionKey: 's1', parentKey: null, title: 'Termin', description: '', priority: 2, labelIds: ['L1', 'Lx'], durationMin: null },
      { key: 't2', sectionKey: null, parentKey: 't1', title: 'Kalender', description: '', priority: 4, labelIds: [], durationMin: 30 },
    ],
  };

  it('legt Projekt, Abschnitte und Aufgaben am Ende der Liste an, öffnet es; Rückgängig in einem Schritt', async () => {
    const { env, user } = setup('#/projects', [template('T1', 'Umzug-Vorlage', content), template('T2', 'Alt', { version: 1 })]);
    expect(within(screen.getByRole('list', { name: 'Vorlagen' })).getByText('1 Abschnitt · 2 Aufgaben')).toBeTruthy();
    await user.click(within(screen.getByRole('main')).getByRole('button', { name: 'Aus Vorlage' }));
    const dialog = await screen.findByRole('dialog', { name: 'Aus Vorlage anlegen' });
    const select = within(dialog).getByLabelText('Vorlage') as HTMLSelectElement;
    expect(select.value).toBe('T2'); // nach Name: „Alt“ vor „Umzug-Vorlage“
    await user.selectOptions(select, 'T1');
    const name = within(dialog).getByLabelText('Projektname') as HTMLInputElement;
    expect(name.value).toBe('Umzug-Vorlage');
    await user.clear(name);
    await user.type(name, 'Umzug 2027');
    await user.click(within(dialog).getByRole('button', { name: 'Anlegen' }));

    const created = snap(env).projects.find((p) => p.name === 'Umzug 2027');
    expect(created).toMatchObject({ color: 'violet', viewMode: 'board', sortOrder: 4096 + 1024, archived: false });
    expect(window.location.hash).toBe(`#/project/${created?.id}`);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Umzug 2027');
    const sections = snap(env).sections.filter((s) => s.projectId === created?.id);
    expect(sections.map((s) => s.name)).toEqual(['Planen']);
    const tasks = snap(env).tasks.filter((t) => t.projectId === created?.id);
    expect(tasks).toHaveLength(2);
    const parent = tasks.find((t) => t.title === 'Termin');
    expect(parent).toMatchObject({ sectionId: sections[0]?.id, labelIds: ['L1'], priority: 2 });
    expect(tasks.find((t) => t.title === 'Kalender')).toMatchObject({ parentId: parent?.id, sectionId: sections[0]?.id, durationMin: 30 });

    await user.click(screen.getByRole('button', { name: 'Rückgängig' }));
    expect(snap(env).projects.find((p) => p.id === created?.id)?.deleted).toBe(true);
    expect(snap(env).sections.filter((s) => s.projectId === created?.id).every((s) => s.deleted)).toBe(true);
    expect(snap(env).tasks.filter((t) => t.projectId === created?.id).every((t) => t.deleted)).toBe(true);
  });

  it('meldet eine unlesbare Version und legt nichts an', async () => {
    const { env, user } = setup('#/projects', [template('T9', 'Neu', { version: 2, tasks: [] })]);
    expect(within(screen.getByRole('list', { name: 'Vorlagen' })).getByText('Diese Vorlage kann diese Version nicht lesen.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Aktionen für Vorlage Neu' }));
    await user.click(screen.getByRole('menuitem', { name: 'Projekt daraus anlegen' }));
    const dialog = await screen.findByRole('dialog', { name: 'Aus Vorlage anlegen' });
    expect(within(dialog).getByRole('alert').textContent).toBe('Diese Vorlage kann diese Version nicht lesen.');
    await user.click(within(dialog).getByRole('button', { name: 'Anlegen' }));
    expect(snap(env).projects).toHaveLength(2);
  });

  it('ist aus dem Dialog „Neues Projekt“ erreichbar', async () => {
    const { user } = setup('#/projects', [template('T1', 'Umzug-Vorlage', content)]);
    await user.click(within(screen.getByRole('main')).getByRole('button', { name: 'Neues Projekt' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Neues Projekt' })).getByRole('button', { name: 'Aus Vorlage …' }));
    expect(await screen.findByRole('dialog', { name: 'Aus Vorlage anlegen' })).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: 'Neues Projekt' })).toBeNull();
  });

  it('Rundlauf über die Oberfläche: speichern und anlegen ergibt dieselbe Struktur', async () => {
    const { env, user } = setup('#/project/P');
    await user.click(screen.getByRole('button', { name: 'Aktionen für Projekt Umzug' }));
    await user.click(screen.getByRole('menuitem', { name: 'Als Vorlage speichern' }));
    await user.click(within(await screen.findByRole('dialog', { name: 'Als Vorlage speichern' })).getByRole('button', { name: 'Speichern' }));
    window.location.hash = '#/projects';
    await user.click(await screen.findByRole('button', { name: 'Aktionen für Vorlage Umzug' }));
    await user.click(screen.getByRole('menuitem', { name: 'Projekt daraus anlegen' }));
    await user.click(within(await screen.findByRole('dialog', { name: 'Aus Vorlage anlegen' })).getByRole('button', { name: 'Anlegen' }));
    const copy = snap(env).projects.find((p) => p.id !== 'P' && p.name === 'Umzug');
    expect(copy).toBeDefined();
    expect(templateFromProject(snap(env), copy!.id)).toEqual(templateFromProject(snap(env), 'P'));
  });
});

describe('Vorlagen verwalten', () => {
  it('benennt um und löscht mit Rückgängig', async () => {
    const { env, user } = setup('#/projects', [template('T1', 'Alt', { version: 1 })]);
    await user.click(screen.getByRole('button', { name: 'Aktionen für Vorlage Alt' }));
    await user.click(screen.getByRole('menuitem', { name: 'Umbenennen' }));
    const dialog = await screen.findByRole('dialog', { name: 'Vorlage umbenennen' });
    await user.clear(within(dialog).getByLabelText('Name'));
    await user.type(within(dialog).getByLabelText('Name'), 'Neu');
    await user.click(within(dialog).getByRole('button', { name: 'Speichern' }));
    expect(snap(env).templates[0]?.name).toBe('Neu');
    expect(snap(env).templates[0]?.content).toEqual({ version: 1 });

    await user.click(screen.getByRole('button', { name: 'Aktionen für Vorlage Neu' }));
    await user.click(screen.getByRole('menuitem', { name: 'Löschen' }));
    expect(snap(env).templates[0]?.deleted).toBe(true);
    expect(screen.getByText(/Noch keine Vorlagen/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Rückgängig' }));
    expect(snap(env).templates[0]?.deleted).toBe(false);
  });
});

/** @vitest-environment jsdom */
/** Papierkorb (O18, AP20): Zeilen, Wiederherstellen mit Rückgängig, Endgültig löschen, Leeren, Seiten, Navigation. */
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { deleteCascade, type AppRecord, type Project, type Reminder, type Task } from '../../core';
import { App } from '../../app/App';
import { createMemoryEnvironment } from '../../app/data/memoryEnvironment';
import { T0, task } from '../planner/logic/fixtures';
import { confirmEmptyText, deletedText } from './logic';

const NOW = '2026-11-25T12:00:00.000Z'; // Mittwoch, 13:00 in Berlin

function project(id: string, name: string, patch: Partial<Project> = {}): Project {
  return { type: 'project', id, createdAt: T0, updatedAt: T0, deleted: false, name, color: 'teal', sortOrder: 1024, archived: false, viewMode: 'list', ...patch };
}
function reminder(id: string, taskId: string, patch: Partial<Reminder> = {}): Reminder {
  return { type: 'reminder', id, createdAt: T0, updatedAt: T0, deleted: false, taskId, kind: 'absolute', at: '2026-12-01T08:00:00.000Z', offsetMin: null, ...patch };
}
const gone = (at: string, by: string) => ({ deleted: true, deletedWith: by, updatedAt: at });

function setup(initial: AppRecord[], hash = '/trash') {
  window.history.replaceState(null, '', `#${hash}`);
  const env = createMemoryEnvironment({ clock: { now: () => Date.parse(NOW), zone: 'Europe/Berlin' }, initial });
  const user = userEvent.setup();
  render(<App env={env} />);
  return { env, user };
}
type Env = ReturnType<typeof setup>['env'];
const stored = (env: Env, id: string) => env.repository.getSnapshot().tasks.find((t) => t.id === id) as Task | undefined;
const raw = (env: Env, id: string) => env.repository.rawRecords().find((r) => r.id === id);
const trashList = () => screen.queryByRole('list', { name: 'Papierkorb' });
const rowOf = (id: string) => document.querySelector(`[data-trash-id="${id}"]`) as HTMLElement;

/** Projekt „Uni“ mit Abschnitt, Aufgabe mit Unteraufgabe und Erinnerung; vorher eine Aufgabe allein gelöscht. */
function data(): AppRecord[] {
  const at = '2026-11-25T10:00:00.000Z';
  return [
    project('P', 'Uni', gone(at, 'P')),
    { type: 'section', id: 'S', createdAt: T0, updatedAt: at, deleted: true, deletedWith: 'P', projectId: 'P', name: 'Woche 1', sortOrder: 1024 },
    task('a', { title: 'Referat', projectId: 'P', sectionId: 'S', ...gone(at, 'P') }),
    task('b', { title: 'Folien', projectId: 'P', sectionId: 'S', parentId: 'a', ...gone(at, 'P') }),
    reminder('r', 'b', gone(at, 'P')),
    task('c', { title: 'Quellen', projectId: 'P', sectionId: 'S', parentId: 'a', ...gone('2026-11-24T09:00:00.000Z', 'c') }),
    task('e', { title: 'Einkaufen', ...gone('2026-11-20T09:00:00.000Z', 'e') }),
    task('old', { title: 'Uralt', ...gone('2026-10-01T09:00:00.000Z', 'old') }),
    task('live', { title: 'Offen' }),
  ];
}

afterEach(() => {
  cleanup();
});

describe('Hilfen', () => {
  it('nennt heute und gestern mit Uhrzeit, sonst das Datum', () => {
    expect(deletedText('2026-11-25T10:00:00.000Z', '2026-11-25', 'Europe/Berlin')).toBe('Gelöscht Heute 11:00');
    expect(deletedText('2026-11-24T09:00:00.000Z', '2026-11-25', 'Europe/Berlin')).toBe('Gelöscht Gestern 10:00');
    expect(deletedText('2026-11-20T09:00:00.000Z', '2026-11-25', 'Europe/Berlin')).toBe('Gelöscht Fr., 20. Nov.');
    expect(confirmEmptyText(3)).toBe('Alle 3 Einträge endgültig löschen? Das lässt sich nicht rückgängig machen.');
  });
});

describe('Papierkorb', () => {
  it('zeigt den Leertext ohne „Papierkorb leeren“', async () => {
    setup([task('live')]);
    expect(await screen.findByText('Der Papierkorb ist leer')).toBeTruthy();
    expect(screen.getByText('Gelöschtes bleibt 30 Tage im Papierkorb.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Papierkorb leeren/ })).toBeNull();
  });

  it('zeigt Wurzeln der letzten 30 Tage, die neuesten zuerst, mit Nebenangaben', async () => {
    setup(data());
    await screen.findByRole('heading', { level: 1, name: 'Papierkorb' });
    const items = within(trashList() as HTMLElement).getAllByRole('listitem');
    expect(items.map((li) => li.querySelector('[data-trash-id]')?.getAttribute('data-trash-id'))).toEqual(['P', 'c', 'e']);
    expect(within(rowOf('P')).getByText('2 Aufgaben')).toBeTruthy();
    expect(within(rowOf('P')).getByText('Gelöscht Heute 11:00')).toBeTruthy();
    // Unteraufgabe: Projekt gelöscht → Eingang, „in: <Elternaufgabe>“
    expect(within(rowOf('c')).getByText('Eingang')).toBeTruthy();
    expect(within(rowOf('c')).getByText('in: Referat')).toBeTruthy();
    expect(within(rowOf('e')).getByText('Gelöscht Fr., 20. Nov.')).toBeTruthy();
    // Nur lesbar: kein Editor-Knopf, nur die zwei Aktionen.
    expect(within(rowOf('e')).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([
      'Wiederherstellen: Einkaufen',
      'Endgültig löschen: Einkaufen',
    ]);
    expect(screen.queryByText('Uralt')).toBeNull();
  });

  it('nennt „mit n Unteraufgaben“ bei einer Aufgabe mit Unteraufgaben in der Gruppe', async () => {
    setup([task('t', { title: 'Haupt', ...gone(NOW, 't') }), task('s', { parentId: 't', ...gone(NOW, 't') })]);
    expect(await within(await screen.findByRole('list', { name: 'Papierkorb' })).findByText('mit 1 Unteraufgabe')).toBeTruthy();
  });

  it('Wiederherstellen holt die Gruppe zurück, Rückgängig löscht sie wieder mit deletedWith', async () => {
    const { env, user } = setup(data());
    await user.click(await screen.findByRole('button', { name: 'Wiederherstellen: Uni' }));
    expect(await screen.findByText('Wiederhergestellt', { selector: '[role="status"] span' })).toBeTruthy();
    expect(stored(env, 'a')).toMatchObject({ deleted: false, sectionId: 'S' });
    expect(stored(env, 'a')).not.toHaveProperty('deletedWith');
    expect(env.repository.getSnapshot().reminders[0]?.deleted).toBe(false);
    expect(stored(env, 'c')?.deleted).toBe(true); // vorher allein gelöscht: bleibt
    await waitFor(() => expect(rowOf('P')).toBeNull());

    await user.click(screen.getByRole('button', { name: 'Rückgängig' }));
    await waitFor(() => expect(stored(env, 'a')).toMatchObject({ deleted: true, deletedWith: 'P' }));
    expect(env.repository.getSnapshot().projects[0]).toMatchObject({ deleted: true, deletedWith: 'P' });
    expect(await screen.findByRole('button', { name: 'Wiederherstellen: Uni' })).toBeTruthy();
  });

  it('Wiederherstellen einer Unteraufgabe holt die gelöschte Elternaufgabe mit und sagt es', async () => {
    const at = '2026-11-25T10:00:00.000Z';
    const { env, user } = setup([
      task('a', { title: 'Referat', ...gone(at, 'a') }),
      task('b', { title: 'Folien', parentId: 'a', ...gone(at, 'a') }),
      task('c', { title: 'Quellen', parentId: 'a', ...gone('2026-11-24T09:00:00.000Z', 'c') }),
    ]);
    await user.click(await screen.findByRole('button', { name: 'Wiederherstellen: Quellen' }));
    expect(await screen.findByText('Wiederhergestellt, mit „Referat“', { selector: '[role="status"] span' })).toBeTruthy();
    expect(['a', 'b', 'c'].map((id) => stored(env, id)?.deleted)).toEqual([false, false, false]);
  });

  it('Endgültig löschen fragt nach (Abbrechen hat den Fokus) und macht nur die Gruppe zu Grabsteinen', async () => {
    const { env, user } = setup(data());
    await user.click(await screen.findByRole('button', { name: 'Endgültig löschen: Uni' }));
    const dialog = await screen.findByRole('dialog', { name: 'Endgültig löschen' });
    expect(within(dialog).getByText('„Uni“ endgültig löschen? Das lässt sich nicht rückgängig machen.')).toBeTruthy();
    expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Abbrechen' }));
    await user.click(within(dialog).getByRole('button', { name: 'Abbrechen' }));
    expect(raw(env, 'P')).toHaveProperty('name', 'Uni');

    await user.click(screen.getByRole('button', { name: 'Endgültig löschen: Uni' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Endgültig löschen' }));
    await waitFor(() => expect(rowOf('P')).toBeNull());
    for (const id of ['P', 'S', 'a', 'b', 'r']) {
      expect(Object.keys(raw(env, id) ?? {}).sort()).toEqual(['createdAt', 'deleted', 'id', 'type', 'updatedAt']);
    }
    // Andere Wurzeln bleiben unberührt, die allein gelöschte Unteraufgabe auch.
    expect(raw(env, 'c')).toHaveProperty('title', 'Quellen');
    expect(rowOf('c')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Rückgängig' })).toBeNull();
    expect(await screen.findByText('Endgültig gelöscht', { selector: '[role="status"] span' })).toBeTruthy();

    // Wiederherstellen der Unteraufgabe ohne Elternaufgabe: eigenständig.
    await user.click(screen.getByRole('button', { name: 'Wiederherstellen: Quellen' }));
    await waitFor(() => expect(stored(env, 'c')).toMatchObject({ deleted: false, parentId: null }));
  });

  it('Papierkorb leeren betrifft alle Einträge, ältere Löschungen bleiben', async () => {
    const { env, user } = setup(data());
    await user.click(await screen.findByRole('button', { name: 'Papierkorb leeren' }));
    const dialog = await screen.findByRole('dialog', { name: 'Papierkorb leeren' });
    expect(within(dialog).getByText('Alle 3 Einträge endgültig löschen? Das lässt sich nicht rückgängig machen.')).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: 'Endgültig löschen' }));
    expect(await screen.findByText('Der Papierkorb ist leer')).toBeTruthy();
    expect(env.repository.getSnapshot().tasks.map((t) => t.id).sort()).toEqual(['live', 'old']);
    expect(raw(env, 'old')).toHaveProperty('title', 'Uralt');
  });

  it('Rundlauf löschen → wiederherstellen ergibt dieselben Datensätze bis auf updatedAt', async () => {
    const initial: AppRecord[] = [
      project('P', 'Uni'),
      { type: 'section', id: 'S', createdAt: T0, updatedAt: T0, deleted: false, projectId: 'P', name: 'Woche 1', sortOrder: 1024 },
      task('a', { title: 'Referat', projectId: 'P', sectionId: 'S' }),
      task('b', { title: 'Folien', projectId: 'P', sectionId: 'S', parentId: 'a' }),
      reminder('r', 'b'),
    ];
    const { env, user } = setup(initial);
    const strip = () => env.repository.rawRecords().map((r): Record<string, unknown> => ({ ...r, updatedAt: '' })).sort((x, y) => (String(x.id) < String(y.id) ? -1 : 1));
    const before = strip();
    await env.repository.write(deleteCascade(env.repository.getSnapshot(), 'P'));
    await user.click(await screen.findByRole('button', { name: 'Wiederherstellen: Uni' }));
    await waitFor(() => expect(strip()).toEqual(before));
  });

  it('lädt seitenweise je 50 nach', async () => {
    const many = Array.from({ length: 60 }, (_, i) => task(`t${String(i).padStart(2, '0')}`, gone(NOW, `t${String(i).padStart(2, '0')}`)));
    const { user } = setup(many);
    await screen.findByRole('list', { name: 'Papierkorb' });
    expect(within(trashList() as HTMLElement).getAllByRole('listitem')).toHaveLength(50);
    await user.click(screen.getByRole('button', { name: 'Mehr laden, 50 von 60 angezeigt' }));
    expect(within(trashList() as HTMLElement).getAllByRole('listitem')).toHaveLength(60);
    expect(screen.queryByRole('button', { name: /^Mehr laden/ })).toBeNull();
  });

  it('aktualisiert sich bei Datenänderungen', async () => {
    const { env } = setup([task('t', { title: 'Später' })]);
    expect(await screen.findByText('Der Papierkorb ist leer')).toBeTruthy();
    await env.repository.write(deleteCascade(env.repository.getSnapshot(), 't'));
    expect(await screen.findByRole('button', { name: 'Wiederherstellen: Später' })).toBeTruthy();
  });

  it('Einstellungen, „Mehr“ und Befehlspalette führen hin; ein Kürzel gibt es nicht', async () => {
    const { user } = setup([], '/settings');
    await screen.findByRole('heading', { level: 1, name: 'Einstellungen' });
    // AP27 (W8): nicht mehr in der Seitenleiste, sondern oben in den Einstellungen
    const sidebar = screen.getAllByRole('navigation', { name: 'Hauptnavigation' })[0] as HTMLElement;
    expect(within(sidebar).queryByRole('link', { name: 'Papierkorb' })).toBeNull();
    const archive = screen.getByRole('region', { name: 'Erledigt und Papierkorb' });
    const links = within(archive).getAllByRole('link').map((l) => l.getAttribute('href'));
    expect(links).toEqual(['#/completed', '#/trash']);
    await user.keyboard('{Control>}k{/Control}');
    const option = await screen.findByRole('option', { name: /Papierkorb/ });
    expect(option.textContent).not.toMatch(/g /);
    await user.keyboard('papierk{Enter}');
    expect(window.location.hash).toBe('#/trash');
    expect(await screen.findByRole('heading', { level: 1, name: 'Papierkorb' })).toBeTruthy();
    window.history.replaceState(null, '', '#/more');
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    const more = await screen.findByRole('list', { name: 'Weitere Ansichten' });
    expect(within(more).getByRole('link', { name: 'Papierkorb' }).getAttribute('href')).toBe('#/trash');
  });
});

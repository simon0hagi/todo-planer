/** @vitest-environment jsdom */
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from './App';
import { Boot } from './Boot';
import { createSyncedEnvironment, type SyncedEnvironment } from './data/syncedEnvironment';

/** Oberfläche über der echten Datenhaltung (Dexie auf `fake-indexeddb`), ohne Netz. */
const open: SyncedEnvironment[] = [];

function start(idb: IDBFactory): SyncedEnvironment {
  const fetch = () => Promise.reject(new TypeError('kein Netz im Test'));
  const synced = createSyncedEnvironment({ indexedDB: idb, IDBKeyRange, locks: null, databaseName: 'boot-test', fetch });
  open.push(synced);
  return synced;
}

afterEach(async () => {
  cleanup();
  await Promise.all(open.splice(0).map((s) => s.close()));
});

describe('Start mit lokaler Datenbank', () => {
  it('zeigt die Oberfläche nach dem Laden, speichert dauerhaft und fügt Demo-Daten nur auf Wunsch ein', async () => {
    const idb = new IDBFactory();
    window.history.replaceState(null, '', '#/inbox');
    const first = start(idb);
    const user = userEvent.setup();
    const view = render(
      <Boot ready={first.ready}>
        <App env={first.env} />
      </Boot>,
    );
    // Bis die Datenbank gelesen ist: ruhiger Zustand ohne Inhalt.
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(await screen.findByText(/Dein Eingang ist leer/)).toBeTruthy();
    expect(first.env.repository.getSnapshot().tasks).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'Neue Aufgabe' }));
    await user.type(screen.getByLabelText('Titel'), 'Bleibt gespeichert');
    await user.click(screen.getByRole('button', { name: 'Anlegen' }));
    const list = await screen.findByRole('list', { name: 'Aufgaben im Eingang' });
    expect(within(list).getByText('Bleibt gespeichert')).toBeTruthy();
    expect(first.env.sync.getStatus()).toMatchObject({ state: 'unpaired', pendingCount: 1 });

    // „Neu laden“: neue Verbindung zur selben Datenbank.
    view.unmount();
    await first.close();
    open.length = 0;
    const second = start(idb);
    render(
      <Boot ready={second.ready}>
        <App env={second.env} />
      </Boot>,
    );
    expect(await screen.findByText('Bleibt gespeichert')).toBeTruthy();

    // Demo-Daten: erst nach Rückfrage, dann in derselben Datenbank.
    await user.click(screen.getAllByRole('link', { name: 'Einstellungen' })[0]!);
    await user.click(screen.getByRole('button', { name: 'Demo-Daten einfügen' }));
    expect(second.env.repository.getSnapshot().projects).toHaveLength(0);
    const dialog = screen.getByRole('dialog', { name: 'Demo-Daten einfügen?' });
    await user.click(within(dialog).getByRole('button', { name: 'Einfügen' }));
    expect(await screen.findByText('Demo-Daten eingefügt')).toBeTruthy();
    expect(second.env.repository.getSnapshot().projects.length).toBeGreaterThan(0);
  });

  it('meldet verständlich, wenn die Datenbank nicht geöffnet werden kann', async () => {
    render(
      <Boot ready={Promise.reject(new Error('gesperrt'))}>
        <p>Inhalt</p>
      </Boot>,
    );
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Die Daten lassen sich nicht öffnen' })).toBeTruthy();
    expect(screen.queryByText('Inhalt')).toBeNull();
  });
});

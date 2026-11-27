/** @vitest-environment jsdom */
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../app/App';
import { createMemoryEnvironment } from '../../app/data/memoryEnvironment';
import { navigate } from '../../app/router';
import { browserNotificationApi, createAskedFlag } from './browser';
import { NotifyProvider } from './context';
import { openTaskFromNotification } from './NotificationHost';
import { NotificationSettingsCard } from './PermissionUi';
import { FakeNotificationApi, fakeNotifyEnvironment, memoryStorage, reminder, task } from './testing';

afterEach(cleanup);
beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, '', '#/today');
});

describe('browserNotificationApi', () => {
  function fakeWindow(permission: NotificationPermission, answer: NotificationPermission = 'granted', isSecureContext = true) {
    const created: { title: string; options: NotificationOptions | undefined }[] = [];
    class N {
      static permission = permission;
      static requestPermission = vi.fn(() => {
        N.permission = answer;
        return Promise.resolve(answer);
      });
      onclick = null;
      onclose = null;
      constructor(title: string, options?: NotificationOptions) {
        created.push({ title, options });
      }
      close() {}
    }
    return { win: { isSecureContext, Notification: N as never }, N, created };
  }

  it('Zustände: erlaubt, blockiert, offen, nicht unterstützt, keine sichere Verbindung', () => {
    expect(browserNotificationApi(fakeWindow('granted').win).permission()).toBe('granted');
    expect(browserNotificationApi(fakeWindow('denied').win).permission()).toBe('denied');
    expect(browserNotificationApi(fakeWindow('default').win).permission()).toBe('default');
    expect(browserNotificationApi({ isSecureContext: true }).permission()).toBe('unsupported');
    expect(browserNotificationApi(fakeWindow('default', 'granted', false).win).permission()).toBe('insecure');
  });

  it('fragt nur im Zustand „offen“ und liefert das Ergebnis', async () => {
    const open = fakeWindow('default', 'denied');
    await expect(browserNotificationApi(open.win).request()).resolves.toBe('denied');
    expect(open.N.requestPermission).toHaveBeenCalledTimes(1);
    const denied = fakeWindow('denied');
    await expect(browserNotificationApi(denied.win).request()).resolves.toBe('denied');
    expect(denied.N.requestPermission).not.toHaveBeenCalled();
  });

  it('zeigt mit tag, Text und Sprache', () => {
    const w = fakeWindow('granted');
    browserNotificationApi(w.win).show('Titel', { body: 'Text', tag: 'r1' });
    expect(w.created).toEqual([{ title: 'Titel', options: { body: 'Text', tag: 'r1', lang: 'de' } }]);
  });
});

describe('Einmal-Abfrage', () => {
  it('Merker übersteht Speicherfehler', () => {
    const flag = createAskedFlag({
      getItem: () => {
        throw new Error('x');
      },
      setItem: () => {
        throw new Error('x');
      },
    });
    expect(flag.get()).toBe(false);
    flag.set();
    expect(flag.get()).toBe(true);
  });
});

describe('Einstellungen „Benachrichtigungen“', () => {
  function renderCard(api: FakeNotificationApi) {
    const env = fakeNotifyEnvironment(api);
    render(
      <NotifyProvider value={env}>
        <NotificationSettingsCard />
      </NotifyProvider>,
    );
    return screen.getByRole('region', { name: 'Benachrichtigungen' });
  }

  it('offen: „Erlauben“ fragt und zeigt danach „Erlaubt“', async () => {
    const api = new FakeNotificationApi('default');
    const card = renderCard(api);
    expect(within(card).getByText('Noch nicht erlaubt')).toBeTruthy();
    expect(within(card).getByText(/nur, solange die Website in einem Tab geöffnet ist/)).toBeTruthy();
    await userEvent.setup().click(within(card).getByRole('button', { name: 'Erlauben' }));
    expect(api.requests).toBe(1);
    expect(within(card).getByText('Erlaubt')).toBeTruthy();
    expect(within(card).getByRole('status').textContent).toBe('Benachrichtigungen sind erlaubt.');
    expect(within(card).queryByRole('button', { name: 'Erlauben' })).toBeNull();
  });

  it('abgelehnt: „Blockiert“ mit Hinweis, wie man es wieder erlaubt', async () => {
    const api = new FakeNotificationApi('default');
    api.answer = 'denied';
    const card = renderCard(api);
    await userEvent.setup().click(within(card).getByRole('button', { name: 'Erlauben' }));
    expect(within(card).getByText('Blockiert')).toBeTruthy();
    expect(within(card).getByText(/Adressleiste/)).toBeTruthy();
  });

  it('nicht unterstützt und keine sichere Verbindung', () => {
    const card1 = renderCard(new FakeNotificationApi('unsupported'));
    expect(within(card1).getByText('Nicht unterstützt')).toBeTruthy();
    cleanup();
    const card2 = renderCard(new FakeNotificationApi('insecure'));
    expect(within(card2).getByText('Keine sichere Verbindung')).toBeTruthy();
    expect(within(card2).getByText(/https:\/\//)).toBeTruthy();
    expect(within(card2).queryByRole('button')).toBeNull();
  });

  it('übernimmt Änderungen außerhalb der Seite nach refresh()', () => {
    const api = new FakeNotificationApi('granted');
    const env = fakeNotifyEnvironment(api);
    render(
      <NotifyProvider value={env}>
        <NotificationSettingsCard />
      </NotifyProvider>,
    );
    expect(screen.getByText('Erlaubt')).toBeTruthy();
    api.state = 'denied';
    act(() => env.permission.refresh());
    expect(screen.getByText('Blockiert')).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------

const NOW = Date.parse('2026-11-23T10:00:00.000Z');

function renderApp(api: FakeNotificationApi, initial: unknown[] = [], hash = '/today') {
  window.history.replaceState(null, '', `#${hash}`);
  const env = createMemoryEnvironment({ clock: { now: () => Date.now(), zone: 'Europe/Berlin' }, initial });
  const notify = fakeNotifyEnvironment(api, memoryStorage());
  render(<App env={env} notify={notify} />);
  return { env, notify };
}

describe('Editor', () => {
  it('fragt beim ersten Anlegen einer Erinnerung genau einmal; Hinweis mit „Erlauben“', async () => {
    const api = new FakeNotificationApi('default');
    api.answer = 'default'; // Abfrage geschlossen, ohne zu entscheiden
    // Im Eingang ohne vorbelegte Deadline, also ohne Standard-Erinnerung (W17).
    renderApp(api, [], '/inbox');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Neue Aufgabe' }));
    const dialog = screen.getByRole('dialog', { name: 'Neue Aufgabe' });
    expect(within(dialog).queryByText(/noch nicht erlaubt/)).toBeNull();
    await user.click(within(dialog).getByText(/Erinnerungen: keine/));
    await user.click(within(dialog).getByRole('button', { name: 'Erinnerung hinzufügen' }));
    expect(api.requests).toBe(1);
    expect(within(dialog).getByText(/Benachrichtigungen sind noch nicht erlaubt/)).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: 'Erinnerung hinzufügen' }));
    expect(api.requests).toBe(1);
    // Danach nur noch über „Erlauben“.
    api.answer = 'granted';
    await user.click(within(dialog).getByRole('button', { name: 'Erlauben' }));
    expect(api.requests).toBe(2);
    expect(within(dialog).getByText(/Erscheint als Benachrichtigung, solange die Website in einem Tab geöffnet ist/)).toBeTruthy();
  });

  it('schon erlaubt: keine Abfrage', async () => {
    const api = new FakeNotificationApi('granted');
    renderApp(api, [], '/inbox');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Neue Aufgabe' }));
    await user.click(screen.getByText(/Erinnerungen: keine/));
    await user.click(screen.getByRole('button', { name: 'Erinnerung hinzufügen' }));
    expect(api.requests).toBe(0);
  });

  it('Standard-Erinnerung (W17): fragt beim Setzen der Deadline', async () => {
    const api = new FakeNotificationApi('default');
    api.answer = 'default';
    renderApp(api, [], '/inbox');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Neue Aufgabe' }));
    const dialog = screen.getByRole('dialog', { name: 'Neue Aufgabe' });
    const deadline = within(dialog).getByRole('group', { name: 'Deadline' });
    await user.click(within(deadline).getByRole('button', { name: 'Morgen' }));
    expect(within(dialog).getByText('Erinnerungen: 1')).toBeTruthy();
    expect(api.requests).toBe(1);
  });

  it('Standard-Erinnerung (W17): vorbelegte Deadline in Heute fragt beim Anlegen', async () => {
    const api = new FakeNotificationApi('default');
    api.answer = 'default';
    renderApp(api);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Neue Aufgabe' }));
    const dialog = screen.getByRole('dialog', { name: 'Neue Aufgabe' });
    expect(within(dialog).getByText('Erinnerungen: 1')).toBeTruthy();
    expect(api.requests).toBe(0);
    await user.type(within(dialog).getByLabelText('Titel'), 'Einkaufen');
    await user.click(within(dialog).getByRole('button', { name: 'Anlegen' }));
    expect(api.requests).toBe(1);
  });

  it('Einstellungsseite zeigt den Abschnitt', () => {
    renderApp(new FakeNotificationApi('denied'), [], '/settings');
    const card = screen.getByRole('region', { name: 'Benachrichtigungen' });
    expect(within(card).getByText('Blockiert')).toBeTruthy();
  });
});

describe('Klick auf eine Benachrichtigung', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('öffnet die Aufgabe im Editor, die aktuelle Ansicht bleibt', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const api = new FakeNotificationApi('granted');
    renderApp(api, [task('t', { title: 'Steuer abgeben' }), reminder('r', 't', { at: new Date(NOW + 60_000).toISOString() })], '/inbox');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(api.shown).toHaveLength(1);
    const focus = vi.spyOn(window, 'focus').mockImplementation(() => undefined);
    act(() => api.shown[0]!.click());
    expect(focus).toHaveBeenCalledTimes(1);
    focus.mockRestore();
    expect(window.location.hash).toBe('#/inbox?edit=t');
    expect(screen.getByRole('dialog', { name: 'Aufgabe bearbeiten' })).toBeTruthy();
  });

  it('gelöschte oder unbekannte Aufgabe: nichts öffnen', () => {
    act(() => navigate('/today'));
    expect(openTaskFromNotification(() => false, 'x')).toBe(false);
    expect(window.location.hash).toBe('#/today');
    expect(openTaskFromNotification(() => true, 'a b')).toBe(true);
    expect(window.location.hash).toBe('#/today?edit=a+b');
  });
});

/** @vitest-environment jsdom */
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DataProvider } from './data/context';
import { createMemoryEnvironment } from './data/memoryEnvironment';
import { SyncIndicator } from './Shell';

const NOW = '2026-11-24T10:00:00.000Z';

function setup() {
  window.history.replaceState(null, '', '#/today');
  const env = createMemoryEnvironment({ clock: { now: () => Date.parse(NOW), zone: 'Europe/Berlin' } });
  const user = userEvent.setup();
  render(
    <DataProvider value={env}>
      <SyncIndicator />
    </DataProvider>,
  );
  return { env, user };
}

beforeEach(() => {
  localStorage.clear();
});
afterEach(cleanup);

describe('Sync-Symbol (AP24, W1)', () => {
  it('ist eine Schaltfläche, die gekoppelt sofort abgleicht', async () => {
    const { env, user } = setup();
    act(() => env.sync.setStatus({ state: 'idle' }));
    const button = screen.getByRole('button', { name: 'Jetzt abgleichen. Status: Abgeglichen' });
    expect(button.tagName).toBe('BUTTON');
    expect(button.getAttribute('title')).toBe('Jetzt abgleichen');
    const before = env.sync.syncRequests;
    await user.click(button);
    expect(env.sync.syncRequests).toBe(before + 1);
    expect(window.location.hash).toBe('#/today');
  });

  it('gleicht auch nach einem Fehler per Klick ab', async () => {
    const { env, user } = setup();
    act(() => env.sync.setStatus({ state: 'error', lastError: 'network' }));
    const button = screen.getByRole('button', { name: /^Jetzt abgleichen\. Status: Abgleich fehlgeschlagen\./ });
    const before = env.sync.syncRequests;
    await user.click(button);
    expect(env.sync.syncRequests).toBe(before + 1);
    expect(window.location.hash).toBe('#/today');
  });

  it('startet keinen zweiten Abgleich, solange einer läuft', async () => {
    const { env, user } = setup();
    act(() => env.sync.setStatus({ state: 'syncing' }));
    const button = screen.getByRole('button', { name: 'Jetzt abgleichen. Status: Gleicht ab' });
    expect(button.querySelector('svg')?.getAttribute('class') ?? '').toContain('animate-spin');
    const before = env.sync.syncRequests;
    await user.click(button);
    await user.click(button);
    expect(env.sync.syncRequests).toBe(before);
    expect(window.location.hash).toBe('#/today');
  });

  it('führt nicht gekoppelt in die Einstellungen und gleicht nicht ab', async () => {
    const { env, user } = setup();
    expect(env.sync.getStatus().state).toBe('unpaired');
    const button = screen.getByRole('button', { name: 'Nicht gekoppelt. Einstellungen öffnen' });
    const before = env.sync.syncRequests;
    await user.click(button);
    expect(window.location.hash).toBe('#/settings');
    expect(env.sync.syncRequests).toBe(before);
  });

  it('ist per Tastatur bedienbar', async () => {
    const { env, user } = setup();
    act(() => env.sync.setStatus({ state: 'idle' }));
    const before = env.sync.syncRequests;
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Jetzt abgleichen/ }));
    await user.keyboard('{Enter}');
    expect(env.sync.syncRequests).toBe(before + 1);
  });
});

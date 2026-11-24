/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DataProvider } from '../app/data/context';
import { SyncIndicator } from '../app/Shell';
import { TEST_KEY, createDevice, startDevServer, type Device, type DeviceOptions, type DevServer } from './testing/helpers';

/**
 * AP24 (W1): Das Sync-Symbol gegen die echte Sync-Umsetzung und den Testserver. Ein Klick schickt
 * eine `sync`-Anfrage; läuft schon ein Abgleich, schickt ein weiterer Klick nichts.
 */
vi.setConfig({ testTimeout: 30_000 });

const servers: DevServer[] = [];
const devices: Device[] = [];

afterEach(async () => {
  cleanup();
  await Promise.all(devices.splice(0).map((d) => d.store.close()));
  await Promise.all(servers.splice(0).map((s) => s.stop()));
});

async function pairedDevice(options: DeviceOptions = {}): Promise<Device> {
  const s = await startDevServer();
  servers.push(s);
  const d = createDevice(options);
  devices.push(d);
  expect(await d.store.sync.pair(s.url, TEST_KEY)).toEqual({ ok: true });
  await vi.waitFor(() => {
    expect(d.store.sync.getStatus().state).toBe('idle');
    expect(d.store.sync.getStatus().lastSyncAt).not.toBeNull();
  });
  return d;
}

function renderIndicator(d: Device) {
  render(
    <DataProvider value={{ repository: d.store.repository, sync: d.store.sync, clock: { now: d.clock.now, zone: 'Europe/Berlin' } }}>
      <SyncIndicator />
    </DataProvider>,
  );
}

const syncCount = (d: Device) => d.requests.filter((r) => r.action === 'sync').length;

describe('Sync-Symbol mit echtem Abgleich', () => {
  it('ein Klick schickt sofort eine sync-Anfrage', async () => {
    const d = await pairedDevice();
    renderIndicator(d);
    const before = syncCount(d);
    fireEvent.click(screen.getByRole('button', { name: 'Jetzt abgleichen. Status: Abgeglichen' }));
    await vi.waitFor(() => expect(syncCount(d)).toBe(before + 1));
    await vi.waitFor(() => expect(d.store.sync.getStatus().state).toBe('idle'));
  });

  it('ein Klick während eines laufenden Abgleichs schickt nichts', async () => {
    let hold = false;
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const d = await pairedDevice({
      intercept: async (body) => {
        if (hold && body.action === 'sync') await held;
        return undefined;
      },
    });
    renderIndicator(d);
    hold = true;
    const before = syncCount(d);
    fireEvent.click(screen.getByRole('button', { name: /^Jetzt abgleichen/ }));
    await vi.waitFor(() => screen.getByRole('button', { name: 'Jetzt abgleichen. Status: Gleicht ab' }));
    expect(syncCount(d)).toBe(before + 1);

    fireEvent.click(screen.getByRole('button', { name: 'Jetzt abgleichen. Status: Gleicht ab' }));
    fireEvent.click(screen.getByRole('button', { name: 'Jetzt abgleichen. Status: Gleicht ab' }));
    act(() => release());
    await vi.waitFor(() => screen.getByRole('button', { name: 'Jetzt abgleichen. Status: Abgeglichen' }));
    // Auch nach dem Ende wird kein zweiter Abgleich nachgeholt.
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(syncCount(d)).toBe(before + 1);
    expect(d.maxConcurrent()).toBe(1);
  });
});

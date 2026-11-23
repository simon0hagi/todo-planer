/** Aufbau für Komponententests des Planers (nur in Tests verwendet). */
import { act, render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { App } from '../../app/App';
import { createMemoryEnvironment } from '../../app/data/memoryEnvironment';
import { navigate } from '../../app/router';

/** Feste Uhr: Montag, 2026-11-16, 10:00 in Berlin (nicht vom heutigen Datum abhängig). */
export const NOW = '2026-11-16T09:00:00.000Z';
export const ZONE = 'Europe/Berlin';

/** Breite Ansicht vortäuschen (jsdom kennt kein `matchMedia`). */
export function mockWide(wide: boolean): void {
  vi.stubGlobal(
    'matchMedia',
    (query: string) =>
      ({
        matches: wide,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
}

export function setupPlanner(initial: unknown[] = [], now = NOW) {
  window.history.replaceState(null, '', '#/planner');
  const clock = { now: () => Date.parse(now), zone: ZONE };
  const env = createMemoryEnvironment({ clock, initial });
  const user = userEvent.setup();
  const view = render(<App env={env} />);
  return { env, user, view };
}

export function go(path: string) {
  act(() => navigate(path));
}

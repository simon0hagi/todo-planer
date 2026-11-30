/** @vitest-environment jsdom */
/** Anmeldung des Service Workers und Leiste „Neue Version verfügbar“ (docs/OPERATIONS.md). */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyUpdate,
  getWaitingWorker,
  registerServiceWorker,
  resetUpdateStateForTests,
  subscribeUpdate,
  trackRegistration,
} from './serviceWorker';
import { UpdateBar } from './UpdateBar';

class FakeWorker extends EventTarget {
  state: ServiceWorkerState = 'installing';
  postMessage = vi.fn();
  setState(state: ServiceWorkerState) {
    this.state = state;
    this.dispatchEvent(new Event('statechange'));
  }
}

class FakeRegistration extends EventTarget {
  installing: FakeWorker | null = null;
  waiting: FakeWorker | null = null;
  active: FakeWorker | null = null;
  update = vi.fn(async () => {});
}

const asReg = (r: FakeRegistration) => r as unknown as ServiceWorkerRegistration;
const asWorker = (w: FakeWorker) => w as unknown as ServiceWorker;

beforeEach(() => resetUpdateStateForTests());
afterEach(cleanup);

describe('Erkennen einer neuen Version', () => {
  it('beim ersten Einrichten keine Leiste', () => {
    const reg = new FakeRegistration();
    trackRegistration(asReg(reg));
    const first = new FakeWorker();
    reg.installing = first;
    reg.dispatchEvent(new Event('updatefound'));
    first.setState('installed');
    expect(getWaitingWorker()).toBeNull();
  });

  it('neuer Worker wartet neben dem aktiven → Leiste', () => {
    const reg = new FakeRegistration();
    reg.active = new FakeWorker();
    const notified = vi.fn();
    subscribeUpdate(notified);
    trackRegistration(asReg(reg));
    const next = new FakeWorker();
    reg.installing = next;
    reg.dispatchEvent(new Event('updatefound'));
    expect(getWaitingWorker()).toBeNull();
    next.setState('installed');
    expect(getWaitingWorker()).toBe(next);
    expect(notified).toHaveBeenCalledTimes(1);
  });

  it('wartet beim Öffnen schon ein Worker, erscheint die Leiste sofort', () => {
    const reg = new FakeRegistration();
    reg.active = new FakeWorker();
    reg.waiting = new FakeWorker();
    trackRegistration(asReg(reg));
    expect(getWaitingWorker()).toBe(reg.waiting);
  });
});

describe('Neu laden', () => {
  it('erst skipWaiting, dann genau einmal neu laden, wenn der neue Worker übernimmt', () => {
    const reg = new FakeRegistration();
    reg.active = new FakeWorker();
    reg.waiting = new FakeWorker();
    trackRegistration(asReg(reg));
    const container = new EventTarget() as unknown as ServiceWorkerContainer;
    const reload = vi.fn();
    applyUpdate(container, reload);
    expect(reg.waiting.postMessage).toHaveBeenCalledWith('skipWaiting');
    expect(reload).not.toHaveBeenCalled();
    container.dispatchEvent(new Event('controllerchange'));
    container.dispatchEvent(new Event('controllerchange'));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('ohne wartenden Worker passiert nichts, auch kein Neuladen von selbst', () => {
    const container = new EventTarget() as unknown as ServiceWorkerContainer;
    const reload = vi.fn();
    applyUpdate(container, reload);
    container.dispatchEvent(new Event('controllerchange'));
    expect(reload).not.toHaveBeenCalled();
  });
});

describe('Anmeldung', () => {
  it('ohne Service-Worker-Unterstützung: nichts', async () => {
    expect(await registerServiceWorker(undefined)).toBeNull();
  });

  it('meldet /sw.js für den ganzen Ursprung an und prüft beim Zurückkehren auf Updates', async () => {
    const reg = new FakeRegistration();
    const register = vi.fn(async () => asReg(reg));
    const container = { register } as unknown as ServiceWorkerContainer;
    expect(await registerServiceWorker(container)).toBe(asReg(reg));
    expect(register).toHaveBeenCalledWith('/sw.js', { scope: '/', updateViaCache: 'none' });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(reg.update).toHaveBeenCalled();
  });

  it('Fehler beim Anmelden halten die App nicht auf', async () => {
    const container = { register: vi.fn(async () => Promise.reject(new Error('aus'))) } as unknown as ServiceWorkerContainer;
    expect(await registerServiceWorker(container)).toBeNull();
  });

  it('main.tsx meldet nur im Produktionsbau an', () => {
    const main = readFileSync(join(process.cwd(), 'src', 'main.tsx'), 'utf8');
    expect(main).toMatch(/import\.meta\.env\.PROD && 'serviceWorker' in navigator/);
    expect(main.indexOf("import './app/csp';")).toBeLessThan(main.indexOf('import { StrictMode }'));
  });
});

describe('Leiste „Neue Version verfügbar“', () => {
  it('erscheint erst mit wartendem Worker; „Neu laden“ löst das Neuladen aus', () => {
    const onReload = vi.fn();
    render(<UpdateBar onReload={onReload} />);
    expect(screen.queryByText('Neue Version verfügbar')).toBeNull();

    const reg = new FakeRegistration();
    reg.active = new FakeWorker();
    trackRegistration(asReg(reg));
    const next = new FakeWorker();
    reg.installing = next;
    act(() => {
      reg.dispatchEvent(new Event('updatefound'));
      next.setState('installed');
    });
    expect(screen.getByRole('status')).toHaveProperty('textContent', 'Neue Version verfügbarNeu laden');
    fireEvent.click(screen.getByRole('button', { name: 'Neu laden' }));
    expect(onReload).toHaveBeenCalledTimes(1);
    expect(getWaitingWorker()).toBe(asWorker(next));
  });
});

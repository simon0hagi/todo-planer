/**
 * Service Worker (docs/OPERATIONS.md „Service Worker und Manifest“), ohne Browser geprüft: Die echte
 * erzeugte sw.js läuft in einem `node:vm`-Kontext mit nachgebildetem `self`, `caches` und `fetch`.
 */
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SW_FILE, computeBuildId, listBuildFiles, renderServiceWorker, serviceWorkerPlugin } from './plugin';

const ORIGIN = 'http://localhost:4280';
const BUILD_ID = '1.0.0-abc123def456';
const FILES = ['/assets/index-DFRfcPGa.css', '/assets/index-DtgOiKx6.js', '/favicon.svg', '/icon.svg', '/index.html', '/manifest.webmanifest'];

type Handler = (event: unknown) => void;

interface FakeRequest {
  url: string;
  method: string;
  mode: string;
}

function pathOf(input: string | { url: string }): string {
  return new URL(typeof input === 'string' ? input : input.url, ORIGIN).pathname;
}

/** Nachbildung der Service-Worker-Umgebung. */
function setup(files: readonly string[] = FILES, initialCaches: string[] = []) {
  const stores = new Map<string, Map<string, Response>>();
  for (const name of initialCaches) stores.set(name, new Map());
  const added: Record<string, string[]> = {};
  const caches = {
    open: vi.fn(async (name: string) => {
      const store = stores.get(name) ?? new Map<string, Response>();
      stores.set(name, store);
      return {
        addAll: async (requests: { url: string; cache?: string }[]) => {
          added[name] = requests.map((r) => pathOf(r));
          for (const r of requests) {
            expect(r.cache).toBe('no-cache');
            store.set(pathOf(r), new Response(`cached:${pathOf(r)}`));
          }
        },
      };
    }),
    keys: vi.fn(async () => [...stores.keys()]),
    delete: vi.fn(async (name: string) => stores.delete(name)),
    // Wie im Browser: jeder Treffer ist eine eigene Antwort.
    match: vi.fn(async (input: string, options: { cacheName: string }) =>
      stores.get(options.cacheName)?.get(pathOf(input))?.clone(),
    ),
  };
  const handlers: Record<string, Handler[]> = {};
  const self = {
    location: new URL(`${ORIGIN}/sw.js`),
    addEventListener: (type: string, handler: Handler) => {
      (handlers[type] ??= []).push(handler);
    },
    skipWaiting: vi.fn(async () => {}),
    clients: { claim: vi.fn(async () => {}) },
  };
  const fetchMock = vi.fn<(request: unknown) => Promise<Response>>();

  class SwRequest {
    url: string;
    cache: string | undefined;
    constructor(input: string, init?: { cache?: string }) {
      this.url = new URL(input, self.location).href;
      this.cache = init?.cache;
    }
  }

  const context = vm.createContext({
    self,
    caches,
    fetch: (request: unknown) => fetchMock(request),
    Request: SwRequest,
    Response,
    URL,
    Set,
    Promise,
    Error,
    setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
    clearTimeout: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
  });
  vm.runInContext(renderServiceWorker(BUILD_ID, files), context);

  async function dispatchExtendable(type: string, data?: unknown) {
    const pending: Promise<unknown>[] = [];
    const event = { data, waitUntil: (p: Promise<unknown>) => pending.push(p) };
    for (const h of handlers[type] ?? []) h(event);
    await Promise.all(pending);
  }

  function dispatchFetch(request: FakeRequest): Promise<Response> | null {
    let response: Promise<Response> | null = null;
    const event = {
      request,
      respondWith: (r: Promise<Response>) => {
        response = r;
      },
    };
    for (const h of handlers.fetch ?? []) h(event);
    return response;
  }

  return { stores, added, caches, self, fetchMock, dispatchExtendable, dispatchFetch };
}

const get = (url: string, mode = 'cors'): FakeRequest => ({ url, method: 'GET', mode });

describe('Service Worker: install und activate', () => {
  it('lädt beim Installieren alle Dateien des Builds in einen Cache mit Build-Kennung', async () => {
    const sw = setup();
    await sw.dispatchExtendable('install');
    expect(sw.added[`todo-planer-${BUILD_ID}`]).toEqual(FILES);
    expect(sw.self.skipWaiting).not.toHaveBeenCalled();
  });

  it('löscht beim Aktivieren nur eigene Caches anderer Build-Kennungen und übernimmt die Seiten', async () => {
    const sw = setup(FILES, ['todo-planer-0.9.0-old', `todo-planer-${BUILD_ID}`, 'fremder-cache']);
    await sw.dispatchExtendable('activate');
    expect([...sw.stores.keys()].sort()).toEqual(['fremder-cache', `todo-planer-${BUILD_ID}`]);
    expect(sw.self.clients.claim).toHaveBeenCalledTimes(1);
  });

  it('skipWaiting nur auf die Nachricht der Leiste', async () => {
    const sw = setup();
    await sw.dispatchExtendable('message', 'etwas anderes');
    await sw.dispatchExtendable('message', { type: 'skipWaiting' });
    expect(sw.self.skipWaiting).not.toHaveBeenCalled();
    await sw.dispatchExtendable('message', 'skipWaiting');
    expect(sw.self.skipWaiting).toHaveBeenCalledTimes(1);
  });
});

describe('Service Worker: fetch', () => {
  it('fasst andere Ursprünge nicht an (Apps Script, Dev-Server, fremde Seiten)', () => {
    const sw = setup();
    for (const url of [
      'https://script.google.com/macros/s/x/exec',
      'https://script.googleusercontent.com/macros/echo?x=1',
      'http://localhost:5173/index.html',
      'http://127.0.0.1:4280/index.html',
      'https://example.com/assets/index-DtgOiKx6.js',
    ]) {
      expect(sw.dispatchFetch(get(url)), url).toBeNull();
      expect(sw.dispatchFetch(get(url, 'navigate')), url).toBeNull();
    }
    expect(sw.fetchMock).not.toHaveBeenCalled();
  });

  it('fasst nur GET an', () => {
    const sw = setup();
    for (const method of ['POST', 'PUT', 'DELETE', 'HEAD', 'OPTIONS']) {
      expect(sw.dispatchFetch({ url: `${ORIGIN}/index.html`, method, mode: 'cors' }), method).toBeNull();
      expect(sw.dispatchFetch({ url: `${ORIGIN}/`, method, mode: 'navigate' }), method).toBeNull();
    }
  });

  it('Dateien des Builds kommen aus dem Cache', async () => {
    const sw = setup();
    await sw.dispatchExtendable('install');
    const response = sw.dispatchFetch(get(`${ORIGIN}/assets/index-DtgOiKx6.js`));
    expect(response).not.toBeNull();
    expect(await (await response!).text()).toBe('cached:/assets/index-DtgOiKx6.js');
    expect(sw.fetchMock).not.toHaveBeenCalled();
  });

  it('fehlt eine Datei im Cache, geht die Anfrage ans Netz', async () => {
    const sw = setup();
    sw.fetchMock.mockResolvedValue(new Response('netz'));
    const response = sw.dispatchFetch(get(`${ORIGIN}/icon.svg`));
    expect(await (await response!).text()).toBe('netz');
  });

  it('andere Dateien des eigenen Ursprungs und Adressen mit Abfrageteil bleiben unberührt', () => {
    const sw = setup();
    expect(sw.dispatchFetch(get(`${ORIGIN}/sonstwas.json`))).toBeNull();
    expect(sw.dispatchFetch(get(`${ORIGIN}/assets/index-DtgOiKx6.js?v=2`))).toBeNull();
  });

  describe('Seitenaufrufe', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it('Netz zuerst, wenn der Server antwortet', async () => {
      const sw = setup();
      await sw.dispatchExtendable('install');
      sw.fetchMock.mockResolvedValue(new Response('frisch vom Server'));
      const response = sw.dispatchFetch(get(`${ORIGIN}/`, 'navigate'));
      expect(await (await response!).text()).toBe('frisch vom Server');
    });

    it('Server aus: gespeicherte index.html (auch für App-Routen)', async () => {
      const sw = setup();
      await sw.dispatchExtendable('install');
      sw.fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
      for (const url of [`${ORIGIN}/`, `${ORIGIN}/settings`]) {
        const response = sw.dispatchFetch(get(url, 'navigate'));
        expect(await (await response!).text()).toBe('cached:/index.html');
      }
    });

    it('Server antwortet nicht: nach 3 s die gespeicherte index.html', async () => {
      const sw = setup();
      await sw.dispatchExtendable('install');
      sw.fetchMock.mockReturnValue(new Promise<Response>(() => {}));
      const response = sw.dispatchFetch(get(`${ORIGIN}/`, 'navigate'))!;
      let settled = false;
      void response.then(() => {
        settled = true;
      });
      await vi.advanceTimersByTimeAsync(2900);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(200);
      expect(await (await response).text()).toBe('cached:/index.html');
    });

    it('ohne Netz und ohne Cache: Netzfehler statt Absturz', async () => {
      const sw = setup();
      sw.fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
      const response = await sw.dispatchFetch(get(`${ORIGIN}/`, 'navigate'))!;
      expect(response.type).toBe('error');
    });
  });
});

describe('Vite-Plugin für sw.js', () => {
  function makeOut() {
    const out = mkdtempSync(path.join(tmpdir(), 'todo-sw-'));
    mkdirSync(path.join(out, 'assets'));
    writeFileSync(path.join(out, 'index.html'), '<!doctype html>');
    writeFileSync(path.join(out, 'manifest.webmanifest'), '{}');
    writeFileSync(path.join(out, 'assets', 'index-AAAAAAAA.js'), 'a');
    writeFileSync(path.join(out, 'assets', 'index-BBBBBBBB.css'), 'b');
    writeFileSync(path.join(out, SW_FILE), 'alt');
    writeFileSync(path.join(out, '.DS_Store'), 'x');
    return out;
  }

  it('listet alle Dateien des Builds außer sw.js und Punktdateien', () => {
    expect(listBuildFiles(makeOut())).toEqual([
      '/assets/index-AAAAAAAA.js',
      '/assets/index-BBBBBBBB.css',
      '/index.html',
      '/manifest.webmanifest',
    ]);
  });

  it('Build-Kennung: gleich bei gleichem Inhalt, anders bei geändertem', () => {
    const out = makeOut();
    const files = listBuildFiles(out);
    const first = computeBuildId(out, files, '1.0.0');
    expect(first).toMatch(/^1\.0\.0-[0-9a-f]{12}$/);
    expect(computeBuildId(out, files, '1.0.0')).toBe(first);
    writeFileSync(path.join(out, 'index.html'), '<!doctype html><!-- neu -->');
    expect(computeBuildId(out, files, '1.0.0')).not.toBe(first);
    expect(computeBuildId(out, files, '1.0.1')).not.toBe(first);
  });

  it('setzt Kennung und Dateiliste vor die Vorlage', () => {
    const source = renderServiceWorker('1.0.0-x', ['/index.html']);
    expect(source).toContain('const BUILD_ID = "1.0.0-x";');
    expect(source).toMatch(/const PRECACHE_FILES = \[\s*"\/index.html"\s*\];/);
    expect(source).toContain("self.addEventListener('fetch'");
  });

  it('läuft nur beim Bauen, nie im Entwicklungsserver oder in Tests', () => {
    expect(serviceWorkerPlugin('1.0.0').apply).toBe('build');
  });
});

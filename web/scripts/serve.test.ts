/** Lokaler Server (docs/OPERATIONS.md „Lokaler Server“). Läuft in Node, mit einem Wegwerf-`dist`. */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createServer as createHttpServer, request } from 'node:http';
import { createServer as createNetServer, type Server as NetServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CONTENT_SECURITY_POLICY,
  DEFAULT_PORT,
  ServeError,
  cacheControlFor,
  mapPath,
  parseArgs,
  probe,
  startServer,
} from './serve.mjs';

const SECRET = 'GEHEIM-ausserhalb-von-dist';

interface Reply {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

/** Rohe Anfrage: `fetch` würde `..` schon vorher auflösen. */
function send(port: number, rawPath: string, method = 'GET', host = '127.0.0.1'): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const req = request({ host, port, path: rawPath, method, agent: false }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () =>
        resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }),
      );
    });
    req.on('error', reject);
    req.end();
  });
}

function makeDist(): { base: string; dist: string } {
  const base = mkdtempSync(path.join(tmpdir(), 'todo-serve-'));
  const dist = path.join(base, 'dist');
  mkdirSync(path.join(dist, 'assets'), { recursive: true });
  mkdirSync(path.join(dist, '.well-known'));
  mkdirSync(path.join(dist, 'nested.dir'));
  writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>ToDo-Planer</title>');
  writeFileSync(path.join(dist, 'sw.js'), 'self.addEventListener("fetch", () => {});');
  writeFileSync(path.join(dist, 'manifest.webmanifest'), JSON.stringify({ name: 'ToDo-Planer' }));
  writeFileSync(path.join(dist, 'icon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  writeFileSync(path.join(dist, 'assets', 'index-AbCd12_-.js'), 'console.log(1);');
  writeFileSync(path.join(dist, 'assets', 'index-AbCd12_-.css'), 'body{}');
  writeFileSync(path.join(dist, 'assets', '.hidden.js'), SECRET);
  writeFileSync(path.join(dist, '.env'), SECRET);
  writeFileSync(path.join(dist, '.well-known', 'x.txt'), SECRET);
  writeFileSync(path.join(base, 'secret.txt'), SECRET);
  writeFileSync(path.join(base, 'dist-secret.txt'), SECRET);
  return { base, dist };
}

describe('serve.mjs', () => {
  let fixture: { base: string; dist: string };
  let server: Awaited<ReturnType<typeof startServer>>;
  const logged: string[] = [];

  beforeAll(async () => {
    fixture = makeDist();
    server = await startServer({ root: fixture.dist, port: 0, log: (line) => logged.push(line) });
  });

  afterAll(async () => {
    await server.close();
  });

  it('lauscht nur auf Loopback, nie auf 0.0.0.0', () => {
    expect(server.addresses[0]).toBe(`127.0.0.1:${server.port}`);
    for (const a of server.addresses) expect(a === `127.0.0.1:${server.port}` || a === `[::1]:${server.port}`).toBe(true);
  });

  it('antwortet auch über ::1, wenn der Rechner IPv6 hat', async () => {
    if (!server.addresses.includes(`[::1]:${server.port}`)) return;
    const res = await send(server.port, '/', 'GET', '::1');
    expect(res.status).toBe(200);
  });

  it('liefert index.html mit allen Sicherheits-Kopfzeilen und no-cache', async () => {
    const res = await send(server.port, '/');
    expect(res.status).toBe(200);
    expect(res.body).toContain('<title>ToDo-Planer</title>');
    expect(res.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(res.headers['cache-control']).toBe('no-cache');
    expect(res.headers['content-security-policy']).toBe(CONTENT_SECURITY_POLICY);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(Object.keys(res.headers).filter((h) => h.startsWith('access-control-'))).toEqual([]);
  });

  it('CSP: nur eigener Ursprung plus Apps Script, kein unsafe-eval/unsafe-inline', () => {
    const directives = Object.fromEntries(
      CONTENT_SECURITY_POLICY.split(';').map((d) => {
        const [name, ...values] = d.trim().split(/\s+/);
        return [name, values];
      }),
    );
    expect(directives['default-src']).toEqual(["'self'"]);
    expect(directives['connect-src']).toEqual(["'self'", 'https://script.google.com', 'https://script.googleusercontent.com']);
    expect(directives['frame-ancestors']).toEqual(["'none'"]);
    expect(directives['base-uri']).toEqual(["'self'"]);
    expect(directives['object-src']).toEqual(["'none'"]);
    expect(CONTENT_SECURITY_POLICY).not.toContain('unsafe-');
    expect(CONTENT_SECURITY_POLICY).not.toContain('localhost');
  });

  it('App-Routen ohne Dateiendung ergeben index.html', async () => {
    for (const route of ['/settings', '/heute/abc', '/index']) {
      const res = await send(server.port, route);
      expect(res.status, route).toBe(200);
      expect(res.body).toContain('<title>ToDo-Planer</title>');
      expect(res.headers['cache-control']).toBe('no-cache');
    }
  });

  it('Dateien mit Hash: lange gültig; sw.js und Manifest: no-cache', async () => {
    const js = await send(server.port, '/assets/index-AbCd12_-.js');
    expect(js.status).toBe(200);
    expect(js.headers['content-type']).toBe('text/javascript; charset=utf-8');
    expect(js.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    const css = await send(server.port, '/assets/index-AbCd12_-.css');
    expect(css.headers['content-type']).toBe('text/css; charset=utf-8');
    expect(css.headers['cache-control']).toBe('public, max-age=31536000, immutable');

    const sw = await send(server.port, '/sw.js');
    expect(sw.status).toBe(200);
    expect(sw.headers['cache-control']).toBe('no-cache');
    const manifest = await send(server.port, '/manifest.webmanifest');
    expect(manifest.headers['cache-control']).toBe('no-cache');
    expect(manifest.headers['content-type']).toBe('application/manifest+json; charset=utf-8');
    const icon = await send(server.port, '/icon.svg');
    expect(icon.headers['content-type']).toBe('image/svg+xml');
    expect(icon.headers['cache-control']).toBe('no-cache');
  });

  it('cacheControlFor erkennt Hash-Namen nur unter /assets/', () => {
    expect(cacheControlFor('/assets/index-DtgOiKx6.js')).toContain('immutable');
    expect(cacheControlFor('/index.html')).toBe('no-cache');
    expect(cacheControlFor('/sw.js')).toBe('no-cache');
    expect(cacheControlFor('/manifest.webmanifest')).toBe('no-cache');
    expect(cacheControlFor('/icon-12345678.svg')).toBe('no-cache');
  });

  it('Pfade außerhalb von dist ergeben 404', async () => {
    const attempts = [
      '/../secret.txt',
      '/../../secret.txt',
      '/..%2fsecret.txt',
      '/assets/..%2f..%2fsecret.txt',
      '/%2e%2e/secret.txt',
      '/%2e%2e%2fsecret.txt',
      '/..%5csecret.txt',
      '/assets/%5c..%5c..%5csecret.txt',
      '/..\\secret.txt',
      '/../dist-secret.txt',
      `/${encodeURIComponent(path.join(fixture.base, 'secret.txt'))}`,
      '/C:/Windows/win.ini',
      '/index.html::$DATA',
      '/index.html%00.js',
    ];
    for (const attempt of attempts) {
      const res = await send(server.port, attempt);
      expect(res.body, attempt).not.toContain(SECRET);
      expect([400, 404], attempt).toContain(res.status);
    }
  });

  it('Punktdateien und Punktordner ergeben 404', async () => {
    for (const p of ['/.env', '/assets/.hidden.js', '/.well-known/x.txt', '/%2eenv']) {
      const res = await send(server.port, p);
      expect(res.status, p).toBe(404);
      expect(res.body).not.toContain(SECRET);
    }
  });

  it('Verzeichnisse ergeben 404, kein Verzeichnislisting', async () => {
    for (const p of ['/assets', '/assets/', '/nested.dir', '/nested.dir/']) {
      const res = await send(server.port, p);
      expect(res.status, p).toBe(404);
      expect(res.body).not.toContain('index-AbCd12_-');
    }
  });

  it('fehlende Datei mit Endung ergibt 404, nicht index.html', async () => {
    const res = await send(server.port, '/gibtsnicht.js');
    expect(res.status).toBe(404);
    expect(res.headers['content-security-policy']).toBe(CONTENT_SECURITY_POLICY);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('nur GET und HEAD, sonst 405 mit Allow', async () => {
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS']) {
      const res = await send(server.port, '/', method);
      expect(res.status, method).toBe(405);
      expect(res.headers.allow).toBe('GET, HEAD');
      expect(res.headers['content-security-policy']).toBe(CONTENT_SECURITY_POLICY);
    }
    const head = await send(server.port, '/', 'HEAD');
    expect(head.status).toBe(200);
    expect(head.body).toBe('');
    expect(Number(head.headers['content-length'])).toBeGreaterThan(0);
  });

  it('protokolliert nur Methode, Pfad und Status (ohne Abfrageteil)', async () => {
    logged.length = 0;
    await send(server.port, '/assets/index-AbCd12_-.js?token=abc');
    await send(server.port, '/', 'POST');
    expect(logged).toEqual(['GET /assets/index-AbCd12_-.js 200', 'POST / 405']);
  });

  it('Port belegt: bricht mit klarer Meldung ab, kein Ausweichen', async () => {
    const blocker: NetServer = createNetServer();
    await new Promise<void>((resolve) => blocker.listen(0, '127.0.0.1', resolve));
    const address = blocker.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    try {
      const attempt = startServer({ root: fixture.dist, port, log: () => {} });
      await expect(attempt).rejects.toBeInstanceOf(ServeError);
      await expect(attempt).rejects.toMatchObject({ code: 'PORT_IN_USE' });
      await expect(attempt).rejects.toThrow(`Port ${port} ist belegt`);
    } finally {
      await new Promise((resolve) => blocker.close(resolve));
    }
  });

  it('ohne dist: „Erst npm run build ausführen“', async () => {
    const empty = mkdtempSync(path.join(tmpdir(), 'todo-serve-empty-'));
    await expect(startServer({ root: path.join(empty, 'dist'), port: 0 })).rejects.toThrow('Erst `npm run build` ausführen');
  });

  it('probe erkennt den eigenen Server', async () => {
    expect(await probe(server.port)).toBe(true);
    // Ein fremder Webserver auf dem Port ist nicht „der eigene“.
    const other = createHttpServer((_req, res) => res.end(JSON.stringify({ name: 'Etwas anderes' })));
    await new Promise<void>((resolve) => other.listen(0, '127.0.0.1', resolve));
    const address = other.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    try {
      expect(await probe(port)).toBe(false);
    } finally {
      other.closeAllConnections();
      await new Promise((resolve) => other.close(resolve));
    }
  });

  it('mapPath bleibt in root', () => {
    const root = path.resolve('/srv/dist');
    expect(mapPath(root, '/')).toMatchObject({ file: path.join(root, 'index.html'), appRoute: false });
    expect(mapPath(root, '/a/b')).toMatchObject({ file: path.join(root, 'index.html'), appRoute: true });
    expect(mapPath(root, '/assets/x.js')).toMatchObject({ file: path.join(root, 'assets', 'x.js') });
    expect(mapPath(root, '/../x.js')).toBeNull();
    expect(mapPath(root, '/a/../../x.js')).toBeNull();
    expect(mapPath(root, '/a\\..\\..\\x.js')).toBeNull();
    expect(mapPath(root, '/.git/config')).toBeNull();
    expect(mapPath(root, '/C:/x.js')).toBeNull();
  });
});

describe('serve.mjs Aufruf', () => {
  it('Standardport 4280, --port nur als Zahl', () => {
    expect(DEFAULT_PORT).toBe(4280);
    expect(parseArgs([])).toEqual({ port: 4280, mode: 'serve', open: false });
    expect(parseArgs(['--port', '5191', '--open'])).toEqual({ port: 5191, mode: 'serve', open: true });
    expect(parseArgs(['--probe'])).toMatchObject({ mode: 'probe' });
    expect(() => parseArgs(['--port', 'abc'])).toThrow(ServeError);
    expect(() => parseArgs(['--port', '70000'])).toThrow(ServeError);
    expect(() => parseArgs(['--host', '0.0.0.0'])).toThrow('Unbekannte Option');
  });

  it('bricht bei falschen Argumenten mit Exit-Code 2 ab', () => {
    const script = fileURLToPath(new URL('./serve.mjs', import.meta.url));
    const result = spawnSync(process.execPath, [script, '--port', 'x'], { encoding: 'utf8' });
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('Ungültiger Port');
  });
});

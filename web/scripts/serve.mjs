// @ts-check
/**
 * Lokaler Server für die gebaute Website (docs/BETRIEB.md, „Lokaler Server“).
 *
 * Nur `node:`-Module. Liefert ausschließlich `web/dist` aus, lauscht nur auf der
 * Loopback-Schnittstelle und weicht nie auf einen anderen Port aus: Daten, Kopplung und Service
 * Worker hängen am Ursprung `http://localhost:4280`.
 *
 * Aufruf: `npm run serve` (Port 4280). Optionen:
 *   --port N      anderer Port, nur für Tests
 *   --open        nach dem Start den Browser öffnen (Firefox, sonst Standardbrowser)
 *   --open-only   nur den Browser öffnen (der Server läuft schon)
 *   --probe       Exit-Code 0, wenn auf dem Port schon dieser Server läuft, sonst 1
 */
import { spawn } from 'node:child_process';
import { createReadStream, existsSync } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { createServer, get as httpGet } from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const DEFAULT_PORT = 4280;
export const DIST_DIR = fileURLToPath(new URL('../dist/', import.meta.url));
export const APP_NAME = 'ToDo-Planer';

/**
 * Content-Security-Policy (BETRIEB.md). Kein `unsafe-inline`, kein `unsafe-eval`: Die App setzt
 * Stile nur über React-`style`-Eigenschaften (CSSOM, von `style-src` nicht betroffen) und das
 * gebaute CSS; Zod läuft ohne `new Function` (`jitless`, siehe src/app/csp.ts).
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "connect-src 'self' https://script.google.com https://script.googleusercontent.com",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
  "form-action 'self'",
].join('; ');

/** Kopfzeilen für jede Antwort, auch 404 und 405. Bewusst keine CORS-Kopfzeilen. */
export const SECURITY_HEADERS = Object.freeze({
  'Content-Security-Policy': CONTENT_SECURITY_POLICY,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
});

const NO_CACHE = 'no-cache';
const IMMUTABLE = 'public, max-age=31536000, immutable';

/** @type {Record<string, string>} */
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
};

/** Vite hängt an gebaute Dateien unter `assets/` einen Hash an, z. B. `index-B2xk_9Qa.js`. */
const HASHED_ASSET = /^\/assets\/[^/]+-[A-Za-z0-9_-]{8,}\.[a-z0-9]+$/;

/**
 * @param {string} urlPath Pfad relativ zu `dist`, mit führendem `/`
 * @returns {string}
 */
export function cacheControlFor(urlPath) {
  return HASHED_ASSET.test(urlPath) ? IMMUTABLE : NO_CACHE;
}

/** Fehler mit Meldung für den Nutzer; `code` für Tests und Exit-Codes. */
export class ServeError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   */
  constructor(code, message) {
    super(message);
    this.name = 'ServeError';
    this.code = code;
  }
}

/**
 * Bildet eine Anfrage-Adresse auf eine Datei in `root` ab. Liefert `null` für alles, was nicht
 * ausgeliefert wird (außerhalb von `root`, Punktdateien, Laufwerks- oder Stream-Angaben).
 *
 * @param {string} root absoluter, echter Pfad von `dist`
 * @param {string} pathname bereits dekodierter Pfad mit führendem `/`
 * @returns {{ file: string, urlPath: string, appRoute: boolean } | null}
 */
export function mapPath(root, pathname) {
  if (pathname.includes('\0')) return null;
  // Rückstriche (aus %5C) wie Schrägstriche behandeln: unter Windows trennen beide Pfadteile.
  const segments = pathname.split(/[/\\]+/).filter((s) => s !== '');
  // Punktdateien, `.` und `..` sowie `C:` oder `datei::$DATA` (NTFS-Streams) gibt es nicht.
  if (segments.some((s) => s.startsWith('.') || s.includes(':'))) return null;
  const last = segments.at(-1) ?? '';
  const trailingSlash = /[/\\]$/.test(pathname) && segments.length > 0;
  if (trailingSlash) return null;
  if (segments.length === 0 || !last.includes('.')) {
    return { file: path.join(root, 'index.html'), urlPath: '/index.html', appRoute: segments.length > 0 };
  }
  const file = path.join(root, ...segments);
  const rel = path.relative(root, file);
  if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return { file, urlPath: `/${segments.join('/')}`, appRoute: false };
}

/**
 * @param {string} root
 * @param {string} file
 */
async function isInside(root, file) {
  try {
    const real = await realpath(file);
    const rel = path.relative(root, real);
    return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
  } catch {
    return false;
  }
}

/**
 * @param {import('node:http').ServerResponse} res
 * @param {number} status
 * @param {string} text
 * @param {Record<string, string>} [extra]
 */
function sendText(res, status, text, extra = {}) {
  const body = Buffer.from(`${text}\n`, 'utf8');
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': String(body.length),
    'Cache-Control': NO_CACHE,
    ...extra,
  });
  res.end(res.req.method === 'HEAD' ? undefined : body);
}

/**
 * @param {string} root
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @returns {Promise<{ status: number, logPath: string }>}
 */
async function handle(root, req, res) {
  /** @type {URL} */
  let url;
  try {
    url = new URL(req.url ?? '/', 'http://localhost');
  } catch {
    sendText(res, 400, 'Ungültige Anfrage');
    return { status: 400, logPath: '?' };
  }
  const logPath = url.pathname;

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendText(res, 405, 'Methode nicht erlaubt', { Allow: 'GET, HEAD' });
    return { status: 405, logPath };
  }

  /** @type {string} */
  let decoded;
  try {
    decoded = decodeURIComponent(url.pathname);
  } catch {
    sendText(res, 400, 'Ungültige Anfrage');
    return { status: 400, logPath };
  }

  const target = mapPath(root, decoded);
  if (target === null) {
    sendText(res, 404, 'Nicht gefunden');
    return { status: 404, logPath };
  }
  if (target.appRoute) {
    // Ein vorhandenes Verzeichnis ohne Endung (z. B. /assets) ist keine App-Route.
    const dir = path.join(root, ...decoded.split(/[/\\]+/).filter((s) => s !== ''));
    if (await stat(dir).then((s) => s.isDirectory(), () => false)) {
      sendText(res, 404, 'Nicht gefunden');
      return { status: 404, logPath };
    }
  }

  const info = await stat(target.file).catch(() => null);
  if (info === null || !info.isFile() || !(await isInside(root, target.file))) {
    sendText(res, 404, 'Nicht gefunden');
    return { status: 404, logPath };
  }

  res.writeHead(200, {
    ...SECURITY_HEADERS,
    'Content-Type': MIME_TYPES[path.extname(target.file).toLowerCase()] ?? 'application/octet-stream',
    'Content-Length': String(info.size),
    'Cache-Control': cacheControlFor(target.urlPath),
  });
  if (req.method === 'HEAD') {
    res.end();
    return { status: 200, logPath };
  }
  await new Promise((resolve) => {
    const stream = createReadStream(target.file);
    stream.on('error', () => res.destroy());
    res.on('close', () => {
      stream.destroy();
      resolve(undefined);
    });
    stream.pipe(res);
  });
  return { status: 200, logPath };
}

/**
 * @param {import('node:http').Server} server
 * @param {number} port
 * @param {string} host
 * @returns {Promise<void>}
 */
function listen(server, port, host) {
  return new Promise((resolve, reject) => {
    /** @param {Error} err */
    const onError = (err) => {
      server.off('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      server.off('error', onError);
      resolve();
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen({ port, host, ipv6Only: host.includes(':'), exclusive: true });
  });
}

/** @param {import('node:http').Server} server */
function closeServer(server) {
  return new Promise((resolve) => {
    server.close(() => resolve(undefined));
    server.closeAllConnections();
  });
}

/**
 * @param {number} port
 * @param {unknown} err
 * @returns {ServeError}
 */
function portError(port, err) {
  const code = typeof err === 'object' && err !== null && 'code' in err ? String(err.code) : '';
  if (code === 'EADDRINUSE') {
    return new ServeError(
      'PORT_IN_USE',
      `Port ${port} ist belegt. Läuft der ToDo-Planer schon in einem anderen Fenster? ` +
        `Beende das andere Programm auf Port ${port}. Ein anderer Port geht nicht, weil Daten und ` +
        `Kopplung an der Adresse http://localhost:${port} hängen.`,
    );
  }
  if (code === 'EACCES') {
    return new ServeError(
      'PORT_IN_USE',
      `Port ${port} ist gesperrt (oft von Windows reserviert, prüfen mit ` +
        '„netsh interface ipv4 show excludedportrange protocol=tcp“).',
    );
  }
  return new ServeError('LISTEN_FAILED', `Server konnte nicht starten: ${code || String(err)}`);
}

/**
 * Startet den Server auf `127.0.0.1` und, falls vorhanden, `::1` (nie `0.0.0.0`).
 *
 * @param {{ root?: string, port?: number, log?: (line: string) => void }} [options]
 * @returns {Promise<{ port: number, addresses: string[], close: () => Promise<void> }>}
 */
export async function startServer(options = {}) {
  const rootDir = options.root ?? DIST_DIR;
  const log = options.log ?? ((line) => console.log(line));
  if (!existsSync(path.join(rootDir, 'index.html'))) {
    throw new ServeError('NO_DIST', 'Es gibt noch keinen Build. Erst `npm run build` ausführen.');
  }
  const root = await realpath(rootDir);

  /** @type {import('node:http').RequestListener} */
  const onRequest = (req, res) => {
    handle(root, req, res).then(
      ({ status, logPath }) => log(`${req.method} ${logPath} ${status}`),
      () => {
        if (!res.headersSent) sendText(res, 500, 'Interner Fehler');
        else res.destroy();
        log(`${req.method} ? 500`);
      },
    );
  };

  /** @type {import('node:http').Server[]} */
  const servers = [];
  /** @type {string[]} */
  const addresses = [];
  let port = options.port ?? DEFAULT_PORT;

  const v4 = createServer(onRequest);
  try {
    await listen(v4, port, '127.0.0.1');
  } catch (err) {
    throw portError(port, err);
  }
  const address = v4.address();
  if (address !== null && typeof address === 'object') port = address.port;
  servers.push(v4);
  addresses.push(`127.0.0.1:${port}`);

  const v6 = createServer(onRequest);
  try {
    await listen(v6, port, '::1');
    servers.push(v6);
    addresses.push(`[::1]:${port}`);
  } catch (err) {
    const code = typeof err === 'object' && err !== null && 'code' in err ? String(err.code) : '';
    // Ohne IPv6 auf diesem Rechner reicht 127.0.0.1. Belegt ist belegt.
    if (code !== 'EADDRNOTAVAIL' && code !== 'EAFNOSUPPORT' && code !== 'EINVAL') {
      await closeServer(v4);
      throw portError(port, err);
    }
  }

  return {
    port,
    addresses,
    close: async () => {
      await Promise.all(servers.map(closeServer));
    },
  };
}

/**
 * Fragt, ob auf dem Port schon dieser Server läuft (Manifest mit dem Namen der App).
 *
 * @param {number} port
 * @returns {Promise<boolean>}
 */
export function probe(port) {
  return new Promise((resolve) => {
    const options = { host: '127.0.0.1', port, path: '/manifest.webmanifest', timeout: 1500, agent: false };
    const req = httpGet(options, (res) => {
      /** @type {Buffer[]} */
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          resolve(res.statusCode === 200 && body?.name === APP_NAME);
        } catch {
          resolve(false);
        }
      });
      res.on('error', () => resolve(false));
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(false));
  });
}

/**
 * Öffnet die Adresse in Firefox, sonst im Standardbrowser. Ohne Shell, die Adresse ist fest.
 *
 * @param {string} url
 */
export function openBrowser(url) {
  /** @type {[string, string[]] | null} */
  let command = null;
  if (process.platform === 'win32') {
    const candidates = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA]
      .filter((dir) => typeof dir === 'string' && dir !== '')
      .map((dir) => path.join(/** @type {string} */ (dir), 'Mozilla Firefox', 'firefox.exe'));
    const firefox = candidates.find((file) => existsSync(file));
    command = firefox ? [firefox, [url]] : ['explorer.exe', [url]];
  } else if (process.platform === 'darwin') {
    command = ['open', ['-a', 'Firefox', url]];
  } else {
    command = ['xdg-open', [url]];
  }
  const child = spawn(command[0], command[1], { detached: true, stdio: 'ignore', shell: false });
  child.on('error', () => console.log(`Browser ließ sich nicht öffnen. Bitte selbst ${url} aufrufen.`));
  child.unref();
}

/**
 * @param {string[]} argv
 * @returns {{ port: number, mode: 'serve' | 'probe' | 'open-only', open: boolean }}
 */
export function parseArgs(argv) {
  let port = DEFAULT_PORT;
  /** @type {'serve' | 'probe' | 'open-only'} */
  let mode = 'serve';
  let open = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--port') {
      const value = argv[i + 1] ?? '';
      i += 1;
      if (!/^\d{1,5}$/.test(value) || Number(value) < 1 || Number(value) > 65535) {
        throw new ServeError('BAD_ARGS', `Ungültiger Port „${value}“ (1–65535).`);
      }
      port = Number(value);
    } else if (arg === '--open') {
      open = true;
    } else if (arg === '--open-only') {
      mode = 'open-only';
    } else if (arg === '--probe') {
      mode = 'probe';
    } else {
      throw new ServeError('BAD_ARGS', `Unbekannte Option „${arg}“. Erlaubt: --port N, --open, --open-only, --probe.`);
    }
  }
  return { port, mode, open };
}

async function main() {
  /** @type {ReturnType<typeof parseArgs>} */
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(2);
  }
  const url = `http://localhost:${args.port}/`;

  if (args.mode === 'probe') {
    process.exit((await probe(args.port)) ? 0 : 1);
  }
  if (args.mode === 'open-only') {
    openBrowser(url);
    return;
  }

  try {
    const server = await startServer({ port: args.port });
    console.log(`ToDo-Planer läuft auf ${url} (lauscht auf ${server.addresses.join(' und ')}).`);
    console.log('Zum Beenden dieses Fenster schließen oder Strg+C drücken.');
    if (args.open) openBrowser(url);
    const stop = () => {
      server.close().then(() => process.exit(0));
    };
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  void main();
}

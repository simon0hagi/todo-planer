'use strict';
/*
 * Local test server: the same SyncCore logic as the Apps Script server, over plain HTTP.
 *
 *   TODO_DEV_KEY=<key> npm --prefix server run dev [-- --port 8787] [-- --data datei.json]
 *
 * Options (command line wins over environment):
 *   --port <n>      or TODO_DEV_PORT    port on 127.0.0.1, default 8787 (0 = any free port)
 *   --data <file>   or TODO_DEV_DATA    keep records in this JSON file (default: memory only)
 *   --epoch <text>  or TODO_DEV_EPOCH   fixed epoch (default: stored in the data file, else random)
 *
 * The key is read from TODO_DEV_KEY only, hashed at start-up and never printed or stored.
 *
 * Purge (AP21): the server itself never purges. `node server/dev/purge.js --data <file> …` runs a
 * purge on the data file while the server is stopped (see there). With --data the running
 * server writes its process id to `<file>.pid`, so the purge tool can refuse to run meanwhile.
 */

const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { handleRequest, createKeyVerifier, LIMITS } = require('../src/SyncCore.js');
const { createMemoryStore } = require('../src/memory-store.js');

const HOST = '127.0.0.1';
const DEFAULT_PORT = 8787;
const DATA_FORMAT = 'todo-planer-dev-store';

function sha256Hex(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function loadDataFile(file) {
  if (!fs.existsSync(file)) return null;
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (data === null || typeof data !== 'object' || data.format !== DATA_FORMAT ||
      typeof data.epoch !== 'string' || data.epoch.length === 0) {
    throw new Error('Datei ist keine Ablage des Testservers: ' + file);
  }
  return data;
}

function saveDataFile(file, epoch, store) {
  const snapshot = store.snapshot();
  const data = {
    format: DATA_FORMAT,
    epoch,
    highWater: snapshot.highWater,
    purgedBefore: snapshot.purgedBefore,
    purgedCursor: snapshot.purgedCursor,
    records: snapshot.records
  };
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data), 'utf8');
  fs.renameSync(tmp, file);
}

/**
 * Creates (but does not start) the HTTP server.
 * options: { keyHash, epoch?, dataFile?, now?, log? }
 * Returns the http.Server; `server.epoch` and `server.store` are exposed for tests.
 */
function createDevServer(options) {
  const keyHash = options.keyHash;
  const dataFile = options.dataFile ? path.resolve(options.dataFile) : null;
  const now = options.now || Date.now;
  const log = options.log || ((message) => console.error(message));

  const persisted = dataFile ? loadDataFile(dataFile) : null;
  const epoch = options.epoch || (persisted && persisted.epoch) || crypto.randomUUID();
  const store = createMemoryStore(persisted);
  if (dataFile && !persisted) saveDataFile(dataFile, epoch, store);

  let locked = false;
  const deps = {
    store,
    now,
    epoch,
    verifyKey: createKeyVerifier(keyHash, sha256Hex),
    lock: {
      tryAcquire() {
        if (locked) return false;
        locked = true;
        return true;
      },
      release() {
        locked = false;
      }
    },
    log
  };

  const cors = { 'Access-Control-Allow-Origin': '*' };

  function send(res, status, headers, body) {
    res.writeHead(status, { ...cors, ...headers });
    res.end(body);
  }

  function sendJson(res, result) {
    send(res, 200, { 'Content-Type': 'application/json; charset=utf-8' }, JSON.stringify(result));
  }

  const server = http.createServer((req, res) => {
    if (req.method === 'OPTIONS') {
      send(res, 204, {
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Max-Age': '86400'
      });
      return;
    }
    if (req.method === 'GET' || req.method === 'HEAD') {
      send(res, 200, { 'Content-Type': 'text/plain; charset=utf-8' },
        req.method === 'HEAD' ? undefined
          : 'ToDo-Planer-Testserver. Die Apps sprechen diese Adresse per POST an.\n');
      return;
    }
    if (req.method !== 'POST') {
      send(res, 405, { Allow: 'POST, OPTIONS', 'Content-Type': 'text/plain; charset=utf-8' },
        'Nur POST.\n');
      return;
    }

    const chunks = [];
    let size = 0;
    let tooLarge = false;
    req.on('data', (chunk) => {
      if (tooLarge) return;
      size += chunk.length;
      if (size > LIMITS.maxBodyBytes) {
        tooLarge = true;
        chunks.length = 0;
      } else {
        chunks.push(chunk);
      }
    });
    req.on('error', () => {
      res.destroy();
    });
    req.on('end', () => {
      if (tooLarge) {
        sendJson(res, { ok: false, error: 'bad_request' });
        return;
      }
      const before = store.highWater();
      const result = handleRequest(Buffer.concat(chunks).toString('utf8'), deps);
      if (dataFile && store.highWater() !== before) {
        try {
          saveDataFile(dataFile, epoch, store);
        } catch (err) {
          log('Testserver: Ablage konnte nicht geschrieben werden (' + err.message + ')');
        }
      }
      sendJson(res, result);
    });
  });

  server.epoch = epoch;
  server.store = store;
  return server;
}

function parseArgs(argv, env) {
  const options = {
    port: env.TODO_DEV_PORT,
    data: env.TODO_DEV_DATA,
    epoch: env.TODO_DEV_EPOCH
  };
  for (let i = 0; i < argv.length; i++) {
    const name = argv[i];
    const value = argv[i + 1];
    if (name === '--port' || name === '--data' || name === '--epoch') {
      if (value === undefined) throw new Error('Wert fehlt für ' + name);
      options[name.slice(2)] = value;
      i++;
    } else {
      throw new Error('Unbekanntes Argument: ' + name);
    }
  }
  let port = DEFAULT_PORT;
  if (options.port !== undefined && options.port !== '') {
    port = Number(options.port);
    if (!Number.isInteger(port) || port < 0 || port > 65535) {
      throw new Error('Ungültiger Port: ' + options.port);
    }
  }
  return {
    port,
    dataFile: options.data || null,
    epoch: options.epoch || null
  };
}

function main() {
  const key = process.env.TODO_DEV_KEY;
  if (typeof key !== 'string' || key.length === 0) {
    console.error('Fehler: Umgebungsvariable TODO_DEV_KEY ist nicht gesetzt.');
    console.error('Beispiel (Git Bash): TODO_DEV_KEY=mein-testschluessel npm --prefix server run dev');
    process.exit(1);
  }
  let args;
  try {
    args = parseArgs(process.argv.slice(2), process.env);
  } catch (err) {
    console.error('Fehler: ' + err.message);
    process.exit(1);
  }
  let server;
  try {
    server = createDevServer({ keyHash: sha256Hex(key), epoch: args.epoch, dataFile: args.dataFile });
  } catch (err) {
    console.error('Fehler: ' + err.message);
    process.exit(1);
  }
  server.on('error', (err) => {
    console.error('Fehler: Testserver konnte nicht starten (' + err.message + ')');
    process.exit(1);
  });
  const pidFile = args.dataFile ? path.resolve(args.dataFile) + '.pid' : null;
  server.listen(args.port, HOST, () => {
    if (pidFile) fs.writeFileSync(pidFile, String(process.pid), 'utf8');
    const { port } = server.address();
    const where = args.dataFile ? 'Datei ' + path.resolve(args.dataFile) : 'Arbeitsspeicher';
    console.log(`ToDo-Planer-Testserver läuft: http://${HOST}:${port}/ ` +
      `(Android-Emulator: http://10.0.2.2:${port}/), epoch ${server.epoch}, Ablage: ${where}`);
  });
  const stop = () => {
    if (pidFile) removePidFile(pidFile);
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

function removePidFile(file) {
  try {
    if (fs.readFileSync(file, 'utf8') === String(process.pid)) fs.unlinkSync(file);
  } catch {
    // already gone
  }
}

if (require.main === module) main();

module.exports = {
  createDevServer,
  parseArgs,
  sha256Hex,
  loadDataFile,
  saveDataFile,
  DEFAULT_PORT,
  HOST,
  DATA_FORMAT
};

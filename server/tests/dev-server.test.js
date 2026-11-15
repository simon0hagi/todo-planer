'use strict';
// Local test server over real HTTP on 127.0.0.1.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createDevServer, parseArgs, sha256Hex } = require('../dev/server.js');
const { LIMITS } = require('../src/SyncCore.js');
const { TEST_KEY, task } = require('./helpers.js');

const SERVER_SCRIPT = path.join(__dirname, '..', 'dev', 'server.js');
const T = '2026-11-15T09:00:00.000Z';

async function start(options = {}) {
  const server = createDevServer({ keyHash: sha256Hex(TEST_KEY), log: () => {}, ...options });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}/`;
  return { server, url, close: () => new Promise((resolve) => server.close(resolve)) };
}

function post(url, body) {
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: typeof body === 'string' ? body : JSON.stringify(body)
  });
}

test('Rundlauf über HTTP: ping, sync, CORS', async () => {
  const { server, url, close } = await start({ epoch: 'e-test' });
  try {
    const ping = await post(url, { v: 1, key: TEST_KEY, action: 'ping', deviceId: 'd1' });
    assert.equal(ping.status, 200);
    assert.equal(ping.headers.get('access-control-allow-origin'), '*');
    assert.match(ping.headers.get('content-type'), /^application\/json/);
    assert.deepEqual(await ping.json(), { ok: true, epoch: 'e-test', cursor: 0 });

    const changes = [task('a', T, { title: 'Äpfel kaufen 🍎' })];
    const sync = await post(url, { v: 1, key: TEST_KEY, action: 'sync', deviceId: 'd1', cursor: 0, changes });
    assert.deepEqual(await sync.json(), { ok: true, epoch: 'e-test', cursor: 1, changes, more: false });

    const wrong = await post(url, { v: 1, key: 'falsch', action: 'ping' });
    assert.equal(wrong.status, 200);
    assert.deepEqual(await wrong.json(), { ok: false, error: 'auth' });
    assert.equal(server.store.size(), 1);
  } finally {
    await close();
  }
});

test('OPTIONS beantwortet die Vorab-Anfrage', async () => {
  const { url, close } = await start();
  try {
    const res = await fetch(url, {
      method: 'OPTIONS',
      headers: { Origin: 'http://localhost:5173', 'Access-Control-Request-Method': 'POST' }
    });
    assert.equal(res.status, 204);
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
    assert.match(res.headers.get('access-control-allow-methods'), /POST/);
    assert.match(res.headers.get('access-control-allow-headers'), /Content-Type/);
  } finally {
    await close();
  }
});

test('GET liefert nur einen Hinweis, PUT wird abgelehnt', async () => {
  const { url, close } = await start({ epoch: 'geheim-nicht' });
  try {
    const get = await fetch(url);
    assert.equal(get.status, 200);
    const text = await get.text();
    assert.match(text, /ToDo-Planer-Testserver/);
    assert.ok(!text.includes('geheim-nicht'));
    const put = await fetch(url, { method: 'PUT', body: '{}' });
    assert.equal(put.status, 405);
  } finally {
    await close();
  }
});

test('Zu großer Rumpf -> bad_request, ungültiges JSON -> bad_request', async () => {
  const { url, close } = await start();
  try {
    const big = await post(url, 'x'.repeat(LIMITS.maxBodyBytes + 1));
    assert.deepEqual(await big.json(), { ok: false, error: 'bad_request' });
    const invalid = await post(url, '{"v":1,');
    assert.deepEqual(await invalid.json(), { ok: false, error: 'bad_request' });
  } finally {
    await close();
  }
});

test('Ablage in einer Datei übersteht einen Neustart (gleiche epoch)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'todo-dev-'));
  const file = path.join(dir, 'daten.json');
  try {
    const first = await start({ dataFile: file });
    const epoch = first.server.epoch;
    await post(first.url, { v: 1, key: TEST_KEY, action: 'sync', cursor: 0, changes: [task('a', T), task('b', T)] });
    await first.close();
    assert.ok(!fs.readFileSync(file, 'utf8').includes(TEST_KEY));

    const second = await start({ dataFile: file });
    try {
      assert.equal(second.server.epoch, epoch);
      const res = await post(second.url, { v: 1, key: TEST_KEY, action: 'sync', cursor: 0, changes: [] });
      const body = await res.json();
      assert.equal(body.cursor, 2);
      assert.deepEqual(body.changes.map((r) => r.id), ['a', 'b']);
    } finally {
      await second.close();
    }
  } finally {
    for (const name of fs.readdirSync(dir)) fs.unlinkSync(path.join(dir, name));
    fs.rmdirSync(dir);
  }
});

test('parseArgs: Vorgaben, Argumente, Fehler', () => {
  assert.deepEqual(parseArgs([], {}), { port: 8787, dataFile: null, epoch: null });
  assert.deepEqual(parseArgs(['--port', '9000', '--data', 'x.json'], { TODO_DEV_PORT: '1' }), { port: 9000, dataFile: 'x.json', epoch: null });
  assert.equal(parseArgs([], { TODO_DEV_PORT: '8800' }).port, 8800);
  assert.throws(() => parseArgs(['--port', 'abc'], {}));
  assert.throws(() => parseArgs(['--port'], {}));
  assert.throws(() => parseArgs(['--unbekannt'], {}));
});

function runScript(args, env) {
  return spawn(process.execPath, [SERVER_SCRIPT, ...args], { env, stdio: ['ignore', 'pipe', 'pipe'] });
}

function envWithout(name) {
  const env = { ...process.env };
  delete env[name];
  delete env.TODO_DEV_PORT;
  delete env.TODO_DEV_DATA;
  delete env.TODO_DEV_EPOCH;
  return env;
}

test('Start ohne TODO_DEV_KEY bricht mit klarer Meldung ab', async () => {
  const child = runScript([], envWithout('TODO_DEV_KEY'));
  let stderr = '';
  child.stderr.on('data', (d) => (stderr += d));
  const code = await new Promise((resolve) => child.on('exit', resolve));
  assert.equal(code, 1);
  assert.match(stderr, /TODO_DEV_KEY ist nicht gesetzt/);
});

test('Gestarteter Prozess beantwortet ping und gibt den Schlüssel nie aus', async () => {
  const child = runScript(['--port', '0'], { ...envWithout('TODO_DEV_KEY'), TODO_DEV_KEY: TEST_KEY });
  let output = '';
  child.stderr.on('data', (d) => (output += d));
  try {
    const url = await new Promise((resolve, reject) => {
      child.stdout.on('data', (d) => {
        output += d;
        const match = /http:\/\/127\.0\.0\.1:(\d+)\//.exec(output);
        if (match) resolve(match[0]);
      });
      child.on('exit', (code) => reject(new Error('exited with ' + code + ': ' + output)));
    });
    const res = await post(url, { v: 1, key: TEST_KEY, action: 'ping' });
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.cursor, 0);
  } finally {
    child.kill();
  }
  assert.ok(!output.includes(TEST_KEY));
});

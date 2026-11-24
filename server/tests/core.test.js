'use strict';
// Additional tests of the pure logic beyond spec/vectors/sync-server.json.

const test = require('node:test');
const assert = require('node:assert/strict');
const { handleRequest, LIMITS, utf8Length, parseTime } = require('../src/SyncCore.js');
const { createMemoryStore } = require('../src/memory-store.js');
const { TEST_KEY, makeDeps, task, syncBody } = require('./helpers.js');

const T = '2026-11-15T09:00:00.000Z';
const BAD = { ok: false, error: 'bad_request' };

function uploadMany(deps, count, prefix = 'r') {
  for (let start = 0; start < count; start += LIMITS.maxChanges) {
    const changes = [];
    for (let i = start; i < Math.min(count, start + LIMITS.maxChanges); i++) {
      changes.push(task(`${prefix}${i}`, T, { n: i }));
    }
    const result = handleRequest(syncBody(deps.store.highWater(), changes), deps);
    assert.equal(result.ok, true);
  }
}

test('Seitenweise Abholen: 1203 Datensätze in Seiten zu 500', () => {
  const { deps } = makeDeps();
  uploadMany(deps, 1203);
  assert.equal(deps.store.highWater(), 1203);

  const page1 = handleRequest(syncBody(0, [], { deviceId: 'd2' }), deps);
  assert.equal(page1.changes.length, 500);
  assert.equal(page1.cursor, 500);
  assert.equal(page1.more, true);
  assert.equal(page1.changes[0].id, 'r0');
  assert.equal(page1.changes[499].id, 'r499');

  const page2 = handleRequest(syncBody(page1.cursor, []), deps);
  assert.equal(page2.changes.length, 500);
  assert.equal(page2.cursor, 1000);
  assert.equal(page2.more, true);
  assert.equal(page2.changes[0].id, 'r500');

  const page3 = handleRequest(syncBody(page2.cursor, []), deps);
  assert.equal(page3.changes.length, 203);
  assert.equal(page3.cursor, 1203);
  assert.equal(page3.more, false);

  // Exactly 500 left: no further page.
  const exact = handleRequest(syncBody(703, []), deps);
  assert.equal(exact.changes.length, 500);
  assert.equal(exact.more, false);
});

test('Seitenweise Abholen: Gewinner kommen hinter die 500 der Seite', () => {
  const { deps } = makeDeps();
  uploadMany(deps, 600);
  // Upload an older version of r5 (already below the cursor) and of r550 (beyond page 1).
  const result = handleRequest(syncBody(0, [
    task('r5', '2026-11-15T08:00:00.000Z'),
    task('r550', '2026-11-15T08:00:00.000Z')
  ]), deps);
  assert.equal(result.changes.length, 501);
  assert.equal(result.cursor, 500);
  assert.equal(result.more, true);
  assert.equal(result.changes[5].id, 'r5'); // in the page itself
  assert.deepEqual(result.changes.slice(500).map((r) => [r.id, r.updatedAt]), [['r550', T]]);
  // r5 is not repeated as a winner, only one entry per id.
  assert.equal(new Set(result.changes.map((r) => r.id)).size, 501);
});

test('Erneutes Senden desselben Uploads ist idempotent im Inhalt', () => {
  const { deps } = makeDeps();
  const changes = [task('a', T, { title: 'A' }), task('b', T, { title: 'B' })];
  const first = handleRequest(syncBody(0, changes), deps);
  const second = handleRequest(syncBody(0, changes), deps); // e.g. response was lost
  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  assert.deepEqual(second.changes, changes);
  assert.equal(deps.store.size(), 2); // no duplicates
  // Equal updatedAt counts as "newer or equal" (docs/SYNC.md), so the numbers move on.
  assert.equal(second.cursor, 4);
  const other = handleRequest(syncBody(0, [], { deviceId: 'd2' }), deps);
  assert.deepEqual(other.changes, changes);
});

test('Gleiche id zweimal in einer Anfrage: der letzte gültige Stand zählt', () => {
  const { deps } = makeDeps();
  handleRequest(syncBody(0, [task('a', '2026-11-15T09:30:00.000Z', { title: 'Server' })]), deps);
  const result = handleRequest(syncBody(1, [
    task('a', '2026-11-15T09:00:00.000Z', { title: 'alt' }), // loses -> winner noted
    task('a', '2026-11-15T09:45:00.000Z', { title: 'neu' }) // wins afterwards
  ]), deps);
  assert.deepEqual(result.changes, [task('a', '2026-11-15T09:45:00.000Z', { title: 'neu' })]);
  assert.equal(result.cursor, 2);
});

test('Zukunftszeit: genau 5 min voraus bleibt, 5 min + 1 ms wird gekappt', () => {
  const { deps, clock } = makeDeps();
  clock.now = Date.parse('2026-11-15T10:00:00.000Z');
  const result = handleRequest(syncBody(0, [
    task('x', '2026-11-15T10:05:00.000Z'),
    task('y', '2026-11-15T10:05:00.001Z')
  ]), deps);
  assert.equal(result.changes[0].updatedAt, '2026-11-15T10:05:00.000Z');
  assert.equal(result.changes[1].updatedAt, '2026-11-15T10:00:00.000Z');
});

test('Limits: Anzahl der Änderungen', () => {
  const { deps } = makeDeps();
  const make = (n) => Array.from({ length: n }, (_, i) => task(`id${i}`, T));
  assert.deepEqual(handleRequest(syncBody(0, make(201)), deps), BAD);
  assert.equal(deps.store.highWater(), 0);
  const ok = handleRequest(syncBody(0, make(200)), deps);
  assert.equal(ok.ok, true);
  assert.equal(ok.cursor, 200);
});

test('Limits: Größe eines Datensatzes (32 KiB, UTF-8)', () => {
  const { deps } = makeDeps();
  const base = task('big', T, { text: '' });
  const baseBytes = utf8Length(JSON.stringify(base));
  const exact = task('big', T, { text: 'x'.repeat(LIMITS.maxRecordBytes - baseBytes) });
  assert.equal(utf8Length(JSON.stringify(exact)), LIMITS.maxRecordBytes);
  assert.equal(handleRequest(syncBody(0, [exact]), deps).ok, true);

  const tooBig = task('big2', T, { text: 'x'.repeat(LIMITS.maxRecordBytes - baseBytes + 1) });
  assert.deepEqual(handleRequest(syncBody(1, [tooBig]), deps), BAD);

  // Multi-byte characters count as bytes, not as characters: 'ä' is 2 bytes.
  const umlauts = task('big3', T, { text: 'ä'.repeat(Math.ceil((LIMITS.maxRecordBytes - baseBytes) / 2) + 1) });
  assert.ok(JSON.stringify(umlauts).length < LIMITS.maxRecordBytes);
  assert.deepEqual(handleRequest(syncBody(1, [umlauts]), deps), BAD);

  // One invalid record rejects the whole request.
  assert.deepEqual(handleRequest(syncBody(1, [task('ok', T), tooBig]), deps), BAD);
  assert.equal(deps.store.get('ok'), null);
});

test('Limits: ganzer Rumpf (8 MiB), auch vor der Schlüsselprüfung', () => {
  const { deps, lockState } = makeDeps();
  const padding = ' '.repeat(LIMITS.maxBodyBytes);
  assert.deepEqual(handleRequest(syncBody(0, []) + padding, deps), BAD);
  assert.deepEqual(handleRequest(JSON.stringify({ key: 'falsch' }) + padding, deps), BAD);
  assert.equal(lockState.acquired, 0);
  // Just below the limit is accepted.
  const body = syncBody(0, [task('a', T)]);
  const fits = body + ' '.repeat(LIMITS.maxBodyBytes - Buffer.byteLength(body));
  assert.equal(handleRequest(fits, deps).ok, true);
});

test('Feldprüfung je Datensatz', () => {
  const { deps } = makeDeps();
  const cases = [
    { ...task('a', T), id: '' },
    { ...task('a', T), id: 'x'.repeat(65) },
    { ...task('a', T), id: 5 },
    { ...task('a', T), type: '' },
    { ...task('a', T), type: 'x'.repeat(33) },
    { ...task('a', T), type: 'task1' },
    { ...task('a', T), type: 'täsk' },
    { ...task('a', T), updatedAt: '2026-11-15T09:00:00Z' }, // no milliseconds
    { ...task('a', T), updatedAt: '2026-11-15T09:00:00.000+01:00' },
    { ...task('a', T), updatedAt: '2026-02-30T09:00:00.000Z' },
    { ...task('a', T), updatedAt: 1763197200000 },
    { ...task('a', T), deleted: 'false' },
    { id: 'a', type: 'task', updatedAt: T },
    null,
    [],
    'a'
  ];
  for (const record of cases) {
    assert.deepEqual(handleRequest(syncBody(0, [record]), deps), BAD, JSON.stringify(record));
  }
  assert.equal(handleRequest(syncBody(0, [task('x'.repeat(64), T)]), deps).ok, true);
  assert.equal(handleRequest(syncBody(1, [{ ...task('b', T), type: 'x'.repeat(32) }]), deps).ok, true);
});

test('Feldprüfung der Anfrage', () => {
  const { deps } = makeDeps();
  const base = { v: 1, key: TEST_KEY, action: 'sync', deviceId: 'd1', cursor: 0, changes: [] };
  const cases = [
    { ...base, cursor: -1 },
    { ...base, cursor: 1.5 },
    { ...base, cursor: '0' },
    { ...base, cursor: undefined },
    { ...base, changes: undefined },
    { ...base, changes: {} },
    { ...base, deviceId: 42 },
    { ...base, deviceId: '' },
    { ...base, action: undefined },
    { ...base, action: 'PING' }
  ];
  for (const body of cases) {
    assert.deepEqual(handleRequest(JSON.stringify(body), deps), BAD, JSON.stringify(body));
  }
  // deviceId is only for diagnostics and may be missing.
  const { deviceId, ...withoutDevice } = base;
  assert.equal(handleRequest(JSON.stringify(withoutDevice), deps).ok, true);
});

test('Ungültiges JSON und Rumpf, der kein Objekt ist', () => {
  const { deps } = makeDeps();
  for (const raw of ['', '{', 'key=test-key', '{"v":1,"key":"test-key",}', '[]', '[{"v":1}]', '"test-key"', '42', 'null', 'true']) {
    assert.deepEqual(handleRequest(raw, deps), BAD, raw);
  }
  assert.deepEqual(handleRequest(undefined, deps), BAD);
  assert.deepEqual(handleRequest(Buffer.from('{}'), deps), BAD);
});

test('Reihenfolge der Prüfungen: JSON vor Schlüssel vor Version vor Rest', () => {
  const { deps } = makeDeps();
  const r = (body) => handleRequest(JSON.stringify(body), deps);
  assert.deepEqual(r({ v: 2, action: 'unsinn', cursor: -1 }), { ok: false, error: 'auth' });
  assert.deepEqual(r({ v: 2, key: 42, action: 'ping' }), { ok: false, error: 'auth' });
  assert.deepEqual(r({ v: 2, key: 'x'.repeat(10000), action: 'ping' }), { ok: false, error: 'auth' });
  assert.deepEqual(r({ v: 2, key: TEST_KEY, action: 'unsinn', cursor: -1 }), { ok: false, error: 'version' });
  assert.deepEqual(r({ key: TEST_KEY, action: 'ping' }), { ok: false, error: 'version' });
  assert.deepEqual(r({ v: '1', key: TEST_KEY, action: 'ping' }), { ok: false, error: 'version' });
  assert.deepEqual(r({ v: 1, key: TEST_KEY, action: 'unsinn' }), BAD);
});

test('Nicht eingerichteter Server (kein Hash) lehnt jeden Schlüssel ab', () => {
  const { deps } = makeDeps();
  const { createKeyVerifier } = require('../src/SyncCore.js');
  deps.verifyKey = createKeyVerifier('', () => '');
  assert.deepEqual(handleRequest(JSON.stringify({ v: 1, key: TEST_KEY, action: 'ping' }), deps), { ok: false, error: 'auth' });
  deps.verifyKey = createKeyVerifier('kein-hash', () => 'kein-hash');
  assert.deepEqual(handleRequest(JSON.stringify({ v: 1, key: TEST_KEY, action: 'ping' }), deps), { ok: false, error: 'auth' });
});

function spyStore(inner) {
  const calls = [];
  const spy = {};
  for (const name of ['highWater', 'get', 'put', 'since', 'flush', 'purgeState', 'setPurgeState', 'all', 'remove']) {
    spy[name] = (...args) => {
      calls.push(name);
      return inner[name](...args);
    };
  }
  return { spy, calls };
}

test('Schneller Weg: nichts zu tun -> nur Höchststand gelesen, keine Sperre', () => {
  const inner = createMemoryStore();
  const { deps: setupDeps } = makeDeps({ store: inner });
  handleRequest(syncBody(0, [task('a', T), task('b', T)]), setupDeps);

  const { spy, calls } = spyStore(inner);
  const { deps, lockState } = makeDeps({ store: spy });
  const result = handleRequest(syncBody(2, []), deps);
  assert.deepEqual(result, { ok: true, epoch: 'e1', cursor: 2, changes: [], more: false });
  // The purge state (script properties) is checked before the fast path (AP21).
  assert.deepEqual(calls, ['purgeState', 'highWater']);
  assert.equal(lockState.acquired, 0);

  // ping also only reads the high-water mark.
  calls.length = 0;
  assert.deepEqual(handleRequest(JSON.stringify({ v: 1, key: TEST_KEY, action: 'ping' }), deps), { ok: true, epoch: 'e1', cursor: 2 });
  assert.deepEqual(calls, ['highWater']);

  // Not the fast path: older cursor -> records are read under the lock.
  calls.length = 0;
  const behind = handleRequest(syncBody(1, []), deps);
  assert.equal(behind.changes.length, 1);
  assert.ok(calls.includes('since'));
  // Checked again under the lock.
  assert.equal(calls.filter((c) => c === 'purgeState').length, 2);
  assert.equal(lockState.acquired, 1);
});

test('Sperre belegt -> busy, nichts gespeichert', () => {
  const { deps, lockState } = makeDeps();
  lockState.busy = true;
  assert.deepEqual(handleRequest(syncBody(0, [task('a', T)]), deps), { ok: false, error: 'busy' });
  assert.equal(deps.store.highWater(), 0);
});

test('Interner Fehler -> server, ohne Einzelheiten; Sperre wird freigegeben', () => {
  const { deps, lockState, logs } = makeDeps();
  deps.store = { ...createMemoryStore(), put() { throw new Error('Tabelle kaputt'); } };
  const result = handleRequest(syncBody(0, [task('a', T)]), deps);
  assert.deepEqual(result, { ok: false, error: 'server' });
  assert.equal(lockState.held, false);
  assert.equal(logs.length, 1);
  assert.ok(!logs[0].includes(TEST_KEY));

  const { deps: noEpoch } = makeDeps({ epoch: '' });
  assert.deepEqual(handleRequest(JSON.stringify({ v: 1, key: TEST_KEY, action: 'ping' }), noEpoch), { ok: false, error: 'server' });
});

test('Ungültiges JSON wird nicht protokolliert (der Rumpf enthält den Schlüssel)', () => {
  const { deps, logs } = makeDeps();
  handleRequest(`{"v":1,"key":"${TEST_KEY}",`, deps);
  assert.deepEqual(logs, []);
});

test('Gespeicherter Datensatz mit unlesbarer Zeit verliert', () => {
  const store = createMemoryStore({
    highWater: 1,
    records: [{ id: 'a', type: 'task', nummer: 1, updatedAt: 'kaputt', deleted: false, json: '{"id":"a"}' }]
  });
  const { deps } = makeDeps({ store });
  const result = handleRequest(syncBody(1, [task('a', T)]), deps);
  assert.deepEqual(result.changes, [task('a', T)]);
});

test('Hilfsfunktionen: utf8Length und parseTime', () => {
  assert.equal(utf8Length('aä€😀'), 1 + 2 + 3 + 4);
  assert.equal(utf8Length('\ud800'), 3);
  assert.equal(utf8Length('😀'), Buffer.byteLength('😀'));
  assert.equal(parseTime('2026-11-15T10:00:00.000Z'), Date.UTC(2026, 10, 15, 10));
  assert.ok(Number.isNaN(parseTime('2026-11-15')));
});

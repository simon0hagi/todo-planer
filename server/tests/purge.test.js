'use strict';
// Purge (AP21, docs/SYNC.md "Aufräumen"): purgeSet with spec/vectors/purgeSet.json (Node and
// Apps Script context), purge run and purge check of the logic, sheet store, trigger and menu of
// the Apps Script binding, purge tool of the local test server.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { handleRequest, runPurge, purgeSet } = require('../src/SyncCore.js');
const { createMemoryStore } = require('../src/memory-store.js');
const { createDevServer, sha256Hex } = require('../dev/server.js');
const { parsePurgeArgs, purgeDataFile } = require('../dev/purge.js');
const { TEST_KEY, makeDeps, task, syncBody, createGasEnvironment } = require('./helpers.js');

const PURGE_VECTORS = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', '..', 'spec', 'vectors', 'purgeSet.json'), 'utf8')
);
const PURGE_TOOL = path.join(__dirname, '..', 'dev', 'purge.js');

const OLD = '2026-01-10T10:00:00.000Z';
const NEW = '2026-11-20T10:00:00.000Z';
const C = '2026-05-28T00:00:00.000Z';

function plain(value) {
  return JSON.parse(JSON.stringify(value));
}

// ---------------------------------------------------------------------------------------------
// purgeSet
// ---------------------------------------------------------------------------------------------

test('purgeSet-Vektoren: Datei hat den erwarteten Aufbau', () => {
  assert.equal(PURGE_VECTORS.function, 'purgeSet');
  assert.ok(PURGE_VECTORS.cases.length >= 4);
});

for (const testCase of PURGE_VECTORS.cases) {
  test(`purgeSet (Node): ${testCase.name}`, () => {
    const input = structuredClone(testCase.input);
    assert.deepEqual(purgeSet(input.records, input.before), testCase.expected);
    assert.deepEqual(input, testCase.input, 'Eingabe bleibt unverändert');
  });

  test(`purgeSet (Apps Script): ${testCase.name}`, () => {
    const env = createGasEnvironment();
    const result = env.context.syncPurgeSet_(structuredClone(testCase.input.records), testCase.input.before);
    assert.deepEqual(plain(result), testCase.expected);
  });
}

test('purgeSet: ungültige Grenze wirft, Fremdes im Bestand wird übergangen', () => {
  assert.throws(() => purgeSet([], 'gestern'));
  const records = [null, 42, 'x', [], { id: 'a', type: 'task', updatedAt: OLD, deleted: 'ja' },
    { id: 'x'.repeat(65), type: 'task', updatedAt: OLD, deleted: true },
    { id: 'b', type: 'ta-sk', updatedAt: OLD, deleted: true },
    { id: 'c', type: 'task', updatedAt: '2026-02-30T10:00:00.000Z', deleted: true }];
  assert.deepEqual(purgeSet(records, C), []);
});

test('purgeSet: Erinnerung einer Unteraufgabe gehört zum Baum der Elternaufgabe', () => {
  const records = [
    task('T', OLD, { parentId: null, completedAt: OLD }),
    task('s', OLD, { parentId: 'T', completedAt: null }),
    { id: 'r', type: 'reminder', updatedAt: NEW, deleted: false, taskId: 's' }
  ];
  // The reminder of the subtask is newer -> the whole tree stays.
  assert.deepEqual(purgeSet(records, C), []);
  records[2].updatedAt = OLD;
  assert.deepEqual(purgeSet(records, C).map((r) => r.id), ['r', 'T', 's']);
});

// ---------------------------------------------------------------------------------------------
// Purge run and purge check (pure logic)
// ---------------------------------------------------------------------------------------------

function seeded(changes, now = OLD) {
  const env = makeDeps({ now: Date.parse(now) });
  const result = handleRequest(syncBody(0, changes), env.deps);
  assert.equal(result.ok, true);
  return env;
}

test('Aufräumlauf: Sperre belegt -> busy, nichts geändert', () => {
  const { deps, lockState, clock } = seeded([task('a', OLD, { deleted: true })]);
  clock.now = Date.parse(NEW);
  lockState.busy = true;
  assert.deepEqual(runPurge(deps), { ok: false, error: 'busy' });
  assert.deepEqual(deps.store.purgeState(), { purgedBefore: null, purgedCursor: 0 });
  assert.equal(deps.store.size(), 1);
});

test('Aufräumlauf: Höchststand bleibt, Nummern werden nicht wieder vergeben', () => {
  const { deps, clock } = seeded([task('a', OLD, { deleted: true }), task('b', OLD)]);
  clock.now = Date.parse(NEW);
  const result = runPurge(deps);
  assert.deepEqual(result.removed, ['a']);
  assert.equal(deps.store.highWater(), 2);
  assert.deepEqual(deps.store.purgeState().purgedCursor, 1);
  const next = handleRequest(syncBody(2, [task('c', NEW)], { purgedBefore: result.purgedBefore }), deps);
  assert.equal(next.cursor, 3);
});

test('Aufräumlauf: Aufräumstand wird vor dem Entfernen gespeichert; Fehler -> server, Sperre frei', () => {
  const { deps, clock, lockState, logs } = seeded([task('a', OLD, { deleted: true })]);
  clock.now = Date.parse(NEW);
  const order = [];
  const inner = deps.store;
  deps.store = {
    ...inner,
    purgeState: () => inner.purgeState(),
    setPurgeState(state) {
      order.push('setPurgeState');
      inner.setPurgeState(state);
    },
    remove(ids) {
      order.push('remove');
      inner.remove(ids);
    },
    flush() {
      order.push('flush');
      throw new Error('Tabelle kaputt');
    }
  };
  assert.deepEqual(runPurge(deps), { ok: false, error: 'server' });
  assert.deepEqual(order, ['setPurgeState', 'remove', 'flush']);
  assert.equal(lockState.held, false);
  assert.equal(logs.length, 1);
});

test('Aufräumlauf: kaputtes JSON im Speicher bleibt, gelöschte Einstellungen -> Vorgabe 6 Monate', () => {
  const OLD = '2025-12-01T10:00:00.000Z';
  const store = createMemoryStore({
    highWater: 3,
    records: [
      { id: 'kaputt', type: 'task', nummer: 1, updatedAt: OLD, deleted: true, json: '{kaputt' },
      { id: 'settings', type: 'settings', nummer: 2, updatedAt: OLD, deleted: true,
        json: JSON.stringify({ id: 'settings', type: 'settings', updatedAt: OLD, deleted: true, purgeMonths: 1 }) },
      { id: 'd', type: 'task', nummer: 3, updatedAt: OLD, deleted: true,
        json: JSON.stringify(task('d', OLD, { deleted: true })) }
    ]
  });
  const { deps } = makeDeps({ store, now: Date.parse('2026-07-01T00:00:00.000Z') });
  const result = runPurge(deps);
  // 6 months (deleted settings record): C = 2026-01-02, d and settings are older.
  assert.equal(result.purgedBefore, '2026-01-02T00:00:00.000Z');
  assert.deepEqual(result.removed, ['d', 'settings']);
  assert.equal(store.size(), 1);
  assert.equal(result.purgedCursor, 3);
});

test('Prüfung: purgedBefore nur als Zeitpunkt oder null; gleich oder neuer ist in Ordnung', () => {
  const { deps, clock } = seeded([task('a', OLD, { deleted: true })]);
  clock.now = Date.parse(NEW);
  const { purgedBefore } = runPurge(deps);
  for (const bad of [42, '', true, {}, [], '2026-05-28']) {
    assert.deepEqual(handleRequest(syncBody(1, [], { purgedBefore: bad }), deps), { ok: false, error: 'bad_request' });
  }
  assert.equal(handleRequest(syncBody(1, [], { purgedBefore }), deps).ok, true);
  assert.equal(handleRequest(syncBody(1, [], { purgedBefore: NEW }), deps).ok, true);
  const behind = handleRequest(syncBody(1, [], { purgedBefore: null }), deps);
  assert.deepEqual(behind, { ok: false, error: 'purge', epoch: 'e1', purgedBefore, purgedCursor: 1 });
  // ping stays unchanged.
  assert.deepEqual(handleRequest(JSON.stringify({ v: 1, key: TEST_KEY, action: 'ping' }), deps),
    { ok: true, epoch: 'e1', cursor: 1 });
});

test('Prüfung unter der Sperre: Aufräumen zwischen schnellem Weg und Sperre wird erkannt', () => {
  const { deps } = seeded([task('a', OLD)]);
  const inner = deps.store;
  let reads = 0;
  deps.store = {
    ...inner,
    purgeState() {
      reads += 1;
      // First read (before the fast path): nothing purged yet; second read: purged meanwhile.
      return reads === 1 ? { purgedBefore: null, purgedCursor: 0 } : { purgedBefore: C, purgedCursor: 1 };
    }
  };
  const result = handleRequest(syncBody(1, [task('b', NEW)]), deps);
  assert.deepEqual(result, { ok: false, error: 'purge', epoch: 'e1', purgedBefore: C, purgedCursor: 1 });
  assert.equal(inner.get('b'), null, 'nichts aus changes gespeichert');
  assert.equal(reads, 2);
});

// ---------------------------------------------------------------------------------------------
// Apps Script: sheet store, trigger, menu
// ---------------------------------------------------------------------------------------------

function gasSetUp() {
  const env = createGasEnvironment();
  env.setClock(OLD);
  env.context.setupServer();
  return { env, key: env.lastDialogKey() };
}

function gasSync(env, key, cursor, changes, extra = {}) {
  return env.post({ v: 1, key, action: 'sync', deviceId: 'd1', cursor, changes, ...extra });
}

test('Einrichten legt den täglichen Auslöser genau einmal an', () => {
  const { env } = gasSetUp();
  assert.deepEqual(env.triggers, [{ handler: 'runDailyPurge', kind: 'time', everyDays: 1, atHour: 3 }]);
  env.context.setupServer(); // already set up: only a note, no second trigger
  assert.equal(env.triggers.length, 1);
  assert.match(env.alerts[env.alerts.length - 1][1], /Aufräum-Auslöser ist vorhanden/);

  // Server from before AP21: "Einrichten" adds the missing trigger.
  env.triggers.length = 0;
  env.context.setupServer();
  assert.equal(env.triggers.length, 1);
  assert.match(env.alerts[env.alerts.length - 1][1], /wurde jetzt angelegt/);
});

test('Apps Script: Aufräumen schreibt das Blatt in einem Zug neu und lässt es schrumpfen', () => {
  const { env, key } = gasSetUp();
  const changes = [];
  for (let i = 0; i < 30; i++) changes.push(task(`d${String(i).padStart(2, '0')}`, OLD, { deleted: true }));
  changes.push(task('keep', OLD), task('done', OLD, { completedAt: OLD }));
  assert.equal(gasSync(env, key, 0, changes).cursor, 32);
  const sheet = env.sheets.get('Daten');
  assert.equal(sheet.getLastRow(), 33);
  const maxBefore = sheet.getMaxRows();

  env.setClock(NEW);
  const setValuesBefore = env.counts.setValues;
  const result = env.context.gasPurge_();
  assert.equal(result.ok, true);
  assert.equal(result.removed.length, 31);
  assert.equal(env.counts.setValues - setValuesBefore, 1, 'ein setValues für das ganze Blatt');
  assert.equal(sheet.getLastRow(), 2);
  assert.equal(sheet.getMaxRows(), maxBefore - 31);
  assert.equal(sheet.data[1][0], 'keep');
  assert.equal(env.properties.get('SYNC_HIGH_WATER'), '32');
  assert.equal(env.properties.get('SYNC_PURGED_BEFORE'), result.purgedBefore);
  assert.equal(env.properties.get('SYNC_PURGED_CURSOR'), '32');

  // The next request sees the new state; old devices must catch up first.
  assert.equal(gasSync(env, key, 32, []).error, 'purge');
  const fresh = gasSync(env, key, 0, [], { purgedBefore: result.purgedBefore });
  assert.deepEqual(fresh.changes.map((r) => r.id), ['keep']);
  // Nothing left above the page: cursor = high-water mark, even though row 32 was purged
  // (SYNC.md, Server step 4, amended after AP21).
  assert.equal(fresh.cursor, 32);
});

test('Apps Script: doppelte Zeilen einer entfernten id gehen mit, kaputte Zeilen bleiben', () => {
  const { env, key } = gasSetUp();
  gasSync(env, key, 0, [task('a', OLD, { deleted: true }), task('b', OLD)]);
  const sheet = env.sheets.get('Daten');
  // Older duplicate of "a" and a broken row, e.g. after manual edits.
  sheet.getRange(4, 1, 2, 6).setValues([
    ['a', 'task', 1, OLD, false, JSON.stringify(task('a', OLD))],
    ['x', 'task', 'keine Nummer', OLD, false, 'kein json']
  ]);
  env.setClock(NEW);
  assert.deepEqual(plain(env.context.gasPurge_().removed), ['a']);
  assert.deepEqual(sheet.data.slice(1, sheet.getLastRow()).map((row) => row[0]), ['b', 'x']);
});

test('Apps Script: alles entfernt -> eine leere Zeile bleibt unter der Kopfzeile', () => {
  const { env, key } = gasSetUp();
  gasSync(env, key, 0, [task('a', OLD, { deleted: true })]);
  const sheet = env.sheets.get('Daten');
  // A sheet with exactly header + one data row.
  while (sheet.getMaxRows() > 2) sheet.deleteRows(3, 1);
  env.setClock(NEW);
  assert.equal(env.context.gasPurge_().removed.length, 1);
  assert.equal(sheet.getLastRow(), 1);
  assert.equal(sheet.getMaxRows(), 2);
});

test('Apps Script: täglicher Lauf protokolliert nur Zahlen; belegt -> übersprungen', () => {
  const { env, key } = gasSetUp();
  gasSync(env, key, 0, [task('geheim-titel', OLD, { deleted: true, title: 'Geheim' })]);
  env.setClock(NEW);
  env.lockState.busy = true;
  env.context.runDailyPurge();
  assert.match(env.logs[env.logs.length - 1], /purge skipped: busy/);
  env.lockState.busy = false;
  env.context.runDailyPurge();
  assert.match(env.logs[env.logs.length - 1], /purge: 1 rows removed, purgedBefore 2026-/);
  assert.ok(env.logs.every((line) => !line.includes('Geheim') && !line.includes(key)));
});

test('Apps Script: „Jetzt aufräumen“ zeigt das Ergebnis; vor dem Einrichten nur ein Hinweis', () => {
  const bare = createGasEnvironment();
  bare.context.purgeNow();
  assert.match(bare.alerts[0][0], /Noch nicht eingerichtet/);

  const { env, key } = gasSetUp();
  gasSync(env, key, 0, [task('a', OLD, { deleted: true }), task('b', OLD, { deleted: true })]);
  env.setClock(NEW);
  env.context.purgeNow();
  const [title, text] = env.alerts[env.alerts.length - 1];
  assert.equal(title, 'Aufgeräumt');
  assert.match(text, /^2 Zeilen entfernt\. Aufgeräumt bis 2026-05-24T10:00:00\.000Z \(UTC\)\. Der tägliche Auslöser ist vorhanden\.$/);

  env.lockState.busy = true;
  env.context.purgeNow();
  assert.match(env.alerts[env.alerts.length - 1][0], /beschäftigt/);
});

// ---------------------------------------------------------------------------------------------
// Local test server: data file and purge tool
// ---------------------------------------------------------------------------------------------

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'todo-purge-'));
}

function removeDir(dir) {
  for (const name of fs.readdirSync(dir)) fs.unlinkSync(path.join(dir, name));
  fs.rmdirSync(dir);
}

async function startDev(file) {
  const server = createDevServer({ keyHash: sha256Hex(TEST_KEY), dataFile: file, log: () => {} });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}/`;
  const post = async (body) =>
    (await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) })).json();
  return { server, post, close: () => new Promise((resolve) => server.close(resolve)) };
}

test('parsePurgeArgs: Datei Pflicht, nur eines von --before/--now, Zeitpunkte streng', () => {
  assert.deepEqual(parsePurgeArgs(['--data', 'd.json', '--before', C]), { data: 'd.json', before: C, now: null });
  assert.deepEqual(parsePurgeArgs(['--data', 'd.json']), { data: 'd.json', before: null, now: null });
  assert.throws(() => parsePurgeArgs([]), /--data/);
  assert.throws(() => parsePurgeArgs(['--data', 'd.json', '--before', C, '--now', C]), /Nur eines/);
  assert.throws(() => parsePurgeArgs(['--data', 'd.json', '--before', 'gestern']), /Zeitpunkt/);
  assert.throws(() => parsePurgeArgs(['--data']), /Wert fehlt/);
  assert.throws(() => parsePurgeArgs(['--x']), /Unbekannt/);
});

test('Testserver + Werkzeug: Aufräumen mit Grenze, Neustart kennt den Aufräumstand', async () => {
  const dir = tempDir();
  const file = path.join(dir, 'daten.json');
  try {
    const first = await startDev(file);
    await first.post({ v: 1, key: TEST_KEY, action: 'sync', cursor: 0,
      changes: [task('a', OLD, { deleted: true }), task('b', OLD, { completedAt: OLD }), task('c', OLD)] });
    await first.close();

    const summary = purgeDataFile({ data: file, before: C, now: null });
    assert.deepEqual(summary, { rowsBefore: 3, rowsAfter: 1, purgedBefore: C, purgedCursor: 2, removed: ['a', 'b'] });
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(saved.records.length, 1);
    assert.equal(saved.highWater, 3);

    const second = await startDev(file);
    try {
      assert.deepEqual(await second.post({ v: 1, key: TEST_KEY, action: 'sync', cursor: 3, changes: [] }),
        { ok: false, error: 'purge', epoch: second.server.epoch, purgedBefore: C, purgedCursor: 2 });
      const fresh = await second.post({ v: 1, key: TEST_KEY, action: 'sync', cursor: 0, changes: [], purgedBefore: C });
      assert.deepEqual(fresh.changes.map((r) => r.id), ['c']);
    } finally {
      await second.close();
    }

    // --now: C = now - 6 months (no settings record); a smaller limit changes nothing.
    const later = purgeDataFile({ data: file, before: null, now: '2026-06-01T00:00:00.000Z' });
    assert.equal(later.purgedBefore, C, 'Grenze wächst nur');
    assert.deepEqual(later.removed, []);
  } finally {
    removeDir(dir);
  }
});

test('Werkzeug als Prozess: Ausgabe nur mit Zahlen; laufender Server blockiert', async () => {
  const dir = tempDir();
  const file = path.join(dir, 'daten.json');
  try {
    const dev = await startDev(file);
    await dev.post({ v: 1, key: TEST_KEY, action: 'sync', cursor: 0,
      changes: [task('weg', OLD, { deleted: true, title: 'Geheimer Titel' })] });
    await dev.close();

    // A pid file of a running process (this one) blocks the tool.
    fs.writeFileSync(file + '.pid', String(process.pid));
    const blocked = spawnSync(process.execPath, [PURGE_TOOL, '--data', file, '--before', C], { encoding: 'utf8' });
    assert.equal(blocked.status, 1);
    assert.match(blocked.stderr, /läuft noch/);
    fs.unlinkSync(file + '.pid');

    const run = spawnSync(process.execPath, [PURGE_TOOL, '--data', file, '--before', C], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, /Zeilen vorher: 1, nachher: 0, entfernt: 1/);
    assert.match(run.stdout, /purgedBefore: 2026-05-28T00:00:00\.000Z, purgedCursor: 1/);
    assert.ok(!run.stdout.includes('Geheimer Titel'));

    const missing = spawnSync(process.execPath, [PURGE_TOOL, '--data', path.join(dir, 'fehlt.json')], { encoding: 'utf8' });
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, /nicht gefunden/);
  } finally {
    removeDir(dir);
  }
});

test('Nach dem Entfernen der höchsten Zeile meldet sync den Höchststand, der schnelle Weg greift wieder', () => {
  const { deps, clock } = seeded([task('a', OLD), task('b', OLD, { deleted: true })]);
  clock.now = Date.parse(NEW);
  const purged = runPurge(deps);
  assert.deepEqual(purged.removed, ['b']);
  const purgedBefore = purged.purgedBefore;
  // Gerät stand bei 1 (hatte b nie): keine Zeile mehr über 1, trotzdem cursor = Höchststand 2.
  const first = handleRequest(syncBody(1, [], { purgedBefore }), deps);
  assert.equal(first.ok, true);
  assert.deepEqual(first.changes, []);
  assert.equal(first.cursor, 2);
  // Mit cursor 2 antwortet der schnelle Weg, ohne die Sperre zu holen.
  const second = handleRequest(syncBody(2, [], { purgedBefore }), deps);
  assert.deepEqual(second, { ok: true, epoch: 'e1', cursor: 2, changes: [], more: false });
});

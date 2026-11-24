'use strict';
// Apps Script binding (src/gas/Server.js) with small fakes of SpreadsheetApp, PropertiesService,
// LockService, Utilities, ContentService and HtmlService. Both source files are loaded into one
// vm context, unchanged, just like Apps Script loads them into one global scope.

const test = require('node:test');
const assert = require('node:assert/strict');
const { createGasEnvironment, sha256Hex, task } = require('./helpers.js');

const T = '2026-11-15T09:00:00.000Z';

function setUp() {
  const env = createGasEnvironment();
  env.setClock('2026-11-15T10:00:00.000Z');
  env.context.setupServer();
  return { env, key: env.lastDialogKey() };
}

test('onOpen legt das Menü an', () => {
  const env = createGasEnvironment();
  env.context.onOpen();
  assert.deepEqual(env.ui.menu.items, [
    ['Einrichten', 'setupServer'],
    ['Schlüssel neu erzeugen', 'regenerateKey'],
    ['Jetzt aufräumen', 'purgeNow']
  ]);
});

test('Einrichten: Blatt, epoch, Schlüssel-Hash; Schlüssel nur im Dialog', () => {
  const { env, key } = setUp();
  assert.match(key, /^[A-Za-z0-9_-]{43}$/); // 32 bytes base64url without padding
  assert.equal(env.properties.get('SYNC_KEY_HASH'), sha256Hex(key));
  assert.ok(env.properties.get('SYNC_EPOCH').length > 0);
  assert.equal(env.properties.get('SYNC_HIGH_WATER'), '0');
  for (const value of env.properties.values()) assert.ok(!value.includes(key));
  assert.deepEqual(env.logs, []);
  const sheet = env.sheets.get('Daten');
  assert.deepEqual(sheet.data, [['id', 'type', 'nummer', 'updatedAt', 'deleted', 'json']]);
  assert.equal(sheet.formats['A:B'], '@');
  assert.equal(env.dialogs.length, 1);
  assert.equal(env.lockState.held, false);

  // Second run does not replace the key.
  env.context.setupServer();
  assert.equal(env.dialogs.length, 1);
  assert.equal(env.properties.get('SYNC_KEY_HASH'), sha256Hex(key));
  assert.match(env.alerts.at(-1)[0], /Bereits eingerichtet/);
});

test('Einrichten mit vorhandenen Zeilen setzt die Nummerierung fort', () => {
  const { env, key } = setUp();
  env.post({ v: 1, key, action: 'sync', deviceId: 'd1', cursor: 0, changes: [task('a', T), task('b', T)] });
  const oldEpoch = env.properties.get('SYNC_EPOCH');
  env.properties.clear(); // e.g. script properties deleted by hand
  env.context.setupServer();
  const newKey = env.lastDialogKey();
  assert.notEqual(env.properties.get('SYNC_EPOCH'), oldEpoch);
  assert.equal(env.properties.get('SYNC_HIGH_WATER'), '2');
  const r = env.post({ v: 1, key: newKey, action: 'sync', cursor: 0, changes: [task('c', T)] });
  assert.equal(r.cursor, 3);
});

test('Dialog maskiert den Schlüssel als HTML', () => {
  const env = createGasEnvironment();
  env.context.gasShowKeyDialog_('<b>"x"&\'', 'Titel');
  const html = env.dialogs[0].html;
  assert.ok(html.includes('value="&lt;b&gt;&quot;x&quot;&amp;&#39;"'));
  assert.ok(!html.includes('<b>"x"'));
});

test('doPost: ping, sync, Zeilen im Blatt, Höchststand in den Eigenschaften', () => {
  const { env, key } = setUp();
  const epoch = env.properties.get('SYNC_EPOCH');
  assert.deepEqual(env.post({ v: 1, key, action: 'ping', deviceId: 'd1' }), { ok: true, epoch, cursor: 0 });
  assert.deepEqual(env.post({ v: 1, key: 'falsch', action: 'ping' }), { ok: false, error: 'auth' });

  const a = task('a', T, { title: 'A' });
  const r1 = env.post({ v: 1, key, action: 'sync', deviceId: 'd1', cursor: 0, changes: [a, task('=b', T)] });
  assert.equal(r1.cursor, 2);
  assert.equal(env.properties.get('SYNC_HIGH_WATER'), '2');
  const sheet = env.sheets.get('Daten');
  assert.deepEqual(sheet.data[1], ['a', 'task', 1, T, false, JSON.stringify(a)]);
  assert.equal(sheet.data[2][0], "'=b"); // never a formula in the display column
  assert.equal(JSON.parse(sheet.data[2][5]).id, '=b');

  // Update in place: same row, new number.
  const a2 = task('a', '2026-11-15T09:30:00.000Z', { title: 'A2' });
  const r2 = env.post({ v: 1, key, action: 'sync', cursor: 2, changes: [a2] });
  assert.deepEqual(r2, { ok: true, epoch, cursor: 3, changes: [a2], more: false });
  assert.equal(sheet.data.length, 3);
  assert.deepEqual(sheet.data[1], ['a', 'task', 3, a2.updatedAt, false, JSON.stringify(a2)]);
  assert.ok(env.counts.flush >= 2);
  assert.equal(env.lockState.held, false);
});

test('doPost: schneller Weg und ping öffnen die Tabelle nicht', () => {
  const { env, key } = setUp();
  env.post({ v: 1, key, action: 'sync', cursor: 0, changes: [task('a', T)] });
  env.counts.getActiveSpreadsheet = 0;
  env.counts.getValues = 0;
  const r = env.post({ v: 1, key, action: 'sync', cursor: 1, changes: [] });
  assert.deepEqual(r.changes, []);
  env.post({ v: 1, key, action: 'ping' });
  assert.equal(env.counts.getActiveSpreadsheet, 0);
  assert.equal(env.counts.getValues, 0);
});

test('doPost: Sheet liest manuell sortierte Zeilen und ignoriert kaputte', () => {
  const { env, key } = setUp();
  env.post({ v: 1, key, action: 'sync', cursor: 0, changes: [task('a', T), task('b', T), task('c', T)] });
  const sheet = env.sheets.get('Daten');
  sheet.data.splice(1, 3, sheet.data[3], sheet.data[1], ['', '', '', '', '', ''], sheet.data[2]);
  sheet.data.push(['x', 'task', 'keine Zahl', T, false, '{kaputt']);
  const r = env.post({ v: 1, key, action: 'sync', cursor: 0, changes: [] });
  assert.deepEqual(r.changes.map((x) => x.id), ['a', 'b', 'c']);
  assert.equal(r.cursor, 3);
});

test('doPost: Aktualisierungen schreiben wenige Bereiche', () => {
  const { env, key } = setUp();
  const many = Array.from({ length: 150 }, (_, i) => task(`r${i}`, T));
  env.post({ v: 1, key, action: 'sync', cursor: 0, changes: many });
  env.counts.setValues = 0;
  const later = '2026-11-15T09:10:00.000Z';
  // Rows 0, 5, 10 (one run thanks to the merge gap) and 140 (second run) plus one new row.
  const r = env.post({ v: 1, key, action: 'sync', cursor: 150, changes: [task('r0', later), task('r5', later), task('r10', later), task('r140', later), task('neu', later)] });
  assert.equal(r.cursor, 155);
  assert.equal(env.counts.setValues, 3);
  const sheet = env.sheets.get('Daten');
  assert.equal(sheet.data.length, 152);
  assert.equal(sheet.data[1][2], 151);
  assert.equal(sheet.data[2][2], 2); // unchanged row in a merged run keeps its values
  assert.equal(sheet.data[151][0], 'neu');
});

test('doPost: Sperre belegt -> busy; fehlendes Blatt -> server ohne Einzelheiten', () => {
  const { env, key } = setUp();
  env.lockState.busy = true;
  assert.deepEqual(env.post({ v: 1, key, action: 'sync', cursor: 0, changes: [task('a', T)] }), { ok: false, error: 'busy' });
  env.lockState.busy = false;
  env.sheets.delete('Daten');
  assert.deepEqual(env.post({ v: 1, key, action: 'sync', cursor: 0, changes: [task('a', T)] }), { ok: false, error: 'server' });
  assert.equal(env.logs.length, 1);
  assert.ok(!env.logs[0].includes(key));
  assert.equal(env.lockState.held, false);
});

test('doPost: ohne postData und mit ungültigem JSON -> bad_request', () => {
  const { env } = setUp();
  assert.deepEqual(JSON.parse(env.context.doPost({}).getContent()), { ok: false, error: 'bad_request' });
  assert.deepEqual(JSON.parse(env.context.doPost(undefined).getContent()), { ok: false, error: 'bad_request' });
  assert.deepEqual(env.post('{"key":'), { ok: false, error: 'bad_request' });
});

test('Nicht eingerichtet: doPost antwortet auth', () => {
  const env = createGasEnvironment();
  assert.deepEqual(env.post({ v: 1, key: 'test-key', action: 'ping' }), { ok: false, error: 'auth' });
});

test('Schlüssel neu erzeugen: alter Schlüssel ungültig, Daten bleiben', () => {
  const { env, key } = setUp();
  const epoch = env.properties.get('SYNC_EPOCH');
  env.post({ v: 1, key, action: 'sync', cursor: 0, changes: [task('a', T)] });

  env.ui.nextAnswer = 'NO';
  env.context.regenerateKey();
  assert.equal(env.dialogs.length, 1);
  assert.equal(env.properties.get('SYNC_KEY_HASH'), sha256Hex(key));

  env.ui.nextAnswer = 'YES';
  env.context.regenerateKey();
  const newKey = env.lastDialogKey();
  assert.notEqual(newKey, key);
  assert.deepEqual(env.post({ v: 1, key, action: 'ping' }), { ok: false, error: 'auth' });
  assert.deepEqual(env.post({ v: 1, key: newKey, action: 'ping' }), { ok: true, epoch, cursor: 1 });
  assert.equal(env.lockState.held, false);
});

test('Schlüssel neu erzeugen vor dem Einrichten: nur Hinweis', () => {
  const env = createGasEnvironment();
  env.context.regenerateKey();
  assert.equal(env.dialogs.length, 0);
  assert.match(env.alerts[0][0], /Noch nicht eingerichtet/);
});

test('doGet liefert nur einen Hinweistext', () => {
  const { env } = setUp();
  const out = env.context.doGet({ parameter: { key: 'x' } });
  assert.equal(out.mimeType, 'TEXT');
  assert.match(out.getContent(), /ToDo-Planer-Server/);
  assert.ok(!out.getContent().includes(env.properties.get('SYNC_EPOCH')));
});

test('gasSha256Hex_ wandelt vorzeichenbehaftete Bytes richtig um', () => {
  const env = createGasEnvironment();
  for (const text of ['', 'test-key', 'äöü😀']) {
    assert.equal(env.context.gasSha256Hex_(text), sha256Hex(text));
  }
});

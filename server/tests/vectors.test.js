'use strict';
// All cases of spec/vectors/sync-server.json, against the pure logic and against the
// Apps Script binding (with fakes of the Google services). A step with `purge: true` starts a
// purge run at `serverNow` and expects { purgedBefore, purgedCursor, removed } (AP21).

/** The part of a purge result that the vectors compare. */
function purgeOutcome(result) {
  assert.equal(result.ok, true, 'Aufräumlauf fehlgeschlagen: ' + JSON.stringify(result));
  // Through JSON: the Apps Script variant returns arrays of another realm (node:vm).
  return JSON.parse(JSON.stringify({
    purgedBefore: result.purgedBefore,
    purgedCursor: result.purgedCursor,
    removed: result.removed
  }));
}

const test = require('node:test');
const assert = require('node:assert/strict');
const { handleRequest, runPurge, createKeyVerifier } = require('../src/SyncCore.js');
const { createMemoryStore } = require('../src/memory-store.js');
const { loadVectors, sha256Hex, createGasEnvironment } = require('./helpers.js');

const vectors = loadVectors();

test('vector file has the expected shape', () => {
  assert.equal(vectors.function, 'handleRequest');
  assert.ok(vectors.cases.length > 0);
});

for (const testCase of vectors.cases) {
  test(`Vektor (Logik): ${testCase.name}`, () => {
    let now = 0;
    const deps = {
      store: createMemoryStore(),
      now: () => now,
      epoch: vectors.config.epoch,
      verifyKey: createKeyVerifier(sha256Hex(vectors.config.key), sha256Hex),
      lock: { tryAcquire: () => true, release() {} }
    };
    testCase.steps.forEach((step, index) => {
      now = Date.parse(step.serverNow);
      if (step.purge === true) {
        assert.deepEqual(purgeOutcome(runPurge(deps)), step.expected, `Schritt ${index + 1}`);
        return;
      }
      const result = handleRequest(JSON.stringify(step.request), deps);
      // Compare the JSON that actually goes over the wire.
      assert.deepEqual(JSON.parse(JSON.stringify(result)), step.expected, `Schritt ${index + 1}`);
    });
  });

  test(`Vektor (Apps Script): ${testCase.name}`, () => {
    const env = createGasEnvironment();
    env.properties.set('SYNC_KEY_HASH', sha256Hex(vectors.config.key));
    env.properties.set('SYNC_EPOCH', vectors.config.epoch);
    env.properties.set('SYNC_HIGH_WATER', '0');
    env.context.gasEnsureDataSheet_();
    testCase.steps.forEach((step, index) => {
      env.setClock(step.serverNow);
      if (step.purge === true) {
        assert.deepEqual(purgeOutcome(env.context.gasPurge_()), step.expected, `Schritt ${index + 1}`);
        return;
      }
      assert.deepEqual(env.post(step.request), step.expected, `Schritt ${index + 1}`);
    });
  });
}

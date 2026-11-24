'use strict';
/*
 * Purge run on a data file of the local test server (AP21, docs/SYNC.md "Aufräumen").
 * Only for tests: the limit or the clock can be chosen freely.
 *
 *   node server/dev/purge.js --data <datei> [--before <Zeitpunkt> | --now <Zeitpunkt>]
 *
 *   --before <Zeitpunkt>  limit C directly, e.g. 2026-11-24T10:00:00.000Z
 *   --now <Zeitpunkt>     server clock; C = now - purgeMonths x 30 days (as the daily trigger)
 *   neither               C from the real clock
 *
 * The test server must be stopped (it keeps the data in memory and would write the removed rows
 * back). While it runs with this data file, `<datei>.pid` exists and the tool refuses to run.
 * Output: rows before and after, number of removed rows, the new purge state. No record content.
 */

const fs = require('node:fs');
const path = require('node:path');
const { runPurge, parseTime } = require('../src/SyncCore.js');
const { createMemoryStore } = require('../src/memory-store.js');
const { loadDataFile, saveDataFile } = require('./server.js');

function parsePurgeArgs(argv) {
  const options = { data: null, before: null, now: null };
  for (let i = 0; i < argv.length; i++) {
    const name = argv[i];
    const value = argv[i + 1];
    if (name === '--data' || name === '--before' || name === '--now') {
      if (value === undefined) throw new Error('Wert fehlt für ' + name);
      options[name.slice(2)] = value;
      i++;
    } else {
      throw new Error('Unbekanntes Argument: ' + name);
    }
  }
  if (!options.data) throw new Error('--data <datei> fehlt');
  if (options.before !== null && options.now !== null) {
    throw new Error('Nur eines von --before und --now angeben');
  }
  for (const name of ['before', 'now']) {
    if (options[name] !== null && Number.isNaN(parseTime(options[name]))) {
      throw new Error(`--${name} braucht einen Zeitpunkt wie 2026-11-24T10:00:00.000Z`);
    }
  }
  return options;
}

/** True if a test server with this data file seems to be running. */
function serverRunning(dataFile) {
  let pid;
  try {
    pid = Number(fs.readFileSync(dataFile + '.pid', 'utf8'));
  } catch {
    return false;
  }
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
}

/**
 * Purges the data file. Returns { rowsBefore, rowsAfter, purgedBefore, purgedCursor, removed }.
 * Throws with a German message on errors.
 */
function purgeDataFile(options) {
  const dataFile = path.resolve(options.data);
  const data = loadDataFile(dataFile);
  if (data === null) throw new Error('Datei nicht gefunden: ' + dataFile);
  if (serverRunning(dataFile)) {
    throw new Error('Der Testserver läuft noch mit dieser Datei. Erst beenden, dann aufräumen.');
  }
  const store = createMemoryStore(data);
  const rowsBefore = store.size();
  const nowMs = options.now !== null ? parseTime(options.now) : Date.now();
  const logs = [];
  const result = runPurge({
    store,
    now: () => nowMs,
    epoch: data.epoch,
    lock: { tryAcquire: () => true, release() {} },
    log: (message) => logs.push(message)
  }, options.before);
  if (!result.ok) throw new Error('Aufräumen fehlgeschlagen (' + result.error + ') ' + logs.join(' '));
  saveDataFile(dataFile, data.epoch, store);
  return {
    rowsBefore,
    rowsAfter: store.size(),
    purgedBefore: result.purgedBefore,
    purgedCursor: result.purgedCursor,
    removed: result.removed
  };
}

function main() {
  let summary;
  try {
    summary = purgeDataFile(parsePurgeArgs(process.argv.slice(2)));
  } catch (err) {
    console.error('Fehler: ' + err.message);
    process.exit(1);
  }
  console.log(`Zeilen vorher: ${summary.rowsBefore}, nachher: ${summary.rowsAfter}, ` +
    `entfernt: ${summary.removed.length}`);
  console.log(`purgedBefore: ${summary.purgedBefore}, purgedCursor: ${summary.purgedCursor}`);
}

if (require.main === module) main();

module.exports = { parsePurgeArgs, purgeDataFile, serverRunning };

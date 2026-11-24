/*
 * ToDo-Planer sync server: pure request logic (contract: docs/SYNC.md).
 *
 * This file runs unchanged in Google Apps Script (V8 runtime, one shared global scope, no modules)
 * and in Node (CommonJS export at the very end). It therefore uses only plain ECMAScript, declares
 * everything with `var`/`function` at top level and never touches Google or Node APIs directly.
 * Helpers end with `_` so Apps Script hides them from the "Run" menu and google.script.run.
 *
 * Everything with side effects is injected through `deps`:
 *
 *   deps = {
 *     store:     Store (see below)
 *     now:       function () -> current server time in milliseconds since the epoch
 *     verifyKey: function (key: string) -> boolean (compare via SHA-256, see syncCreateKeyVerifier_)
 *     lock:      { tryAcquire: function () -> boolean, release: function () }
 *     epoch:     string, random id of this server's data set
 *     log:       optional function (message: string); never receives keys or request bodies
 *   }
 *
 *   Store = {
 *     highWater: function () -> highest sequence number handed out so far (0 when empty).
 *                Must be cheap: the Apps Script store reads it from the script properties,
 *                without opening the spreadsheet (fast path, ping).
 *     get:       function (id) -> StoredRecord | null
 *     put:       function ({ id, type, updatedAt, deleted, json }) -> assigned sequence number
 *                (highWater + 1); replaces any stored record with the same id.
 *     since:     function (cursor, limit) -> StoredRecord[] with nummer > cursor, ascending by
 *                nummer, at most `limit` entries.
 *     flush:     function () -> persists all puts (and removals) of this request (called before
 *                the lock is released).
 *
 *     For the purge run (AP21, docs/SYNC.md "Aufräumen"):
 *     purgeState:    function () -> { purgedBefore: string | null, purgedCursor: number }.
 *                    Must be cheap and current (script properties): it is read before the fast
 *                    path and again under the lock.
 *     setPurgeState: function ({ purgedBefore, purgedCursor }) -> persists immediately.
 *     all:           function () -> every StoredRecord, any order.
 *     remove:        function (ids: string[]) -> removes these records; flush() then rewrites the
 *                    storage in one go. highWater stays (numbers are never handed out twice).
 *   }
 *   StoredRecord = { id: string, nummer: number, updatedAt: string, json: string }
 */

var SYNC_PROTOCOL_VERSION = 1;

var SYNC_LIMITS = Object.freeze({
  // Whole request body, UTF-8 bytes. 200 records of 32 KiB each are 6.25 MiB, so every request
  // that respects the per-record limits fits (see server/EINRICHTUNG.md, "Grenzen").
  maxBodyBytes: 8 * 1024 * 1024,
  maxChanges: 200,
  // One record, serialized with JSON.stringify, UTF-8 bytes ("32 KB" in docs/SYNC.md).
  maxRecordBytes: 32 * 1024,
  maxIdLength: 64,
  maxKeyLength: 512,
  maxDeviceIdLength: 128,
  pageSize: 500,
  maxFutureSkewMs: 5 * 60 * 1000
});

// Purge (AP21): period in months from the settings record, one month = 30 days.
var SYNC_PURGE = Object.freeze({
  settingsId: 'settings',
  defaultMonths: 6,
  minMonths: 1,
  maxMonths: 120,
  monthMs: 30 * 24 * 60 * 60 * 1000
});

var SYNC_TYPE_PATTERN_ = /^[A-Za-z]{1,32}$/;
var SYNC_TIME_PATTERN_ = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
var SYNC_HASH_PATTERN_ = /^[0-9a-f]{64}$/;

/**
 * Handles one raw request body and returns the response object (to be sent as JSON, HTTP 200).
 * Never throws; internal failures become { ok: false, error: "server" } without any details.
 */
function handleRequest(rawBody, deps) {
  try {
    return syncHandle_(rawBody, deps);
  } catch (err) {
    syncLog_(deps, 'internal error' + syncDescribeError_(err));
    return syncError_('server');
  }
}

function syncHandle_(rawBody, deps) {
  // 0. Body is valid JSON (and not too large) -> otherwise bad_request.
  if (typeof rawBody !== 'string') return syncError_('bad_request');
  if (syncUtf8Length_(rawBody, SYNC_LIMITS.maxBodyBytes) > SYNC_LIMITS.maxBodyBytes) {
    return syncError_('bad_request');
  }
  var body;
  try {
    body = JSON.parse(rawBody);
  } catch (parseError) {
    // Deliberately not logged: V8 parse errors quote parts of the body, which contains the key.
    return syncError_('bad_request');
  }
  if (!syncIsPlainObject_(body)) return syncError_('bad_request');

  // 1. Key. Without a valid key the server reveals nothing but "auth".
  var key = body.key;
  if (typeof key !== 'string' || key.length === 0 || key.length > SYNC_LIMITS.maxKeyLength) {
    return syncError_('auth');
  }
  if (deps.verifyKey(key) !== true) return syncError_('auth');

  // 2. Protocol version.
  if (body.v !== SYNC_PROTOCOL_VERSION) return syncError_('version');

  // 3. Everything else.
  if (body.deviceId !== undefined &&
      !(typeof body.deviceId === 'string' && body.deviceId.length >= 1 &&
        body.deviceId.length <= SYNC_LIMITS.maxDeviceIdLength)) {
    return syncError_('bad_request');
  }

  if (body.action === 'ping') {
    return { ok: true, epoch: syncEpoch_(deps), cursor: syncHighWater_(deps.store) };
  }
  if (body.action !== 'sync') return syncError_('bad_request');

  var request = syncValidateSync_(body);
  if (request === null) return syncError_('bad_request');

  // Purge state first (AP21): a device that has not applied the latest purge must catch up
  // before anything else, even on the fast path.
  var purgeError = syncCheckPurged_(request, deps);
  if (purgeError !== null) return purgeError;

  // Fast path: nothing to upload and nothing new -> answer without opening the spreadsheet
  // and without taking the lock.
  if (request.changes.length === 0 && request.cursor === syncHighWater_(deps.store)) {
    return { ok: true, epoch: syncEpoch_(deps), cursor: request.cursor, changes: [], more: false };
  }

  if (deps.lock.tryAcquire() !== true) return syncError_('busy');
  try {
    // Again under the lock: a purge may have finished in the meantime.
    purgeError = syncCheckPurged_(request, deps);
    if (purgeError !== null) return purgeError;
    return syncApply_(request, deps);
  } finally {
    try {
      deps.lock.release();
    } catch (releaseError) {
      syncLog_(deps, 'lock release failed' + syncDescribeError_(releaseError));
    }
  }
}

/**
 * Returns { cursor, purgedBeforeMs, changes: [{ record, timeMs }] } or null when the request is
 * invalid. purgedBeforeMs is NaN when the device reports no purge state (missing or null).
 */
function syncValidateSync_(body) {
  var cursor = body.cursor;
  if (typeof cursor !== 'number' || !syncIsSafeNonNegativeInteger_(cursor)) return null;
  var purgedBeforeMs = NaN;
  if (body.purgedBefore !== undefined && body.purgedBefore !== null) {
    purgedBeforeMs = syncParseTime_(body.purgedBefore);
    if (purgedBeforeMs !== purgedBeforeMs) return null;
  }
  var changes = body.changes;
  if (!Array.isArray(changes) || changes.length > SYNC_LIMITS.maxChanges) return null;
  var validated = [];
  for (var i = 0; i < changes.length; i++) {
    var record = changes[i];
    if (!syncIsPlainObject_(record)) return null;
    if (typeof record.id !== 'string' || record.id.length < 1 ||
        record.id.length > SYNC_LIMITS.maxIdLength) return null;
    if (typeof record.type !== 'string' || !SYNC_TYPE_PATTERN_.test(record.type)) return null;
    var timeMs = syncParseTime_(record.updatedAt);
    if (timeMs !== timeMs) return null; // NaN
    if (typeof record.deleted !== 'boolean') return null;
    var size = syncUtf8Length_(JSON.stringify(record), SYNC_LIMITS.maxRecordBytes);
    if (size > SYNC_LIMITS.maxRecordBytes) return null;
    validated.push({ record: record, timeMs: timeMs });
  }
  return { cursor: cursor, purgedBeforeMs: purgedBeforeMs, changes: validated };
}

/**
 * docs/SYNC.md "Abgleich mit Aufräumstand": the server has purged, the device reports no purge
 * state or an older one -> error "purge" with the server's state. Returns null when all is well.
 */
function syncCheckPurged_(request, deps) {
  var state = syncPurgeState_(deps.store);
  if (state.purgedBefore === null) return null;
  var serverMs = syncParseTime_(state.purgedBefore);
  if (request.purgedBeforeMs === request.purgedBeforeMs && request.purgedBeforeMs >= serverMs) {
    return null;
  }
  return {
    ok: false,
    error: 'purge',
    epoch: syncEpoch_(deps),
    purgedBefore: state.purgedBefore,
    purgedCursor: state.purgedCursor
  };
}

/** Reads and checks the purge state of the store. */
function syncPurgeState_(store) {
  var state = store.purgeState();
  if (!syncIsPlainObject_(state)) throw new Error('store returned no purge state');
  var before = state.purgedBefore;
  var cursor = state.purgedCursor;
  if (before !== null) {
    var ms = syncParseTime_(before);
    if (ms !== ms) throw new Error('store returned an invalid purgedBefore');
  }
  if (typeof cursor !== 'number' || !syncIsSafeNonNegativeInteger_(cursor)) {
    throw new Error('store returned an invalid purgedCursor');
  }
  return { purgedBefore: before, purgedCursor: cursor };
}

function syncApply_(request, deps) {
  var store = deps.store;
  var now = deps.now();
  if (typeof now !== 'number' || !isFinite(now)) throw new Error('clock returned no time');
  var nowIso = new Date(now).toISOString();
  var epoch = syncEpoch_(deps);

  var winnerIds = [];
  var winnerSeen = new Set();
  for (var i = 0; i < request.changes.length; i++) {
    var record = request.changes[i].record;
    var timeMs = request.changes[i].timeMs;
    if (timeMs > now + SYNC_LIMITS.maxFutureSkewMs) {
      record.updatedAt = nowIso; // same length as before, so the size check still holds
      timeMs = now;
    }
    var stored = store.get(record.id);
    var storedMs = stored ? syncParseTime_(stored.updatedAt) : NaN;
    // A stored record with an unreadable time (manual edit of the sheet) loses.
    if (!stored || storedMs !== storedMs || timeMs >= storedMs) {
      store.put({
        id: record.id,
        type: record.type,
        updatedAt: record.updatedAt,
        deleted: record.deleted,
        json: JSON.stringify(record)
      });
    } else if (!winnerSeen.has(record.id)) {
      winnerSeen.add(record.id);
      winnerIds.push(record.id);
    }
  }
  store.flush();

  var page = store.since(request.cursor, SYNC_LIMITS.pageSize + 1);
  var more = page.length > SYNC_LIMITS.pageSize;
  if (more) page = page.slice(0, SYNC_LIMITS.pageSize);

  var cursor = request.cursor;
  var changes = [];
  var delivered = new Set();
  for (var p = 0; p < page.length; p++) {
    changes.push(JSON.parse(page[p].json));
    delivered.add(page[p].id);
    if (page[p].nummer > cursor) cursor = page[p].nummer;
  }
  // Nothing left above this page: the device is up to date with the high water mark, even when
  // the highest rows were purged (AP21). Otherwise the fast path would stay closed until the next
  // write (docs/SYNC.md, Server step 4).
  if (!more) {
    var highWater = syncHighWater_(store);
    if (highWater > cursor) cursor = highWater;
  }
  // Winners: the stored version that beat an upload, unless it is already in this page.
  // Read again after all puts, in case a later change of the same request replaced it.
  for (var w = 0; w < winnerIds.length; w++) {
    if (delivered.has(winnerIds[w])) continue;
    var winner = store.get(winnerIds[w]);
    if (!winner) continue;
    changes.push(JSON.parse(winner.json));
    delivered.add(winnerIds[w]);
  }

  return { ok: true, epoch: epoch, cursor: cursor, changes: changes, more: more };
}

// ---------------------------------------------------------------------------------------------
// Purge run (AP21, docs/SYNC.md "Aufräumlauf des Servers")
// ---------------------------------------------------------------------------------------------

/**
 * One purge run. Never throws.
 *
 * `beforeOverride` (optional, a "Zeitpunkt") replaces the limit C = now - purgeMonths x 30 days.
 * Only the local test tools pass it; Apps Script never does.
 *
 * Returns
 *   { ok: true, purgedBefore, purgedCursor, removed: [ids, sorted] }   (also when nothing changed)
 *   { ok: false, error: 'busy' }     lock taken -> the run is skipped
 *   { ok: false, error: 'server' }   internal failure (logged without details of records)
 */
function syncRunPurge_(deps, beforeOverride) {
  try {
    if (deps.lock.tryAcquire() !== true) return syncError_('busy');
    try {
      return syncPurgeLocked_(deps, beforeOverride);
    } finally {
      try {
        deps.lock.release();
      } catch (releaseError) {
        syncLog_(deps, 'lock release failed' + syncDescribeError_(releaseError));
      }
    }
  } catch (err) {
    syncLog_(deps, 'purge failed' + syncDescribeError_(err));
    return syncError_('server');
  }
}

function syncPurgeLocked_(deps, beforeOverride) {
  var store = deps.store;
  var state = syncPurgeState_(store);
  var limitMs;
  if (beforeOverride !== undefined && beforeOverride !== null) {
    limitMs = syncParseTime_(beforeOverride);
    if (limitMs !== limitMs) throw new Error('invalid purge limit');
  } else {
    var now = deps.now();
    if (typeof now !== 'number' || !isFinite(now)) throw new Error('clock returned no time');
    limitMs = now - syncPurgeMonths_(store) * SYNC_PURGE.monthMs;
  }
  var limit = new Date(limitMs).toISOString();

  // Step 2: the limit only grows (e.g. after the period was made longer).
  if (state.purgedBefore !== null && limitMs <= syncParseTime_(state.purgedBefore)) {
    return { ok: true, purgedBefore: state.purgedBefore, purgedCursor: state.purgedCursor, removed: [] };
  }

  // Step 3: purgeSet on all raw records. Unreadable JSON is never removed.
  var stored = store.all();
  var raws = [];
  var nummerById = new Map();
  for (var i = 0; i < stored.length; i++) {
    var raw;
    try {
      raw = JSON.parse(stored[i].json);
    } catch (parseError) {
      continue;
    }
    raws.push(raw);
    nummerById.set(stored[i].id, stored[i].nummer);
  }
  var purge = syncPurgeSet_(raws, limit);
  var removed = [];
  var seen = new Set();
  var maxNummer = state.purgedCursor;
  for (var p = 0; p < purge.length; p++) {
    var id = purge[p].id;
    // The id inside the JSON is authoritative (gas store), but must match a stored row.
    if (seen.has(id) || !nummerById.has(id)) continue;
    seen.add(id);
    removed.push(id);
    if (nummerById.get(id) > maxNummer) maxNummer = nummerById.get(id);
  }
  removed.sort(syncCompareText_);

  // Step 4: the purge state is stored before the rows go. If writing the rows fails afterwards,
  // devices clean up locally and the rows stay one more day; the other order could let a device
  // upload a removed record again.
  var next = { purgedBefore: limit, purgedCursor: maxNummer };
  store.setPurgeState(next);
  if (removed.length > 0) {
    store.remove(removed);
    store.flush();
  }
  return { ok: true, purgedBefore: next.purgedBefore, purgedCursor: next.purgedCursor, removed: removed };
}

/** purgeMonths of the settings record (id "settings", not deleted), else the default. */
function syncPurgeMonths_(store) {
  var stored = store.get(SYNC_PURGE.settingsId);
  if (!stored) return SYNC_PURGE.defaultMonths;
  var settings;
  try {
    settings = JSON.parse(stored.json);
  } catch (err) {
    return SYNC_PURGE.defaultMonths;
  }
  if (!syncIsPlainObject_(settings) || settings.deleted !== false) return SYNC_PURGE.defaultMonths;
  var months = settings.purgeMonths;
  if (typeof months !== 'number' || !Number.isInteger(months) ||
      months < SYNC_PURGE.minMonths || months > SYNC_PURGE.maxMonths) {
    return SYNC_PURGE.defaultMonths;
  }
  return months;
}

/**
 * purgeSet(records, before) -> [{ type, id }] (docs/LOGIK.md 15, test cases
 * spec/vectors/purgeSet.json). Works on raw records as stored; reads only the envelope,
 * completedAt/parentId of tasks, taskId of reminder/timeBlock/completion and completedAt of
 * completion. Result: each record at most once, sorted by type, then id (UTF-16 code units).
 */
function syncPurgeSet_(records, before) {
  var limit = syncParseTime_(before);
  if (limit !== limit) throw new Error('purgeSet: invalid limit');

  var result = new Map(); // id -> { type, id }
  function add(record) {
    if (!result.has(record.id)) result.set(record.id, { type: record.type, id: record.id });
  }
  function older(ms) {
    return ms === ms && ms < limit;
  }

  var tasks = new Map(); // id -> entry, valid and not deleted
  var children = new Map(); // parentId -> [entry]
  var attached = new Map(); // taskId -> [entry] (reminder, timeBlock)
  function push(map, key, entry) {
    var list = map.get(key);
    if (list === undefined) map.set(key, (list = []));
    list.push(entry);
  }

  for (var i = 0; i < records.length; i++) {
    var record = records[i];
    var timeMs = syncEnvelopeTime_(record);
    if (timeMs !== timeMs) continue; // no valid envelope: never removed
    var entry = { record: record, timeMs: timeMs };
    if (record.deleted === true) {
      // Rule 1: deleted, of any type, older than the limit.
      if (timeMs < limit) add(record);
      continue;
    }
    if (record.type === 'task') {
      tasks.set(record.id, entry);
      if (typeof record.parentId === 'string') push(children, record.parentId, entry);
    } else if (record.type === 'reminder' || record.type === 'timeBlock') {
      if (typeof record.taskId === 'string') push(attached, record.taskId, entry);
    } else if (record.type === 'completion') {
      // Rule 3: history entry, completedAt and updatedAt older than the limit.
      if (older(syncParseTime_(record.completedAt)) && timeMs < limit) add(record);
    }
  }

  // Rule 2: completed one-off tasks with everything that belongs to them, as a whole.
  tasks.forEach(function (entry, id) {
    var task = entry.record;
    if (!older(syncParseTime_(task.completedAt))) return;
    var hasParent = typeof task.parentId === 'string';
    if (hasParent) {
      var parent = tasks.get(task.parentId);
      // Subtask of a present, completed parent: belongs to the parent's tree.
      if (parent !== undefined && !isNaN(syncParseTime_(parent.record.completedAt))) return;
    }
    var tree = [entry];
    if (!hasParent) tree = tree.concat(children.get(id) || []);
    var taskCount = tree.length;
    for (var t = 0; t < taskCount; t++) tree = tree.concat(attached.get(tree[t].record.id) || []);
    for (var k = 0; k < tree.length; k++) {
      if (!(tree[k].timeMs < limit)) return;
    }
    for (var m = 0; m < tree.length; m++) add(tree[m].record);
  });

  var list = [];
  result.forEach(function (value) {
    list.push(value);
  });
  list.sort(function (a, b) {
    return syncCompareText_(a.type, b.type) || syncCompareText_(a.id, b.id);
  });
  return list;
}

/** updatedAt in ms if `record` has a valid envelope (docs/SYNC.md, step 2), else NaN. */
function syncEnvelopeTime_(record) {
  if (!syncIsPlainObject_(record)) return NaN;
  if (typeof record.id !== 'string' || record.id.length < 1 ||
      record.id.length > SYNC_LIMITS.maxIdLength) return NaN;
  if (typeof record.type !== 'string' || !SYNC_TYPE_PATTERN_.test(record.type)) return NaN;
  if (typeof record.deleted !== 'boolean') return NaN;
  return syncParseTime_(record.updatedAt);
}

/** Comparison by UTF-16 code units (not locale-dependent). */
function syncCompareText_(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Builds deps.verifyKey from the stored SHA-256 hash (hex) and a sha256Hex(text) function.
 * Without a stored hash (server not set up yet) every key is rejected.
 */
function syncCreateKeyVerifier_(storedHashHex, sha256Hex) {
  var expected = typeof storedHashHex === 'string' ? storedHashHex.toLowerCase() : '';
  return function verifyKey(key) {
    if (!SYNC_HASH_PATTERN_.test(expected) || typeof key !== 'string') return false;
    var actual = String(sha256Hex(key)).toLowerCase();
    return syncConstantTimeEqual_(actual, expected);
  };
}

/** Strict "Zeitpunkt": ISO 8601 UTC with milliseconds; returns milliseconds or NaN. */
function syncParseTime_(value) {
  if (typeof value !== 'string' || !SYNC_TIME_PATTERN_.test(value)) return NaN;
  var ms = Date.parse(value);
  if (!isFinite(ms)) return NaN;
  // Rejects impossible dates such as 2026-02-30 that Date.parse would roll over.
  if (new Date(ms).toISOString() !== value) return NaN;
  return ms;
}

/**
 * UTF-8 length of a string (lone surrogates count as 3 bytes, like U+FFFD).
 * Stops counting early once the result exceeds `stopAbove` (if given).
 */
function syncUtf8Length_(text, stopAbove) {
  var limit = typeof stopAbove === 'number' ? stopAbove : Infinity;
  if (text.length > limit) return text.length; // every UTF-16 unit is at least one byte
  var bytes = 0;
  for (var i = 0; i < text.length; i++) {
    var c = text.charCodeAt(i);
    if (c < 0x80) {
      bytes += 1;
    } else if (c < 0x800) {
      bytes += 2;
    } else if (c >= 0xd800 && c <= 0xdbff && i + 1 < text.length &&
               text.charCodeAt(i + 1) >= 0xdc00 && text.charCodeAt(i + 1) <= 0xdfff) {
      bytes += 4;
      i++;
    } else {
      bytes += 3;
    }
    if (bytes > limit) return bytes;
  }
  return bytes;
}

function syncHighWater_(store) {
  var value = store.highWater();
  if (typeof value !== 'number' || !syncIsSafeNonNegativeInteger_(value)) {
    throw new Error('store returned an invalid high-water mark');
  }
  return value;
}

function syncEpoch_(deps) {
  if (typeof deps.epoch !== 'string' || deps.epoch.length === 0) {
    throw new Error('epoch missing (server not set up?)');
  }
  return deps.epoch;
}

function syncIsPlainObject_(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function syncIsSafeNonNegativeInteger_(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function syncConstantTimeEqual_(a, b) {
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function syncError_(code) {
  return { ok: false, error: code };
}

function syncDescribeError_(err) {
  var name = err && err.name ? String(err.name) : 'Error';
  var message = err && err.message ? String(err.message) : String(err);
  return ' (' + (name + ': ' + message).slice(0, 300) + ')';
}

function syncLog_(deps, message) {
  try {
    if (deps && typeof deps.log === 'function') deps.log('SyncCore: ' + message);
  } catch (ignored) {
    // Logging must never change the response.
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    handleRequest: handleRequest,
    runPurge: syncRunPurge_,
    purgeSet: syncPurgeSet_,
    PURGE: SYNC_PURGE,
    createKeyVerifier: syncCreateKeyVerifier_,
    parseTime: syncParseTime_,
    utf8Length: syncUtf8Length_,
    LIMITS: SYNC_LIMITS,
    PROTOCOL_VERSION: SYNC_PROTOCOL_VERSION
  };
}

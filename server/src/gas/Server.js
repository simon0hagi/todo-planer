/**
 * @OnlyCurrentDoc
 *
 * ToDo-Planer sync server: Google Apps Script binding for SyncCore.js (contract: docs/SYNC.md).
 *
 * Copy this file and ../SyncCore.js unchanged into the Apps Script project that is bound to the
 * spreadsheet (Extensions > Apps Script). Both files share one global scope there; this file
 * only calls functions of SyncCore.js at run time, so the file order does not matter.
 *
 * Storage:
 *   - sheet "Daten", one row per record, columns id, type, nummer, updatedAt, deleted, json.
 *     The json column is the source of truth; the other columns are for reading the sheet.
 *   - script properties: SYNC_KEY_HASH (SHA-256 of the key, hex), SYNC_EPOCH, SYNC_HIGH_WATER,
 *     and after the first purge run SYNC_PURGED_BEFORE and SYNC_PURGED_CURSOR (AP21).
 *     The key itself is never stored, logged or written into the sheet.
 *
 * Purge (AP21, docs/SYNC.md "Aufräumen"): "Einrichten" creates a daily time-driven trigger for
 * runDailyPurge (never twice); "Jetzt aufräumen" in the menu runs the same purge at once.
 */

var GAS_SHEET_NAME = 'Daten';
var GAS_HEADER = ['id', 'type', 'nummer', 'updatedAt', 'deleted', 'json'];
var GAS_COLUMNS = 6;
var GAS_PROP_KEY_HASH = 'SYNC_KEY_HASH';
var GAS_PROP_EPOCH = 'SYNC_EPOCH';
var GAS_PROP_HIGH_WATER = 'SYNC_HIGH_WATER';
var GAS_PROP_PURGED_BEFORE = 'SYNC_PURGED_BEFORE';
var GAS_PROP_PURGED_CURSOR = 'SYNC_PURGED_CURSOR';
var GAS_PURGE_HANDLER = 'runDailyPurge';
// Hour of the day (time zone of the script) at which the daily purge runs.
var GAS_PURGE_HOUR = 3;
var GAS_LOCK_WAIT_MS = 10000;
// Updated rows closer together than this are written with one setValues call.
var GAS_ROW_MERGE_GAP = 20;

// ---------------------------------------------------------------------------------------------
// Web app entry points
// ---------------------------------------------------------------------------------------------

function doPost(e) {
  var raw = e && e.postData && typeof e.postData.contents === 'string' ? e.postData.contents : '';
  var result;
  try {
    result = handleRequest(raw, gasCreateDeps_());
  } catch (err) {
    gasLog_('doPost failed' + gasDescribeError_(err));
    result = { ok: false, error: 'server' };
  }
  return ContentService.createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return ContentService.createTextOutput(
    'ToDo-Planer-Server. Diese Adresse wird von den ToDo-Planer-Apps per POST angesprochen; ' +
    'im Browser gibt es hier nichts zu sehen.'
  ).setMimeType(ContentService.MimeType.TEXT);
}

// ---------------------------------------------------------------------------------------------
// Spreadsheet menu: setup and key rotation
// ---------------------------------------------------------------------------------------------

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('ToDo-Planer')
    .addItem('Einrichten', 'setupServer')
    .addItem('Schlüssel neu erzeugen', 'regenerateKey')
    .addItem('Jetzt aufräumen', 'purgeNow')
    .addToUi();
}

/** Menu "Einrichten": creates the sheet, a new epoch and a new key (shown once). */
function setupServer() {
  var ui = SpreadsheetApp.getUi();
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(GAS_LOCK_WAIT_MS)) {
    ui.alert('Der Server ist gerade beschäftigt. Bitte gleich noch einmal versuchen.');
    return;
  }
  var key = null;
  try {
    var props = PropertiesService.getScriptProperties();
    if (props.getProperty(GAS_PROP_KEY_HASH) && props.getProperty(GAS_PROP_EPOCH)) {
      // Servers set up before AP21 get their purge trigger here.
      var created = gasEnsurePurgeTrigger_();
      ui.alert(
        'Bereits eingerichtet',
        'Der Server ist schon eingerichtet. Einen neuen Schlüssel erzeugst du mit ' +
        '„ToDo-Planer → Schlüssel neu erzeugen“.' +
        (created ? ' Der tägliche Aufräum-Auslöser wurde jetzt angelegt.' :
          ' Der tägliche Aufräum-Auslöser ist vorhanden.'),
        ui.ButtonSet.OK
      );
      return;
    }
    var sheet = gasEnsureDataSheet_();
    // Rows may already exist (e.g. script properties were deleted). Keep them and continue the
    // numbering; the new epoch makes every device upload its data again.
    var highWater = gasMaxNummer_(sheet);
    key = gasGenerateKey_();
    var values = {};
    values[GAS_PROP_EPOCH] = Utilities.getUuid();
    values[GAS_PROP_HIGH_WATER] = String(highWater);
    values[GAS_PROP_KEY_HASH] = gasSha256Hex_(key);
    props.setProperties(values);
    gasEnsurePurgeTrigger_();
  } finally {
    lock.releaseLock();
  }
  gasShowKeyDialog_(key, 'Server eingerichtet');
}

/** Menu "Schlüssel neu erzeugen": the old key stops working immediately. */
function regenerateKey() {
  var ui = SpreadsheetApp.getUi();
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty(GAS_PROP_KEY_HASH) || !props.getProperty(GAS_PROP_EPOCH)) {
    ui.alert('Noch nicht eingerichtet. Bitte zuerst „ToDo-Planer → Einrichten“ ausführen.');
    return;
  }
  var answer = ui.alert(
    'Schlüssel neu erzeugen',
    'Der bisherige Schlüssel wird sofort ungültig. Alle Geräte müssen danach neu gekoppelt ' +
    'werden. Die Daten bleiben erhalten. Fortfahren?',
    ui.ButtonSet.YES_NO
  );
  if (answer !== ui.Button.YES) return;
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(GAS_LOCK_WAIT_MS)) {
    ui.alert('Der Server ist gerade beschäftigt. Bitte gleich noch einmal versuchen.');
    return;
  }
  var key;
  try {
    key = gasGenerateKey_();
    props.setProperty(GAS_PROP_KEY_HASH, gasSha256Hex_(key));
  } finally {
    lock.releaseLock();
  }
  gasShowKeyDialog_(key, 'Neuer Sync-Schlüssel');
}

function gasShowKeyDialog_(key, title) {
  var html =
    '<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.45">' +
    '<p>Dein Sync-Schlüssel. Er wird <b>nur dieses eine Mal</b> angezeigt; der Server speichert ' +
    'nur einen Fingerabdruck (SHA-256) davon. Notiere ihn jetzt an einem sicheren Ort ' +
    '(z.&nbsp;B. Passwort-Manager).</p>' +
    '<p><input type="text" readonly value="' + gasEscapeHtml_(key) + '" ' +
    'style="width:100%;box-sizing:border-box;font-family:monospace;font-size:13px;padding:6px" ' +
    'onclick="this.select()"></p>' +
    '<p>Adresse der Web-App und Schlüssel zusammen geben vollen Zugriff auf deine Aufgaben. ' +
    'Gib beides nur auf deinen eigenen Geräten ein.</p>' +
    '</div>';
  var output = HtmlService.createHtmlOutput(html).setWidth(520).setHeight(280);
  SpreadsheetApp.getUi().showModalDialog(output, title);
}

// ---------------------------------------------------------------------------------------------
// Purge (AP21): daily trigger and menu item
// ---------------------------------------------------------------------------------------------

/** Handler of the daily time-driven trigger. Busy server -> skipped until the next day. */
function runDailyPurge() {
  var result = gasPurge_();
  if (result.ok) {
    gasLog_('purge: ' + result.removed.length + ' rows removed, purgedBefore ' + result.purgedBefore);
  } else {
    gasLog_('purge skipped: ' + result.error);
  }
}

/** Menu "Jetzt aufräumen": same run as the trigger, with the result in a dialog. */
function purgeNow() {
  var ui = SpreadsheetApp.getUi();
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty(GAS_PROP_KEY_HASH) || !props.getProperty(GAS_PROP_EPOCH)) {
    ui.alert('Noch nicht eingerichtet. Bitte zuerst „ToDo-Planer → Einrichten“ ausführen.');
    return;
  }
  var result = gasPurge_();
  if (!result.ok) {
    ui.alert(result.error === 'busy' ?
      'Der Server ist gerade beschäftigt. Bitte gleich noch einmal versuchen.' :
      'Aufräumen fehlgeschlagen. Details unter Apps Script → Ausführungen.');
    return;
  }
  var count = result.removed.length;
  var created = gasEnsurePurgeTrigger_();
  ui.alert(
    'Aufgeräumt',
    (count === 1 ? '1 Zeile' : count + ' Zeilen') + ' entfernt. Aufgeräumt bis ' +
    result.purgedBefore + ' (UTC). Der tägliche Auslöser ' +
    (created ? 'wurde jetzt angelegt.' : 'ist vorhanden.'),
    ui.ButtonSet.OK
  );
}

/** One purge run with the real services (SyncCore.js, syncRunPurge_). */
function gasPurge_() {
  return syncRunPurge_(gasCreateDeps_());
}

/** Creates the daily purge trigger unless one exists. Returns true if it was created. */
function gasEnsurePurgeTrigger_() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === GAS_PURGE_HANDLER) return false;
  }
  ScriptApp.newTrigger(GAS_PURGE_HANDLER).timeBased().everyDays(1).atHour(GAS_PURGE_HOUR).create();
  return true;
}

// ---------------------------------------------------------------------------------------------
// Dependencies for SyncCore.handleRequest
// ---------------------------------------------------------------------------------------------

function gasCreateDeps_() {
  var props = PropertiesService.getScriptProperties();
  var all = props.getProperties();
  var lock = LockService.getScriptLock();
  return {
    store: gasCreateSheetStore_(props, gasParseHighWater_(all[GAS_PROP_HIGH_WATER])),
    now: function () {
      return gasNow_();
    },
    verifyKey: syncCreateKeyVerifier_(all[GAS_PROP_KEY_HASH] || '', gasSha256Hex_),
    epoch: all[GAS_PROP_EPOCH] || '',
    lock: {
      tryAcquire: function () {
        return lock.tryLock(GAS_LOCK_WAIT_MS);
      },
      release: function () {
        lock.releaseLock();
      }
    },
    log: gasLog_
  };
}

function gasNow_() {
  return Date.now();
}

function gasParseHighWater_(value) {
  var n = Number(value);
  return Number.isSafeInteger(n) && n >= 0 ? n : 0;
}

/**
 * Store backed by the sheet. The sheet is read lazily (only when the logic needs records), in
 * one getValues call; writes are buffered and written in flush().
 */
function gasCreateSheetStore_(props, propertyHighWater) {
  var sheet = null;
  var rows = null; // data rows (without header), as read plus buffered changes
  var rowIds = null; // rowIndex -> id of that row (null for empty or broken rows)
  var byId = null; // id -> { id, nummer, updatedAt, json, rowIndex }
  var loadedRows = 0; // data rows on the sheet when it was read
  var removedIds = null; // ids to remove (purge); flush() then rewrites the sheet
  var highWater = propertyHighWater;
  var firstNewRow = 0; // rows[firstNewRow..] are appended in this request
  var updatedRows = {}; // rowIndex -> true, for rows before firstNewRow
  var changed = false;

  function load() {
    if (rows !== null) return;
    sheet = gasGetDataSheet_();
    var lastRow = sheet.getLastRow();
    rows = lastRow > 1 ? sheet.getRange(2, 1, lastRow - 1, GAS_COLUMNS).getValues() : [];
    loadedRows = rows.length;
    rowIds = [];
    byId = new Map();
    for (var i = 0; i < rows.length; i++) {
      var entry = gasReadRow_(rows[i], i);
      rowIds.push(entry === null ? null : entry.id);
      if (entry === null) continue; // empty or broken row: ignored
      var previous = byId.get(entry.id);
      if (previous === undefined || entry.nummer > previous.nummer) byId.set(entry.id, entry);
      if (entry.nummer > highWater) highWater = entry.nummer;
    }
    firstNewRow = rows.length;
  }

  function publicEntry(entry) {
    return { id: entry.id, nummer: entry.nummer, updatedAt: entry.updatedAt, json: entry.json };
  }

  return {
    highWater: function () {
      return highWater;
    },
    get: function (id) {
      load();
      var entry = byId.get(id);
      return entry === undefined ? null : publicEntry(entry);
    },
    put: function (record) {
      load();
      highWater += 1;
      var row = [
        gasCellText_(record.id),
        record.type,
        highWater,
        record.updatedAt,
        record.deleted,
        record.json
      ];
      var existing = byId.get(record.id);
      var rowIndex;
      if (existing !== undefined) {
        rowIndex = existing.rowIndex;
        rows[rowIndex] = row;
        if (rowIndex < firstNewRow) updatedRows[rowIndex] = true;
      } else {
        rowIndex = rows.length;
        rows.push(row);
        rowIds.push(record.id);
      }
      byId.set(record.id, {
        id: record.id,
        nummer: highWater,
        updatedAt: record.updatedAt,
        json: record.json,
        rowIndex: rowIndex
      });
      changed = true;
      return highWater;
    },
    since: function (cursor, limit) {
      load();
      var list = [];
      byId.forEach(function (entry) {
        if (entry.nummer > cursor) list.push(entry);
      });
      list.sort(function (a, b) {
        return a.nummer - b.nummer;
      });
      return list.slice(0, limit).map(publicEntry);
    },
    purgeState: function () {
      // Read fresh every time: it is checked before the fast path and again under the lock.
      var values = props.getProperties();
      return {
        purgedBefore: values[GAS_PROP_PURGED_BEFORE] || null,
        purgedCursor: gasParseHighWater_(values[GAS_PROP_PURGED_CURSOR])
      };
    },
    setPurgeState: function (state) {
      var values = {};
      values[GAS_PROP_PURGED_BEFORE] = state.purgedBefore;
      values[GAS_PROP_PURGED_CURSOR] = String(state.purgedCursor);
      props.setProperties(values);
    },
    all: function () {
      load();
      var list = [];
      byId.forEach(function (entry) {
        list.push(publicEntry(entry));
      });
      return list;
    },
    remove: function (ids) {
      load();
      if (removedIds === null) removedIds = new Set();
      for (var i = 0; i < ids.length; i++) removedIds.add(ids[i]);
      changed = true;
    },
    flush: function () {
      if (!changed) return;
      if (removedIds !== null) {
        rewrite();
        return;
      }
      // High-water mark first: if writing the rows fails afterwards, the property is too high
      // rather than too low. Too high only disables the fast path for a while; too low could
      // make the fast path hide new records.
      props.setProperty(GAS_PROP_HIGH_WATER, String(highWater));
      var indexes = Object.keys(updatedRows).map(Number).sort(function (a, b) {
        return a - b;
      });
      var runs = gasGroupRuns_(indexes, GAS_ROW_MERGE_GAP);
      for (var r = 0; r < runs.length; r++) {
        var from = runs[r][0];
        var to = runs[r][1];
        sheet.getRange(2 + from, 1, to - from + 1, GAS_COLUMNS).setValues(rows.slice(from, to + 1));
      }
      if (rows.length > firstNewRow) {
        sheet.getRange(2 + firstNewRow, 1, rows.length - firstNewRow, GAS_COLUMNS)
          .setValues(rows.slice(firstNewRow));
      }
      SpreadsheetApp.flush();
      changed = false;
      updatedRows = {};
      firstNewRow = rows.length;
    }
  };

  /**
   * Purge: writes all remaining rows in one setValues call and deletes the rows that became
   * empty, so the sheet really shrinks. Every row of a removed id goes (also an older duplicate
   * that would otherwise come back). Empty and broken rows are kept as they are.
   */
  function rewrite() {
    props.setProperty(GAS_PROP_HIGH_WATER, String(highWater));
    var remaining = [];
    for (var i = 0; i < rows.length; i++) {
      if (rowIds[i] !== null && removedIds.has(rowIds[i])) continue;
      remaining.push(rows[i]);
    }
    if (remaining.length > 0) {
      sheet.getRange(2, 1, remaining.length, GAS_COLUMNS).setValues(remaining);
    }
    var onSheet = Math.max(loadedRows, rows.length);
    if (onSheet > remaining.length) {
      var first = 2 + remaining.length;
      var count = onSheet - remaining.length;
      sheet.getRange(first, 1, count, GAS_COLUMNS).clearContent();
      // A sheet must keep at least one row below the frozen header.
      var maxRows = sheet.getMaxRows();
      if (maxRows - count < 2) count = maxRows - 2;
      if (count > 0) sheet.deleteRows(first, count);
    }
    SpreadsheetApp.flush();
    // Read again on next use; row indexes have changed.
    rows = null;
    rowIds = null;
    byId = null;
    removedIds = null;
    updatedRows = {};
    firstNewRow = 0;
    changed = false;
  }
}

/** Reads one sheet row; the json column is authoritative for id and updatedAt. */
function gasReadRow_(row, rowIndex) {
  var json = row[5];
  if (typeof json !== 'string' || json.length === 0) return null;
  var nummer = Number(row[2]);
  if (!Number.isSafeInteger(nummer) || nummer < 1) return null;
  var record;
  try {
    record = JSON.parse(json);
  } catch (err) {
    return null;
  }
  if (record === null || typeof record !== 'object' || typeof record.id !== 'string') return null;
  return {
    id: record.id,
    nummer: nummer,
    updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : '',
    json: json,
    rowIndex: rowIndex
  };
}

/** Groups sorted indexes into [from, to] runs, merging runs separated by at most `gap` rows. */
function gasGroupRuns_(indexes, gap) {
  var runs = [];
  for (var i = 0; i < indexes.length; i++) {
    var last = runs.length > 0 ? runs[runs.length - 1] : null;
    if (last !== null && indexes[i] - last[1] <= gap + 1) {
      last[1] = indexes[i];
    } else {
      runs.push([indexes[i], indexes[i]]);
    }
  }
  return runs;
}

/** Display value for the id column: never let a cell start like a formula. */
function gasCellText_(text) {
  return /^[=+\-@']/.test(text) ? "'" + text : text;
}

function gasGetDataSheet_() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(GAS_SHEET_NAME);
  if (!sheet) throw new Error('data sheet missing');
  return sheet;
}

function gasEnsureDataSheet_() {
  var spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = spreadsheet.getSheetByName(GAS_SHEET_NAME) || spreadsheet.insertSheet(GAS_SHEET_NAME);
  // Plain text for id, type, updatedAt and json, so Sheets never turns them into numbers/dates.
  sheet.getRange('A:B').setNumberFormat('@');
  sheet.getRange('D:D').setNumberFormat('@');
  sheet.getRange('F:F').setNumberFormat('@');
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, GAS_COLUMNS).setValues([GAS_HEADER]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function gasMaxNummer_(sheet) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return 0;
  var values = sheet.getRange(2, 3, lastRow - 1, 1).getValues();
  var max = 0;
  for (var i = 0; i < values.length; i++) {
    var n = Number(values[i][0]);
    if (Number.isSafeInteger(n) && n > max) max = n;
  }
  return max;
}

// ---------------------------------------------------------------------------------------------
// Crypto helpers
// ---------------------------------------------------------------------------------------------

function gasSha256Hex_(text) {
  var bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    text,
    Utilities.Charset.UTF_8
  );
  var hex = '';
  for (var i = 0; i < bytes.length; i++) {
    var b = bytes[i] & 0xff; // Apps Script returns signed bytes
    hex += (b < 16 ? '0' : '') + b.toString(16);
  }
  return hex;
}

/**
 * 32 random bytes, base64url without padding (43 characters).
 * Source: Utilities.getUuid() is documented as java.util.UUID.randomUUID(), which draws from
 * SecureRandom (122 random bits per UUID). Three UUIDs give 366 random bits; SHA-256 condenses
 * them into exactly 32 uniformly distributed bytes. Math.random() is not used: it is not
 * cryptographically secure.
 */
function gasGenerateKey_() {
  var seed = Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid();
  var bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    seed,
    Utilities.Charset.UTF_8
  );
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, '');
}

// ---------------------------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------------------------

function gasEscapeHtml_(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function gasDescribeError_(err) {
  var name = err && err.name ? String(err.name) : 'Error';
  var message = err && err.message ? String(err.message) : String(err);
  return ' (' + (name + ': ' + message).slice(0, 300) + ')';
}

/** Only error descriptions go here, never keys or request bodies. */
function gasLog_(message) {
  console.error(String(message));
}

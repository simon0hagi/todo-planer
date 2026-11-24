'use strict';
// Shared test helpers (not a test file itself).

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createKeyVerifier } = require('../src/SyncCore.js');
const { createMemoryStore } = require('../src/memory-store.js');

const TEST_KEY = 'test-key';
const VECTORS_FILE = path.join(__dirname, '..', '..', 'spec', 'vectors', 'sync-server.json');

function sha256Hex(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function loadVectors() {
  return JSON.parse(fs.readFileSync(VECTORS_FILE, 'utf8'));
}

/** deps for handleRequest with an in-memory store; `clock.now` can be changed by the test. */
function makeDeps(options = {}) {
  const clock = { now: options.now ?? Date.parse('2026-11-15T10:00:00.000Z') };
  const lockState = { held: false, acquired: 0, busy: false };
  const logs = [];
  const deps = {
    store: options.store ?? createMemoryStore(),
    now: () => clock.now,
    epoch: options.epoch ?? 'e1',
    verifyKey: createKeyVerifier(sha256Hex(options.key ?? TEST_KEY), sha256Hex),
    lock: {
      tryAcquire() {
        if (lockState.busy || lockState.held) return false;
        lockState.held = true;
        lockState.acquired += 1;
        return true;
      },
      release() {
        lockState.held = false;
      }
    },
    log: (message) => logs.push(message)
  };
  return { deps, clock, lockState, logs };
}

function task(id, updatedAt, extra = {}) {
  return { id, type: 'task', updatedAt, deleted: false, ...extra };
}

function syncBody(cursor, changes, extra = {}) {
  return JSON.stringify({ v: 1, key: TEST_KEY, action: 'sync', deviceId: 'd1', cursor, changes, ...extra });
}

// ---------------------------------------------------------------------------------------------
// Minimal fakes of the Apps Script services used by src/gas/Server.js
// ---------------------------------------------------------------------------------------------

function createSheetFake(counts) {
  const data = [];
  const formats = {};
  // A new Google sheet has 1000 rows; the header (row 1) is frozen.
  let maxRows = 1000;
  function cell(r, c) {
    const row = data[r];
    return row === undefined || row[c] === undefined ? '' : row[c];
  }
  return {
    data,
    formats,
    getLastRow() {
      // Last row with content, like Sheets.
      for (let r = data.length - 1; r >= 0; r--) {
        if (data[r].some((v) => v !== '' && v !== undefined)) return r + 1;
      }
      return 0;
    },
    getMaxRows() {
      return Math.max(maxRows, data.length);
    },
    deleteRows(start, count) {
      counts.deleteRows += 1;
      const total = Math.max(maxRows, data.length);
      if (start < 2 || count < 1 || start + count - 1 > total) throw new Error('deleteRows out of range');
      if (total - count < 2) throw new Error('cannot delete all non-frozen rows');
      data.splice(start - 1, count);
      maxRows = total - count;
    },
    getRange(a, b, c, d) {
      if (typeof a === 'string') {
        return {
          setNumberFormat(format) {
            formats[a] = format;
            return this;
          }
        };
      }
      const row = a - 1;
      const col = b - 1;
      const rows = c ?? 1;
      const cols = d ?? 1;
      return {
        getValues() {
          counts.getValues += 1;
          const out = [];
          for (let r = 0; r < rows; r++) {
            const line = [];
            for (let k = 0; k < cols; k++) line.push(cell(row + r, col + k));
            out.push(line);
          }
          return out;
        },
        clearContent() {
          for (let r = 0; r < rows; r++) {
            const line = data[row + r];
            if (line === undefined) continue;
            for (let k = 0; k < cols; k++) line[col + k] = '';
          }
          return this;
        },
        setValues(values) {
          counts.setValues += 1;
          if (values.length !== rows) throw new Error('row count mismatch');
          for (let r = 0; r < rows; r++) {
            if (values[r].length !== cols) throw new Error('column count mismatch');
            while (data.length <= row + r) data.push([]);
            for (let k = 0; k < cols; k++) data[row + r][col + k] = values[r][k];
          }
          return this;
        }
      };
    },
    setFrozenRows() {}
  };
}

function createGasEnvironment() {
  const counts = { getActiveSpreadsheet: 0, getValues: 0, setValues: 0, flush: 0, deleteRows: 0 };
  const triggers = [];
  const properties = new Map();
  const sheets = new Map();
  const alerts = [];
  const dialogs = [];
  const logs = [];
  const lockState = { held: false, busy: false };
  let uuidCounter = 0;
  const ui = {
    nextAnswer: 'YES',
    ButtonSet: { OK: 'OK', YES_NO: 'YES_NO' },
    Button: { YES: 'YES', NO: 'NO' },
    alert(...args) {
      alerts.push(args);
      return ui.nextAnswer;
    },
    showModalDialog(output, title) {
      dialogs.push({ html: output.html, title });
    },
    createMenu(name) {
      const menu = { name, items: [] };
      return {
        addItem(label, fn) {
          menu.items.push([label, fn]);
          return this;
        },
        addToUi() {
          ui.menu = menu;
        }
      };
    }
  };
  const spreadsheet = {
    getSheetByName(name) {
      return sheets.get(name) ?? null;
    },
    insertSheet(name) {
      const sheet = createSheetFake(counts);
      sheets.set(name, sheet);
      return sheet;
    }
  };
  const sandbox = {
    console: { error: (m) => logs.push(String(m)), log: (m) => logs.push(String(m)) },
    SpreadsheetApp: {
      getActiveSpreadsheet() {
        counts.getActiveSpreadsheet += 1;
        return spreadsheet;
      },
      flush() {
        counts.flush += 1;
      },
      getUi() {
        return ui;
      }
    },
    PropertiesService: {
      getScriptProperties() {
        return {
          getProperty: (k) => (properties.has(k) ? properties.get(k) : null),
          setProperty(k, v) {
            properties.set(k, String(v));
            return this;
          },
          setProperties(values) {
            for (const k of Object.keys(values)) properties.set(k, String(values[k]));
            return this;
          },
          getProperties: () => Object.fromEntries(properties),
          deleteProperty(k) {
            properties.delete(k);
            return this;
          }
        };
      }
    },
    LockService: {
      getScriptLock() {
        return {
          tryLock() {
            if (lockState.busy || lockState.held) return false;
            lockState.held = true;
            return true;
          },
          releaseLock() {
            lockState.held = false;
          }
        };
      }
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      Charset: { UTF_8: 'UTF_8' },
      computeDigest(algorithm, text, charset) {
        if (algorithm !== 'SHA_256' || charset !== 'UTF_8') throw new Error('unexpected digest');
        // Apps Script returns signed bytes (-128..127).
        return [...crypto.createHash('sha256').update(text, 'utf8').digest()].map((b) => (b > 127 ? b - 256 : b));
      },
      base64EncodeWebSafe(bytes) {
        return Buffer.from(bytes.map((b) => b & 0xff)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_');
      },
      getUuid() {
        uuidCounter += 1;
        return '00000000-0000-4000-8000-' + String(uuidCounter).padStart(12, '0');
      }
    },
    ContentService: {
      MimeType: { JSON: 'JSON', TEXT: 'TEXT' },
      createTextOutput(text) {
        return {
          content: text,
          mimeType: null,
          setMimeType(m) {
            this.mimeType = m;
            return this;
          },
          getContent() {
            return this.content;
          }
        };
      }
    },
    ScriptApp: {
      getProjectTriggers() {
        return triggers.map((t) => ({ getHandlerFunction: () => t.handler }));
      },
      newTrigger(handler) {
        const spec = { handler };
        return {
          timeBased() {
            spec.kind = 'time';
            return this;
          },
          everyDays(n) {
            spec.everyDays = n;
            return this;
          },
          atHour(h) {
            spec.atHour = h;
            return this;
          },
          create() {
            triggers.push(spec);
            return { getHandlerFunction: () => handler };
          }
        };
      }
    },
    HtmlService: {
      createHtmlOutput(html) {
        return {
          html,
          setWidth() {
            return this;
          },
          setHeight() {
            return this;
          }
        };
      }
    }
  };
  const context = vm.createContext(sandbox);
  for (const file of ['SyncCore.js', path.join('gas', 'Server.js')]) {
    const full = path.join(__dirname, '..', 'src', file);
    vm.runInContext(fs.readFileSync(full, 'utf8'), context, { filename: full });
  }

  function post(body) {
    const raw = typeof body === 'string' ? body : JSON.stringify(body);
    const output = context.doPost({ postData: { contents: raw, type: 'text/plain' } });
    if (output.mimeType !== 'JSON') throw new Error('response is not JSON');
    return JSON.parse(output.getContent());
  }

  function setClock(iso) {
    const ms = Date.parse(iso);
    context.gasNow_ = () => ms;
  }

  /** Reads the key shown in the last setup dialog (value attribute, HTML-unescaped). */
  function lastDialogKey() {
    const dialog = dialogs[dialogs.length - 1];
    const match = /value="([^"]*)"/.exec(dialog.html);
    return match[1].replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  }

  return { context, counts, properties, sheets, triggers, alerts, dialogs, logs, lockState, ui, post, setClock, lastDialogKey };
}

module.exports = {
  TEST_KEY,
  sha256Hex,
  loadVectors,
  makeDeps,
  task,
  syncBody,
  createGasEnvironment
};

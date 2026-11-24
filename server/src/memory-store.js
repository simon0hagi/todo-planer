'use strict';
/*
 * In-memory implementation of the store interface described in SyncCore.js.
 * Node only (tests and the local dev server); Apps Script uses the sheet store in gas/Server.js.
 *
 * Records are kept in a Map whose insertion order equals the sequence-number order: a put
 * removes the old entry and appends the new one, so `since` can scan in order without sorting.
 */

function createMemoryStore(snapshot) {
  const byId = new Map();
  let highWater = 0;
  // Purge state (AP21); persisted together with the records by the dev server.
  let purgedBefore = null;
  let purgedCursor = 0;

  if (snapshot !== undefined && snapshot !== null) {
    if (!Number.isSafeInteger(snapshot.highWater) || snapshot.highWater < 0 ||
        !Array.isArray(snapshot.records)) {
      throw new Error('invalid store snapshot');
    }
    const records = snapshot.records.slice().sort((a, b) => a.nummer - b.nummer);
    for (const r of records) {
      if (typeof r.id !== 'string' || !Number.isSafeInteger(r.nummer) || r.nummer < 1 ||
          r.nummer > snapshot.highWater || typeof r.updatedAt !== 'string' ||
          typeof r.json !== 'string') {
        throw new Error('invalid record in store snapshot');
      }
      byId.delete(r.id);
      byId.set(r.id, copy(r));
    }
    highWater = snapshot.highWater;
    if (snapshot.purgedBefore !== undefined && snapshot.purgedBefore !== null) {
      if (typeof snapshot.purgedBefore !== 'string') throw new Error('invalid purgedBefore in store snapshot');
      purgedBefore = snapshot.purgedBefore;
    }
    if (snapshot.purgedCursor !== undefined) {
      if (!Number.isSafeInteger(snapshot.purgedCursor) || snapshot.purgedCursor < 0) {
        throw new Error('invalid purgedCursor in store snapshot');
      }
      purgedCursor = snapshot.purgedCursor;
    }
  }

  function copy(r) {
    return {
      id: r.id,
      type: r.type,
      nummer: r.nummer,
      updatedAt: r.updatedAt,
      deleted: r.deleted,
      json: r.json
    };
  }

  return {
    highWater() {
      return highWater;
    },
    get(id) {
      const r = byId.get(id);
      return r === undefined ? null : copy(r);
    },
    put(record) {
      highWater += 1;
      byId.delete(record.id);
      byId.set(record.id, copy({ ...record, nummer: highWater }));
      return highWater;
    },
    since(cursor, limit) {
      const result = [];
      for (const r of byId.values()) {
        if (result.length >= limit) break;
        if (r.nummer > cursor) result.push(copy(r));
      }
      return result;
    },
    flush() {},
    purgeState() {
      return { purgedBefore, purgedCursor };
    },
    setPurgeState(state) {
      purgedBefore = state.purgedBefore;
      purgedCursor = state.purgedCursor;
    },
    all() {
      return Array.from(byId.values(), copy);
    },
    remove(ids) {
      for (const id of ids) byId.delete(id);
    },
    /** Number of stored records (one per id). */
    size() {
      return byId.size;
    },
    /** Plain data for persisting (dev server) or inspecting (tests). */
    snapshot() {
      return { highWater, purgedBefore, purgedCursor, records: Array.from(byId.values(), copy) };
    }
  };
}

module.exports = { createMemoryStore };

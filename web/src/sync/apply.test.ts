import { describe, expect, it } from 'vitest';
import { applySyncResponse, type ApplyState, type RecordStamp } from './apply';
import { normalizeServerUrl, parsePingResponse, parseSyncResponse, syncBodyFrame } from './protocol';

/**
 * Ergänzungen zu spec/vectors/sync-client.json (die gemeinsamen Fälle laufen über
 * web/src/core/logic-vectors.test.ts): was die Umsetzung mit Datenbank zusätzlich braucht.
 */
const T1 = '2026-11-15T10:00:00.000Z';
const T2 = '2026-11-15T10:00:01.000Z';
const T3 = '2026-11-15T10:00:02.000Z';

describe('applySyncResponse', () => {
  it('nennt genau die Datensätze, die sich geändert haben', () => {
    const remoteB = { id: 'b', updatedAt: T2, title: 'B vom Server' };
    const remoteD = { id: 'd', updatedAt: T1 };
    const result = applySyncResponse(
      {
        cursor: 4,
        epoch: 'e1',
        records: [
          { dirty: true, record: { id: 'a', updatedAt: T1 } },
          { dirty: false, record: { id: 'b', updatedAt: T1 } },
          { dirty: true, record: { id: 'c', updatedAt: T3 } },
        ],
      },
      [
        { id: 'a', updatedAt: T1 },
        { id: 'c', updatedAt: T2 },
        { id: 'fehlt-lokal', updatedAt: T1 },
      ],
      { epoch: 'e1', cursor: 9, changes: [remoteB, { id: 'c', updatedAt: T2 }, remoteD] },
    );
    expect(result).toMatchObject({ cursor: 9, epoch: 'e1', restart: false });
    expect(result.records.map((e) => [e.record.id, e.dirty])).toEqual([
      ['a', false],
      ['b', false],
      ['c', true],
      ['d', false],
    ]);
    expect(result.changes).toEqual([
      { id: 'a', dirty: false, replacement: null },
      { id: 'b', dirty: false, replacement: remoteB },
      { id: 'd', dirty: false, replacement: remoteD },
    ]);
    // Die Fassung vom Server wird unverändert übernommen (dieselbe Referenz).
    expect(result.records[1]?.record).toBe(remoteB);
  });

  it('wendet eine doppelt gelieferte id der Reihe nach an (Seite, dann Gewinner)', () => {
    const older = { id: 'a', updatedAt: T1, title: 'alt' };
    const winner = { id: 'a', updatedAt: T3, title: 'Gewinner' };
    const result = applySyncResponse(
      { cursor: 0, epoch: null, records: [{ dirty: true, record: { id: 'a', updatedAt: T2 } }] },
      [{ id: 'a', updatedAt: T2 }],
      { epoch: 'e1', cursor: 1, changes: [older, winner] },
    );
    expect(result.records).toEqual([{ dirty: false, record: winner }]);
    expect(result.changes).toEqual([{ id: 'a', dirty: false, replacement: winner }]);
  });

  it('purge nennt die lokal zu entfernenden ids und verändert die Eingabe nicht', () => {
    const OLD = '2026-03-01T10:00:00.000Z';
    const state: ApplyState<RecordStamp & Record<string, unknown>> = {
      cursor: 9,
      epoch: 'e1',
      purgedBefore: null,
      records: [
        { dirty: false, record: { id: 'b', type: 'task', updatedAt: OLD, deleted: true } },
        { dirty: true, record: { id: 'a', type: 'task', updatedAt: T1, deleted: false } },
        { dirty: false, record: { id: 'kaputt', updatedAt: OLD } },
      ],
    };
    const frozen = structuredClone(state);
    const purge = { error: 'purge' as const, epoch: 'e1', purgedBefore: '2026-05-28T00:00:00.000Z', purgedCursor: 9 };
    const result = applySyncResponse(state, [{ id: 'a', updatedAt: T1 }], purge);
    expect(result).toMatchObject({ cursor: 9, restart: true, newEpoch: false, removed: ['b'], changes: [] });
    // Gesendetes bleibt dirty: der Server hat nichts gespeichert.
    expect(result.records.map((e) => [e.record.id, e.dirty])).toEqual([
      ['a', true],
      ['kaputt', false],
    ]);
    // Neuabgleich: auch der Datensatz ohne gültigen Umschlag geht, weil er nicht dirty ist.
    expect(applySyncResponse(state, [], { ...purge, purgedCursor: 10 }).removed).toEqual(['b', 'kaputt']);
    expect(state).toEqual(frozen);
  });

  it('verändert die Eingabe nicht', () => {
    const state = { cursor: 0, epoch: 'e1', records: [{ dirty: true, record: { id: 'a', updatedAt: T1 } }] };
    const frozen = structuredClone(state);
    applySyncResponse(state, [{ id: 'a', updatedAt: T1 }], { epoch: 'e2', cursor: 5, changes: [] });
    applySyncResponse(state, [{ id: 'a', updatedAt: T1 }], { epoch: 'e1', cursor: 5, changes: [{ id: 'a', updatedAt: T2 }] });
    expect(state).toEqual(frozen);
  });
});

describe('Protokoll', () => {
  it('liest Antworten, ohne zu werfen', () => {
    for (const raw of [null, 42, 'x', [], {}, { ok: 'ja' }, { ok: true }, { ok: true, epoch: '', cursor: 0 }]) {
      expect(parseSyncResponse(raw)).toEqual({ ok: false, error: 'server' });
      expect(parsePingResponse(raw)).toEqual({ ok: false, error: 'server' });
    }
    expect(parseSyncResponse({ ok: true, epoch: 'e', cursor: -1, more: false, changes: [] })).toEqual({ ok: false, error: 'server' });
    expect(parseSyncResponse({ ok: true, epoch: 'e', cursor: 1, changes: [] })).toEqual({ ok: false, error: 'server' });
    expect(parseSyncResponse({ ok: false, error: 'auth' })).toEqual({ ok: false, error: 'auth' });
    expect(parseSyncResponse({ ok: false, error: 'network' })).toEqual({ ok: false, error: 'server' });
    expect(parseSyncResponse({ ok: false })).toEqual({ ok: false, error: 'server' });
    expect(parsePingResponse({ ok: true, epoch: 'e', cursor: 3, mehr: 1 })).toEqual({ ok: true, epoch: 'e', cursor: 3 });
  });

  it('baut einen gültigen Rumpf, auch mit Sonderzeichen im Schlüssel', () => {
    const key = 'a"b\\c\n€';
    const frame = syncBodyFrame(key, 'gerät-1', 12, null);
    const records = ['{"id":"a"}', '{"id":"b"}'];
    expect(JSON.parse(frame.head + records.join(',') + frame.tail)).toEqual({
      v: 1,
      key,
      action: 'sync',
      deviceId: 'gerät-1',
      cursor: 12,
      purgedBefore: null,
      changes: [{ id: 'a' }, { id: 'b' }],
    });
    expect(JSON.parse(frame.head + frame.tail)).toMatchObject({ changes: [] });
    const purged = syncBodyFrame(key, 'gerät-1', 12, '2026-05-28T00:00:00.000Z');
    expect(JSON.parse(purged.head + purged.tail)).toMatchObject({ purgedBefore: '2026-05-28T00:00:00.000Z', changes: [] });
  });

  it('liest die Antwort purge und lehnt unbrauchbare ab', () => {
    const good = { ok: false, error: 'purge', epoch: 'e1', purgedBefore: '2026-05-28T00:00:00.000Z', purgedCursor: 8 };
    expect(parseSyncResponse(good)).toEqual(good);
    for (const bad of [
      { ...good, epoch: '' },
      { ...good, purgedBefore: '2026-02-30T00:00:00.000Z' },
      { ...good, purgedBefore: null },
      { ...good, purgedCursor: -1 },
      { ...good, purgedCursor: 1.5 },
      { ok: false, error: 'purge' },
    ]) {
      expect(parseSyncResponse(bad)).toEqual({ ok: false, error: 'server' });
    }
    // ping kennt purge nicht.
    expect(parsePingResponse(good)).toEqual({ ok: false, error: 'server' });
  });

  it('lässt nur https und den lokalen Testserver als Adresse zu', () => {
    expect(normalizeServerUrl(' https://script.google.com/macros/s/abc/exec ')).toBe('https://script.google.com/macros/s/abc/exec');
    expect(normalizeServerUrl('http://127.0.0.1:8787')).toBe('http://127.0.0.1:8787/');
    expect(normalizeServerUrl('http://localhost:8787/')).toBe('http://localhost:8787/');
    for (const bad of ['', 'exec', 'http://example.com/', 'ftp://example.com/', 'javascript:alert(1)', 'https://u:p@example.com/']) {
      expect(normalizeServerUrl(bad)).toBeNull();
    }
  });
});

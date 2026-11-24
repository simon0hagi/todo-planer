/**
 * `SyncControl` ohne echten Abgleich – für Tests der Oberfläche. Die Website selbst benutzt die
 * Umsetzung aus `web/src/sync/`.
 *
 * - Anfangs „nicht gekoppelt“. `pair` liefert das eingestellte Ergebnis (`pairResult`, Vorgabe
 *   `network`); wie bei der echten Umsetzung ändert ein gescheitertes Koppeln den Status nicht.
 * - Adresse und Schlüssel liegen nur im Arbeitsspeicher, werden nie gespeichert und nie protokolliert.
 * - `pendingCount` folgt der Anzahl noch nicht hochgeladener Datensätze im Repository.
 * - `setStatus` stellt für Tests beliebige Zustände her (z. B. einen Abgleichfehler).
 */
import type { PairResult, SyncControl, SyncStatus } from '../../core';

export interface PendingSource {
  readonly pendingCount: number;
  subscribe(listener: () => void): () => void;
}

export interface MemorySyncControlOptions {
  /** Ergebnis von `pair`; Vorgabe `{ ok: false, error: 'network' }`. */
  pairResult?: PairResult;
  now?: () => number;
}

export class MemorySyncControl implements SyncControl {
  private status: SyncStatus = { state: 'unpaired', lastSyncAt: null, pendingCount: 0, lastError: null, purgedBefore: null };
  private readonly listeners = new Set<() => void>();
  private pairing: { url: string; key: string } | null = null;
  private pairResult: PairResult;
  private readonly now: () => number;
  /** Anzahl der Aufrufe von `requestSync` (für Tests). */
  syncRequests = 0;

  constructor(source: PendingSource | null = null, options: MemorySyncControlOptions = {}) {
    this.pairResult = options.pairResult ?? { ok: false, error: 'network' };
    this.now = options.now ?? (() => Date.now());
    if (source) {
      this.status = { ...this.status, pendingCount: source.pendingCount };
      source.subscribe(() => this.update({ pendingCount: source.pendingCount }));
    }
  }

  getStatus = (): SyncStatus => this.status;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  setPairResult(result: PairResult): void {
    this.pairResult = result;
  }

  setStatus(patch: Partial<SyncStatus>): void {
    this.update(patch);
  }

  pair = async (url: string, key: string): Promise<PairResult> => {
    if (!this.pairResult.ok) return this.pairResult;
    this.pairing = { url, key };
    this.update({ state: 'idle', lastError: null, lastSyncAt: new Date(this.now()).toISOString() });
    return { ok: true };
  };

  unpair = async (): Promise<void> => {
    this.pairing = null;
    this.update({ state: 'unpaired', lastError: null });
  };

  getPairing = async (): Promise<{ url: string; key: string } | null> =>
    this.pairing === null ? null : { ...this.pairing };

  requestSync = (): void => {
    this.syncRequests += 1;
  };

  private update(patch: Partial<SyncStatus>): void {
    const next = { ...this.status, ...patch };
    const same = (Object.keys(next) as (keyof SyncStatus)[]).every((k) => next[k] === this.status[k]);
    if (same) return;
    this.status = next;
    for (const listener of [...this.listeners]) listener();
  }
}

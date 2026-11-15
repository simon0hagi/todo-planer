/**
 * `SyncControl` ohne echten Abgleich (AP4). Der Abgleich mit dem Server kommt mit AP3.
 *
 * - Zustand „nicht gekoppelt“; `pair` liefert `{ ok: false, error: "network" }`.
 * - Für die Entwicklung lässt sich eine erfolgreiche Kopplung simulieren
 *   (`simulatePairing`), damit Anzeige und QR-Code prüfbar sind. Adresse und Schlüssel liegen
 *   dann nur im Arbeitsspeicher, werden nie gespeichert und nie protokolliert.
 * - `pendingCount` folgt der Anzahl noch nicht hochgeladener Datensätze im Repository.
 */
import type { PairResult, SyncControl, SyncStatus } from '../../core';

export interface PendingSource {
  readonly pendingCount: number;
  subscribe(listener: () => void): () => void;
}

export interface MemorySyncControlOptions {
  /** Wahr: `pair` gelingt (nur im Arbeitsspeicher). */
  simulatePairing?: boolean;
  now?: () => number;
}

export class MemorySyncControl implements SyncControl {
  private status: SyncStatus = { state: 'unpaired', lastSyncAt: null, pendingCount: 0, lastError: null };
  private readonly listeners = new Set<() => void>();
  private pairing: { url: string; key: string } | null = null;
  private simulate: boolean;
  private readonly now: () => number;

  constructor(source: PendingSource | null = null, options: MemorySyncControlOptions = {}) {
    this.simulate = options.simulatePairing ?? false;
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

  get simulatePairing(): boolean {
    return this.simulate;
  }

  setSimulatePairing(value: boolean): void {
    this.simulate = value;
  }

  pair = async (url: string, key: string): Promise<PairResult> => {
    if (!this.simulate) {
      this.update({ lastError: 'network' });
      return { ok: false, error: 'network' };
    }
    this.pairing = { url, key };
    this.update({ state: 'idle', lastError: null, lastSyncAt: new Date(this.now()).toISOString() });
    return { ok: true };
  };

  unpair = async (): Promise<void> => {
    this.pairing = null;
    this.update({ state: 'unpaired', lastSyncAt: null, lastError: null });
  };

  getPairing = async (): Promise<{ url: string; key: string } | null> =>
    this.pairing === null ? null : { ...this.pairing };

  requestSync = (): void => {
    // Kein Abgleich in dieser Fassung.
  };

  private update(patch: Partial<SyncStatus>): void {
    const next = { ...this.status, ...patch };
    const same = (Object.keys(next) as (keyof SyncStatus)[]).every((k) => next[k] === this.status[k]);
    if (same) return;
    this.status = next;
    for (const listener of [...this.listeners]) listener();
  }
}

/** Zusammenbau der Fassung im Arbeitsspeicher für Tests: Repository + SyncControl + Uhr. */
import type { PairResult } from '../../core';
import { MemoryRepository } from './MemoryRepository';
import { MemorySyncControl } from './MemorySyncControl';
import { systemClock, type Clock, type DataEnvironment } from './context';

export interface MemoryEnvironmentOptions {
  clock?: Clock;
  /** Rohfassungen zum Start. */
  initial?: readonly unknown[];
  /** Ergebnis von `pair`; Vorgabe: Netzfehler. */
  pairResult?: PairResult;
}

export function createMemoryEnvironment(options: MemoryEnvironmentOptions = {}): DataEnvironment & {
  repository: MemoryRepository;
  sync: MemorySyncControl;
} {
  const clock = options.clock ?? systemClock();
  const repository = new MemoryRepository({ now: () => clock.now(), initial: options.initial ?? [] });
  const sync = new MemorySyncControl(repository, {
    now: () => clock.now(),
    ...(options.pairResult ? { pairResult: options.pairResult } : {}),
  });
  repository.setOnWrite(() => sync.requestSync());
  return { repository, sync, clock };
}

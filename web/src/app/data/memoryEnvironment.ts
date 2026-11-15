/**
 * Zusammenbau der Fassung im Arbeitsspeicher: Repository + SyncControl + Uhr, optional mit
 * Ablage im `localStorage` (nur für die Entwicklung; ohne Sync-Schlüssel, der nie gespeichert wird).
 */
import { localDate } from '../../core';
import { MemoryRepository } from './MemoryRepository';
import { MemorySyncControl } from './MemorySyncControl';
import { buildDemoData } from './demoData';
import { nowInstant, systemClock, type Clock, type DataEnvironment } from './context';

const STORAGE_KEY = 'todo-planer.dev.records';

export interface MemoryEnvironmentOptions {
  clock?: Clock;
  /** Datensätze im `localStorage` ablegen und beim Start laden. */
  persist?: boolean;
  initial?: readonly unknown[];
  simulatePairing?: boolean;
}

function loadStored(): unknown[] {
  try {
    const text = localStorage.getItem(STORAGE_KEY);
    if (text === null) return [];
    const data: unknown = JSON.parse(text);
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function store(records: readonly unknown[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  } catch {
    // Speicher voll oder gesperrt: Daten bleiben im Arbeitsspeicher.
  }
}

export function createMemoryEnvironment(options: MemoryEnvironmentOptions = {}): DataEnvironment & {
  repository: MemoryRepository;
  sync: MemorySyncControl;
} {
  const clock = options.clock ?? systemClock();
  const initial = [...(options.persist ? loadStored() : []), ...(options.initial ?? [])];
  const repository = new MemoryRepository({ now: () => clock.now(), initial });
  const sync = new MemorySyncControl(repository, {
    now: () => clock.now(),
    simulatePairing: options.simulatePairing ?? false,
  });
  repository.setOnWrite(() => {
    if (options.persist) store(repository.rawRecords());
    sync.requestSync();
  });
  return {
    repository,
    sync,
    clock,
    devTools: {
      loadDemoData: () => {
        const now = nowInstant(clock);
        return repository.write(buildDemoData(now, localDate(now, clock.zone), clock.zone));
      },
      getSimulatePairing: () => sync.simulatePairing,
      setSimulatePairing: (value) => sync.setSimulatePairing(value),
    },
  };
}

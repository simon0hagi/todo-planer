/**
 * Bereitstellung der Datenhaltung für die Oberfläche. Die Oberfläche kennt nur `Repository` und
 * `SyncControl`; welche Umsetzung dahinter steckt (Arbeitsspeicher oder später Dexie + Abgleich),
 * entscheidet allein `main.tsx` bzw. der Test.
 */
import { createContext, useCallback, useContext, useSyncExternalStore, type ReactNode } from 'react';
import { localDate, type DataSnapshot, type Instant, type LocalDate, type Repository, type SyncControl, type SyncStatus } from '../../core';

export interface Clock {
  /** Jetzt in UTC-Millisekunden. */
  now(): number;
  /** IANA-Zeitzone, in der Datum und Uhrzeit gelten. */
  zone: string;
}

/** Werkzeuge nur für die Entwicklung (Fassung im Arbeitsspeicher). */
export interface DevTools {
  loadDemoData(): Promise<void>;
  getSimulatePairing(): boolean;
  setSimulatePairing(value: boolean): void;
}

export interface DataEnvironment {
  repository: Repository;
  sync: SyncControl;
  clock: Clock;
  devTools?: DevTools | undefined;
}

const DataContext = createContext<DataEnvironment | null>(null);

export function DataProvider({ value, children }: { value: DataEnvironment; children: ReactNode }) {
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useDataEnvironment(): DataEnvironment {
  const env = useContext(DataContext);
  if (env === null) throw new Error('DataProvider fehlt');
  return env;
}

export function useRepository(): Repository {
  return useDataEnvironment().repository;
}

export function useSnapshot(): DataSnapshot {
  const repo = useRepository();
  return useSyncExternalStore(repo.subscribe, repo.getSnapshot, repo.getSnapshot);
}

export function useSyncControl(): SyncControl {
  return useDataEnvironment().sync;
}

export function useSyncStatus(): SyncStatus {
  const sync = useSyncControl();
  return useSyncExternalStore(sync.subscribe, sync.getStatus, sync.getStatus);
}

export function useClock(): Clock {
  return useDataEnvironment().clock;
}

export function nowInstant(clock: Clock): Instant {
  return new Date(clock.now()).toISOString();
}

/** Heutiges lokales Datum; prüft jede Minute, ob der Tag gewechselt hat. */
export function useToday(): LocalDate {
  const clock = useClock();
  const subscribe = useCallback((listener: () => void) => {
    const timer = setInterval(listener, 60_000);
    return () => clearInterval(timer);
  }, []);
  const get = useCallback(() => localDate(nowInstant(clock), clock.zone), [clock]);
  return useSyncExternalStore(subscribe, get, get);
}

export function systemClock(): Clock {
  let zone = 'UTC';
  try {
    zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    // Zone bleibt UTC.
  }
  return { now: () => Date.now(), zone };
}

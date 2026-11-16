/**
 * Die echte Datenhaltung der Website: lokale Datenbank (Dexie) mit Abgleich aus `web/src/sync/`.
 * Die Oberfläche bekommt davon nur `Repository` und `SyncControl` zu sehen.
 */
import { localDate } from '../../core';
import { createSyncedStore, type SyncedStoreOptions } from '../../sync';
import { nowInstant, systemClock, type DataEnvironment } from './context';
import { buildDemoData } from './demoData';

export interface SyncedEnvironment {
  env: DataEnvironment;
  /** Erfüllt, sobald der Bestand aus der lokalen Datenbank geladen ist. */
  ready: Promise<void>;
  /** Hält den Abgleich an und schließt die Datenbank (Tests; im Browser nicht nötig). */
  close(): Promise<void>;
}

export function createSyncedEnvironment(options: SyncedStoreOptions = {}): SyncedEnvironment {
  const store = createSyncedStore(options);
  const clock = systemClock();
  const env: DataEnvironment = {
    repository: store.repository,
    sync: store.sync,
    clock,
    demo: {
      load: () => {
        const now = nowInstant(clock);
        return store.repository.write(buildDemoData(now, localDate(now, clock.zone), clock.zone));
      },
    },
  };
  return { env, ready: store.ready, close: () => store.close() };
}

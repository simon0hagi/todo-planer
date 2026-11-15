/**
 * Lokale Datenhaltung und Abgleich der Website (AP3). Die Oberfläche benutzt nur
 * `createSyncedStore` und die Schnittstellen aus `web/src/core/repository.ts`.
 */
export {
  createSyncedStore,
  InvalidRecordError,
  CHANGE_DELAY_MS,
  PERIODIC_MS,
  REQUEST_TIMEOUT_MS,
  type SyncedStore,
  type SyncedStoreOptions,
  type SyncEnvironment,
} from './store';
export { applySyncResponse } from './apply';
export { DEFAULT_DATABASE_NAME } from './db';
export type { LockManagerLike } from './locks';
export type { FetchLike, TimerApi } from './protocol';

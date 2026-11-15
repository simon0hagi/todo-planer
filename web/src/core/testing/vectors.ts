import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Ordner mit den gemeinsamen Testfällen (siehe docs/LOGIK.md, Abschnitte 8 und 9). */
const VECTOR_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'spec', 'vectors');

export interface VectorCase<I = unknown, E = unknown> {
  name: string;
  input: I;
  expected: E;
}

export interface VectorFile<I = unknown, E = unknown> {
  area: string;
  function: string;
  description?: string;
  cases: VectorCase<I, E>[];
}

/**
 * Testfall-Dateien, die nicht zur Logik in `core` gehören und anderswo ausgeführt werden.
 * Jede andere Datei in `spec/vectors/` muss einen Läufer in `testing/adapters.ts` haben.
 * Gleiche Liste in android/core/…/testing/Vectors.kt.
 */
export const VECTORS_RUN_ELSEWHERE: Readonly<Record<string, { function: string; owner: string }>> = {
  'sync-client': { function: 'applySyncResponse', owner: 'Abgleich der Clients (AP3/AP6)' },
  'sync-server': { function: 'handleRequest', owner: 'server/tests/vectors.test.js' },
};

/** Namen aller Testfall-Dateien ohne Endung, z. B. `recurrence`. */
export function listVectorFiles(): string[] {
  if (!existsSync(VECTOR_DIR)) return [];
  return readdirSync(VECTOR_DIR)
    .filter((f) => f.endsWith('.json'))
    .map((f) => f.slice(0, -'.json'.length))
    .sort();
}

/** Lädt eine Testfall-Datei als rohes JSON (für Dateien mit eigenem Aufbau wie `sync-server`). */
export function loadVectorJson(name: string): unknown {
  return JSON.parse(readFileSync(join(VECTOR_DIR, `${name}.json`), 'utf8'));
}

/** Lädt eine Testfall-Datei mit dem Standardaufbau `{ area, function, cases }`. */
export function loadVectors<I = unknown, E = unknown>(name: string): VectorFile<I, E> {
  return loadVectorJson(name) as VectorFile<I, E>;
}

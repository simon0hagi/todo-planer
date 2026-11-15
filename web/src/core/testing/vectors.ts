import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Ordner mit den gemeinsamen Testfällen (siehe docs/LOGIK.md, Abschnitt 8). */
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

/** Namen aller Testfall-Dateien ohne Endung, z. B. `recurrence`. */
export function listVectorFiles(): string[] {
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

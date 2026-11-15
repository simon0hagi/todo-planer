import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SPEC_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'spec');
/** Ordner mit den gemeinsamen Testfällen (siehe docs/LOGIK.md, Abschnitt 8). */
const VECTOR_DIR = join(SPEC_DIR, 'vectors');
/** Vorgeschlagene Testfälle der Arbeitspakete im selben Format (der Orchestrator gleicht sie ab). */
const PROPOSED_DIR = join(SPEC_DIR, 'proposed');

export type VectorSource = 'vectors' | 'proposed';

function dirOf(source: VectorSource): string {
  return source === 'vectors' ? VECTOR_DIR : PROPOSED_DIR;
}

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
export function listVectorFiles(source: VectorSource = 'vectors'): string[] {
  const dir = dirOf(source);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => f.slice(0, -'.json'.length))
    .sort();
}

/** Lädt eine Testfall-Datei als rohes JSON (für Dateien mit eigenem Aufbau wie `sync-server`). */
export function loadVectorJson(name: string, source: VectorSource = 'vectors'): unknown {
  return JSON.parse(readFileSync(join(dirOf(source), `${name}.json`), 'utf8'));
}

/** Lädt eine Testfall-Datei mit dem Standardaufbau `{ area, function, cases }`. */
export function loadVectors<I = unknown, E = unknown>(name: string, source: VectorSource = 'vectors'): VectorFile<I, E> {
  return loadVectorJson(name, source) as VectorFile<I, E>;
}

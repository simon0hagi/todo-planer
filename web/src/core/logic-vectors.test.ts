import { describe, expect, it } from 'vitest';
import { ADAPTERS } from './testing/adapters';
import { listVectorFiles, loadVectors, VECTORS_RUN_ELSEWHERE } from './testing/vectors';

/**
 * Führt jeden Fall jeder Datei in `spec/vectors/` einzeln gegen die Logik aus. Ausgenommen sind nur
 * die Dateien in `VECTORS_RUN_ELSEWHERE` (Abgleich/Server). Eine Datei ohne Läufer lässt den Test
 * fehlschlagen.
 */
const files = listVectorFiles();

describe('spec/vectors', () => {
  it('hat Testfall-Dateien', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it.each(Object.entries(VECTORS_RUN_ELSEWHERE))('%s wird anderswo ausgeführt', (name, { function: fn }) => {
    expect(files).toContain(name);
    expect(loadVectors(name).function).toBe(fn);
  });

  for (const name of files) {
    if (name in VECTORS_RUN_ELSEWHERE) continue;
    const file = loadVectors<Record<string, unknown>>(name);
    describe(`${name}.json (${file.function})`, () => {
      const adapter = ADAPTERS[file.function];

      it('hat einen Läufer', () => {
        expect(adapter, `kein Läufer für ${file.function}`).toBeDefined();
      });

      it.each(file.cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
        if (!adapter) throw new Error(`kein Läufer für ${file.function}`);
        const expected = adapter.expected ? adapter.expected(c.expected) : c.expected;
        expect(adapter.run(c.input)).toStrictEqual(expected);
      });
    });
  }
});

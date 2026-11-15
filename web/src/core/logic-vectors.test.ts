import { describe, expect, it } from 'vitest';
import { ADAPTERS } from './testing/adapters';
import { listVectorFiles, loadVectors, type VectorSource } from './testing/vectors';

/**
 * Führt jeden Fall jeder Testfall-Datei einzeln gegen die Logik aus:
 * - `spec/vectors/` (gemeinsam, verbindlich) außer `sync-*` (gehören zu AP1/AP3)
 * - `spec/proposed/ap2-*.json` (Vorschläge aus AP2, gleiches Format)
 */
const SOURCES: { source: VectorSource; files: string[] }[] = [
  { source: 'vectors', files: listVectorFiles('vectors').filter((f) => !f.startsWith('sync-')) },
  { source: 'proposed', files: listVectorFiles('proposed').filter((f) => f.startsWith('ap2-')) },
];

for (const { source, files } of SOURCES) {
  describe(`spec/${source}`, () => {
    it('hat Testfall-Dateien', () => {
      expect(files.length).toBeGreaterThan(0);
    });

    for (const name of files) {
      const file = loadVectors<Record<string, unknown>>(name, source);
      describe(`${name}.json (${file.function})`, () => {
        const adapter = ADAPTERS[file.function];

        it('Funktion ist umgesetzt', () => {
          expect(adapter, `keine Umsetzung für ${file.function}`).toBeDefined();
        });

        it.each(file.cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
          if (!adapter) throw new Error(`keine Umsetzung für ${file.function}`);
          const expected = adapter.expected ? adapter.expected(c.expected) : c.expected;
          expect(adapter.run(c.input)).toStrictEqual(expected);
        });
      });
    }
  });
}

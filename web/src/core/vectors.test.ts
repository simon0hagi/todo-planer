import { describe, expect, it } from 'vitest';
import { listVectorFiles, loadVectorJson } from './testing/vectors';

/**
 * Phase 0: prüft nur, dass die gemeinsamen Testfälle lesbar und wohlgeformt sind.
 * Die eigentlichen Prüfungen der Logik gegen diese Fälle entstehen in AP2 und AP3.
 */
describe('spec/vectors', () => {
  const files = listVectorFiles();

  it('enthält die Dateien aus Phase 0', () => {
    expect(files).toEqual(
      expect.arrayContaining([
        'notifications',
        'recurrence',
        'sync-client',
        'sync-server',
        'views-inbox',
        'views-today',
        'views-upcoming',
      ]),
    );
  });

  it.each(files)('%s ist wohlgeformt', (name) => {
    const file = loadVectorJson(name) as Record<string, unknown>;
    expect(typeof file.area).toBe('string');
    expect(typeof file.function).toBe('string');
    const cases = file.cases as Record<string, unknown>[];
    expect(Array.isArray(cases)).toBe(true);
    expect(cases.length).toBeGreaterThan(0);

    const names = cases.map((c) => c.name);
    expect(new Set(names).size, 'Fallnamen müssen eindeutig sein').toBe(names.length);

    for (const c of cases) {
      expect(typeof c.name).toBe('string');
      if ('steps' in c) {
        expect(Array.isArray(c.steps)).toBe(true);
      } else {
        expect(c).toHaveProperty('input');
        expect(c).toHaveProperty('expected');
      }
    }
  });
});

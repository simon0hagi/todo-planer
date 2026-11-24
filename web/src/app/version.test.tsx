/** @vitest-environment jsdom */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from './App';
import { createMemoryEnvironment } from './data/memoryEnvironment';
import { APP_VERSION } from './version';

// Tests laufen in web/ (npm test).
const pkg = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as { version: string; name: string };

afterEach(cleanup);

describe('Versionsnummer (AP22)', () => {
  it('kommt aus package.json', () => {
    expect(pkg.name).toBe('todo-planer-web');
    expect(APP_VERSION).toBe(pkg.version);
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('steht ganz unten in den Einstellungen', () => {
    window.history.replaceState(null, '', '#/settings');
    const env = createMemoryEnvironment({ clock: { now: () => Date.parse('2026-11-15T10:00:00.000Z'), zone: 'Europe/Berlin' }, initial: [] });
    render(<App env={env} />);
    const line = screen.getByText(`Version ${pkg.version}`);
    const main = screen.getByRole('main');
    // Nach allen Karten: kein Element im Hauptbereich folgt der Zeile.
    const following = [...main.querySelectorAll('*')].filter(
      (el) => line.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING && !line.contains(el),
    );
    expect(following).toEqual([]);
    expect(main.querySelectorAll('section').length).toBeGreaterThan(3);
  });
});

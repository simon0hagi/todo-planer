import { readFileSync } from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { serviceWorkerPlugin } from './sw/plugin.ts';

/** Versionsnummer aus package.json – die einzige Quelle für „Version …“ in den Einstellungen. */
function packageVersion(): string {
  const pkg: unknown = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
  const version = typeof pkg === 'object' && pkg !== null && 'version' in pkg ? pkg.version : undefined;
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)) {
    throw new Error('package.json: "version" fehlt oder hat nicht die Form 1.2.3');
  }
  return version;
}

const version = packageVersion();

export default defineConfig({
  // serviceWorkerPlugin gilt nur beim Bauen (apply: 'build'): nie im Entwicklungsserver, nie in Tests.
  plugins: [react(), tailwindcss(), serviceWorkerPlugin(version)],
  define: { __APP_VERSION__: JSON.stringify(version) },
  server: { port: 5173, strictPort: true },
  test: {
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts', 'sw/**/*.test.ts'],
    // German browser language for all tests unless a test chooses English (AP31).
    setupFiles: ['src/testSetup.ts'],
  },
});

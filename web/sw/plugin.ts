/**
 * Kleines Vite-Plugin, das beim Bauen `dist/sw.js` schreibt (docs/OPERATIONS.md): die Vorlage
 * `sw/serviceWorker.js` mit der Liste aller Dateien des Builds und einer Build-Kennung, die in den
 * Cache-Namen eingeht. Keine Abhängigkeit, nur `node:`-Module.
 *
 * Die Build-Kennung ist `<version>-<Hash über Namen und Inhalt aller Dateien>`: Ein unveränderter
 * Neubau (etwa bei jedem Start über Website-starten.cmd) ergibt dieselbe Kennung und damit keine
 * Leiste „Neue Version verfügbar“.
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';

export const SW_FILE = 'sw.js';
const TEMPLATE = new URL('./serviceWorker.js', import.meta.url);

/** Alle Dateien unter `outDir` als Adresspfade (`/assets/x.js`), sortiert, ohne `sw.js` und Punktdateien. */
export function listBuildFiles(outDir: string): string[] {
  const result: string[] = [];
  const walk = (dir: string, prefix: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      const rel = `${prefix}/${entry.name}`;
      if (entry.isDirectory()) walk(path.join(dir, entry.name), rel);
      else if (entry.isFile() && rel !== `/${SW_FILE}`) result.push(rel);
    }
  };
  walk(outDir, '');
  return result.sort();
}

export function computeBuildId(outDir: string, files: readonly string[], version: string): string {
  const hash = createHash('sha256');
  for (const file of files) {
    hash.update(file);
    hash.update('\0');
    hash.update(readFileSync(path.join(outDir, ...file.split('/').filter(Boolean))));
    hash.update('\0');
  }
  return `${version}-${hash.digest('hex').slice(0, 12)}`;
}

export function renderServiceWorker(buildId: string, files: readonly string[]): string {
  const template = readFileSync(TEMPLATE, 'utf8');
  return (
    `// Erzeugt von sw/plugin.ts – nicht von Hand ändern.\n` +
    `const BUILD_ID = ${JSON.stringify(buildId)};\n` +
    `const PRECACHE_FILES = ${JSON.stringify(files, null, 2)};\n` +
    template
  );
}

/** Schreibt `sw.js` in das Ausgabeverzeichnis, nachdem alle Dateien (auch `public/`) dort liegen. */
export function serviceWorkerPlugin(version: string): Plugin {
  let outDir = '';
  let logInfo: (message: string) => void = () => {};
  return {
    name: 'todo-planer-service-worker',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
      logInfo = (message) => config.logger.info(message);
    },
    closeBundle: {
      order: 'post',
      sequential: true,
      handler() {
        const files = listBuildFiles(outDir);
        if (!files.includes('/index.html')) throw new Error('sw.js: index.html fehlt im Build');
        const buildId = computeBuildId(outDir, files, version);
        writeFileSync(path.join(outDir, SW_FILE), renderServiceWorker(buildId, files), 'utf8');
        logInfo(`sw.js geschrieben: Build ${buildId}, ${files.length} Dateien`);
      },
    },
  };
}

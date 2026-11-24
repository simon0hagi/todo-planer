/**
 * Versionsnummer der Website. Einzige Quelle ist `version` in `web/package.json`; Vite setzt sie
 * beim Bauen, im Entwicklungsserver und in den Tests über `define` ein (vite.config.ts).
 */
export const APP_VERSION: string = __APP_VERSION__;

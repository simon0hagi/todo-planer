// Zuerst: Zod ohne `new Function` (CSP ohne unsafe-eval, siehe csp.ts).
import './app/csp';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { Boot } from './app/Boot';
import { createSyncedEnvironment } from './app/data/syncedEnvironment';
import { applyUpdate, registerServiceWorker } from './app/serviceWorker';
import { applyThemeMode, readThemeMode } from './app/themeMode';
import { applyDocumentLanguage, subscribeLanguage } from './app/i18n';
import { UpdateBar } from './app/UpdateBar';
import './app/theme.css';

applyThemeMode(readThemeMode());
// AP31: `<html lang>` and the manifest follow the UI language, also when the browser language changes.
applyDocumentLanguage();
subscribeLanguage(() => {});

const root = document.getElementById('root');
if (!root) throw new Error('Element #root fehlt in index.html');

// Lokale Datenbank + Abgleich (web/src/sync). Einmal je Seite, außerhalb von React, damit der
// doppelte Aufbau im StrictMode keine zweite Datenbankverbindung öffnet.
const { env, ready } = createSyncedEnvironment();

// Service Worker nur im Produktionsbau (docs/OPERATIONS.md): nie im Vite-Entwicklungsserver, nie in Tests.
const serviceWorkers = import.meta.env.PROD && 'serviceWorker' in navigator ? navigator.serviceWorker : undefined;
if (serviceWorkers) {
  window.addEventListener('load', () => void registerServiceWorker(serviceWorkers), { once: true });
}
const reloadToUpdate = () => {
  if (serviceWorkers) applyUpdate(serviceWorkers, () => window.location.reload());
};

createRoot(root).render(
  <StrictMode>
    <Boot ready={ready}>
      <App env={env} />
    </Boot>
    <UpdateBar onReload={reloadToUpdate} />
  </StrictMode>,
);

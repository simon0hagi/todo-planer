import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { Boot } from './app/Boot';
import { createSyncedEnvironment } from './app/data/syncedEnvironment';
import { applyThemeMode, readThemeMode } from './app/themeMode';
import './app/theme.css';

applyThemeMode(readThemeMode());

const root = document.getElementById('root');
if (!root) throw new Error('Element #root fehlt in index.html');

// Lokale Datenbank + Abgleich (web/src/sync). Einmal je Seite, außerhalb von React, damit der
// doppelte Aufbau im StrictMode keine zweite Datenbankverbindung öffnet.
const { env, ready } = createSyncedEnvironment();

createRoot(root).render(
  <StrictMode>
    <Boot ready={ready}>
      <App env={env} />
    </Boot>
  </StrictMode>,
);

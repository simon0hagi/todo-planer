import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { createMemoryEnvironment } from './app/data/memoryEnvironment';
import { applyThemeMode, readThemeMode } from './app/themeMode';
import './app/theme.css';

applyThemeMode(readThemeMode());

const root = document.getElementById('root');
if (!root) throw new Error('Element #root fehlt in index.html');

// Bis AP3 (Dexie + Abgleich) liegen die Daten im Arbeitsspeicher, zur Entwicklung zusätzlich im
// localStorage. Hier wird später die echte Umsetzung von Repository/SyncControl eingesteckt.
const env = createMemoryEnvironment({ persist: true });

createRoot(root).render(
  <StrictMode>
    <App env={env} />
  </StrictMode>,
);

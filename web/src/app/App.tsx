/** Oberfläche: Datenhaltung + Schreiben mit Rückgängig + Rahmen. Die Umsetzung kommt von außen. */
import { NotifyProvider, type NotifyEnvironment } from '../features/notify/context';
import { NotificationHost } from '../features/notify/NotificationHost';
import { DataProvider, type DataEnvironment } from './data/context';
import { Shell } from './Shell';
import { WriterProvider } from './undo';

/**
 * `notify`: Browser-Benachrichtigungen (AP11). Ohne Angabe gilt die echte Browser-Schnittstelle;
 * Tests setzen eine nachgebildete ein.
 */
export function App({ env, notify = null }: { env: DataEnvironment; notify?: NotifyEnvironment | null }) {
  return (
    <DataProvider value={env}>
      <NotifyProvider value={notify}>
        <WriterProvider>
          <Shell />
        </WriterProvider>
        <NotificationHost />
      </NotifyProvider>
    </DataProvider>
  );
}

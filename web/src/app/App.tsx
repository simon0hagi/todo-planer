/** Oberfläche: Datenhaltung + Schreiben mit Rückgängig + Rahmen. Die Umsetzung kommt von außen. */
import { useEffect } from 'react';
import { NotifyProvider, type NotifyEnvironment } from '../features/notify/context';
import { NotificationHost } from '../features/notify/NotificationHost';
import { DataProvider, type DataEnvironment } from './data/context';
import { applyDocumentLanguage, useLanguage } from './i18n';
import { Shell } from './Shell';
import { WriterProvider } from './undo';

/**
 * `notify`: Browser-Benachrichtigungen (AP11). Ohne Angabe gilt die echte Browser-Schnittstelle;
 * Tests setzen eine nachgebildete ein.
 */
export function App({ env, notify = null }: { env: DataEnvironment; notify?: NotifyEnvironment | null }) {
  // AP31: `<html lang>` and the manifest follow the UI language, also after a switch.
  const lang = useLanguage();
  useEffect(() => applyDocumentLanguage(), [lang]);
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

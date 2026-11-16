/** Oberfläche: Datenhaltung + Schreiben mit Rückgängig + Rahmen. Die Umsetzung kommt von außen. */
import { DataProvider, type DataEnvironment } from './data/context';
import { Shell } from './Shell';
import { WriterProvider } from './undo';

export function App({ env }: { env: DataEnvironment }) {
  return (
    <DataProvider value={env}>
      <WriterProvider>
        <Shell />
      </WriterProvider>
    </DataProvider>
  );
}

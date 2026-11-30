/**
 * Leiste „Neue Version verfügbar · Neu laden“ (docs/OPERATIONS.md). Aussehen wie die
 * Rückgängig-Leiste (undo.tsx); sie sitzt darüber, damit beide gleichzeitig sichtbar sein können.
 * Sie bleibt stehen, bis der Nutzer neu lädt.
 */
import { useSyncExternalStore } from 'react';
import { useT } from './i18n';
import { getWaitingWorker, subscribeUpdate } from './serviceWorker';

export function UpdateBar({ onReload }: { onReload: () => void }) {
  const waiting = useSyncExternalStore(subscribeUpdate, getWaitingWorker, () => null);
  const t = useT();
  if (!waiting) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-36 z-50 flex justify-center px-4 wide:bottom-24">
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-auto flex min-h-12 w-full max-w-md items-center gap-3 rounded-lg border border-line bg-surface-raised px-4 py-2 text-text shadow-lg"
      >
        <span className="flex-1 text-sm">{t.update.available}</span>
        <button
          type="button"
          className="min-h-10 rounded-lg px-3 text-sm font-semibold text-accent hover:bg-bg"
          onClick={onReload}
        >
          {t.common.reload}
        </button>
      </div>
    </div>
  );
}

/**
 * Start der Oberfläche: wartet, bis die lokale Datenbank gelesen ist. Das dauert in der Regel nur
 * einen Augenblick; deshalb erscheint der Hinweis „Lädt …“ erst nach kurzer Verzögerung. Auf das
 * Netz wird nie gewartet (UI-LEITFADEN „Laden“).
 */
import { useEffect, useState, type ReactNode } from 'react';
import { useT } from './i18n';

const HINT_DELAY_MS = 400;

type BootState = 'loading' | 'ready' | 'failed';

export function Boot({ ready, children }: { ready: Promise<void>; children: ReactNode }) {
  const [state, setState] = useState<BootState>('loading');
  const [showHint, setShowHint] = useState(false);
  const t = useT();

  useEffect(() => {
    let alive = true;
    const timer = setTimeout(() => {
      if (alive) setShowHint(true);
    }, HINT_DELAY_MS);
    ready.then(
      () => {
        if (alive) setState('ready');
      },
      () => {
        if (alive) setState('failed');
      },
    );
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [ready]);

  if (state === 'ready') return <>{children}</>;
  if (state === 'failed') {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-3 px-4">
        <h1 className="text-xl font-semibold">{t.boot.failedTitle}</h1>
        <p role="alert" className="text-sm">
          {t.boot.failedText}
        </p>
        <div>
          <button
            type="button"
            className="inline-flex min-h-10 items-center rounded-lg bg-accent px-4 text-sm font-medium text-on-accent"
            onClick={() => window.location.reload()}
          >
            {t.common.reload}
          </button>
        </div>
      </main>
    );
  }
  return (
    <div className="flex min-h-dvh items-center justify-center" aria-busy="true">
      <p role="status" className="text-sm text-muted">
        {showHint ? t.common.loading : ''}
      </p>
    </div>
  );
}

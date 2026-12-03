/** Zustand der Erlaubnis in den Einstellungen und als Hinweis im Editor (UI-LEITFADEN „Festlegungen nach AP10“). */
import { useState } from 'react';
import { currentTexts, useT } from '../../app/i18n';
import { btnSecondary, card, hint } from '../../app/ui/styles';
import { Icon } from '../../app/ui/Icon';
import type { NotifyPermission } from './browser';
import { useNotifyActions, useNotifyPermission } from './context';

/** Feedback after the browser prompt, in the language in effect when it closes. */
function resultText(r: NotifyPermission): string {
  const t = currentTexts();
  if (r === 'granted') return t.notify.resultGranted;
  if (r === 'default') return t.notify.resultDismissed;
  return '';
}

/** „Erlauben“ mit Rückmeldung in einem Statusbereich. */
function useAllow() {
  const actions = useNotifyActions();
  const [result, setResult] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const allow = () => {
    setBusy(true);
    setResult('');
    // Direkt im Klick aufrufen (Firefox verlangt eine Nutzeraktion).
    void actions.allow().then((r) => {
      setBusy(false);
      setResult(resultText(r));
    });
  };
  return { allow, result, busy };
}

/** Abschnitt „Benachrichtigungen“ der Einstellungen. */
export function NotificationSettingsCard() {
  const state = useNotifyPermission();
  const { allow, result, busy } = useAllow();
  const t = useT();
  const bad = state === 'denied' || state === 'unsupported' || state === 'insecure';
  return (
    <section aria-labelledby="settings-notify" className={`${card} mb-4 p-4`}>
      <h2 id="settings-notify" className="mb-3 text-lg font-semibold">
        {t.notify.title}
      </h2>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted">{t.notify.stateLabel}</dt>
        <dd className={bad ? 'text-danger' : undefined}>{t.notify.permission[state]}</dd>
      </dl>
      <p className={`mt-2 text-sm ${bad ? 'text-danger' : ''}`}>{t.notify.state[state]}</p>
      {state === 'default' ? (
        <button type="button" className={`${btnSecondary} mt-3`} onClick={allow} disabled={busy}>
          <Icon name="bell" size={18} />
          {t.notify.allow}
        </button>
      ) : null}
      <p role="status" className="mt-2 text-sm text-muted empty:hidden">
        {result}
      </p>
      <p className={`${hint} mt-3`}>{t.notify.openTabHint}</p>
    </section>
  );
}

/** Hinweis unter den Erinnerungen im Editor. */
export function ReminderPermissionHint() {
  const state = useNotifyPermission();
  const { allow, result, busy } = useAllow();
  const t = useT();
  return (
    <div className="mt-3 flex flex-col items-start gap-2">
      {state === 'granted' ? (
        <p className={hint}>{t.notify.editorGranted}</p>
      ) : (
        <p className="text-sm text-muted">
          {state === 'default' ? t.notify.editorDefault : t.notify.state[state]}
        </p>
      )}
      {state === 'default' ? (
        <button type="button" className={btnSecondary} onClick={allow} disabled={busy}>
          {t.notify.allow}
        </button>
      ) : null}
      <p role="status" className="text-sm text-muted empty:hidden">
        {result}
      </p>
    </div>
  );
}

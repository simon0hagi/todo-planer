/** Zustand der Erlaubnis in den Einstellungen und als Hinweis im Editor (UI-LEITFADEN „Festlegungen nach AP10“). */
import { useState } from 'react';
import { btnSecondary, card, hint } from '../../app/ui/styles';
import { Icon } from '../../app/ui/Icon';
import type { NotifyPermission } from './browser';
import { useNotifyActions, useNotifyPermission } from './context';

export const PERMISSION_LABEL: Record<NotifyPermission, string> = {
  granted: 'Erlaubt',
  default: 'Noch nicht erlaubt',
  denied: 'Blockiert',
  unsupported: 'Nicht unterstützt',
  insecure: 'Keine sichere Verbindung',
};

export const BLOCKED_TEXT =
  'Der Browser blockiert Benachrichtigungen für diese Website. Klick in der Adressleiste auf das Symbol links neben der Adresse, erlaube dort Benachrichtigungen und lade die Seite neu.';

const UNSUPPORTED_TEXT = 'Dieser Browser zeigt keine Benachrichtigungen von Websites an. Erinnerungen erscheinen hier nicht.';

const INSECURE_TEXT =
  'Benachrichtigungen gehen nur über eine sichere Verbindung. Öffne die Website über eine Adresse mit https://.';

export const OPEN_TAB_HINT =
  'Erinnerungen erscheinen nur, solange die Website in einem Tab geöffnet ist, auch wenn er im Hintergrund liegt. Ist kein Tab offen, entfallen sie auf diesem Gerät.';

const STATE_TEXT: Record<NotifyPermission, string> = {
  granted: 'Erinnerungen erscheinen als Benachrichtigung des Browsers.',
  default: 'Erinnerungen erscheinen erst, wenn du Benachrichtigungen erlaubst.',
  denied: BLOCKED_TEXT,
  unsupported: UNSUPPORTED_TEXT,
  insecure: INSECURE_TEXT,
};

const RESULT_TEXT: Partial<Record<NotifyPermission, string>> = {
  granted: 'Benachrichtigungen sind erlaubt.',
  default: 'Die Abfrage wurde geschlossen, ohne etwas zu erlauben.',
};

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
      setResult(RESULT_TEXT[r] ?? '');
    });
  };
  return { allow, result, busy };
}

/** Abschnitt „Benachrichtigungen“ der Einstellungen. */
export function NotificationSettingsCard() {
  const state = useNotifyPermission();
  const { allow, result, busy } = useAllow();
  const bad = state === 'denied' || state === 'unsupported' || state === 'insecure';
  return (
    <section aria-labelledby="settings-notify" className={`${card} mb-4 p-4`}>
      <h2 id="settings-notify" className="mb-3 text-lg font-semibold">
        Benachrichtigungen
      </h2>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted">Zustand (dieser Browser)</dt>
        <dd className={bad ? 'text-danger' : undefined}>{PERMISSION_LABEL[state]}</dd>
      </dl>
      <p className={`mt-2 text-sm ${bad ? 'text-danger' : ''}`}>{STATE_TEXT[state]}</p>
      {state === 'default' ? (
        <button type="button" className={`${btnSecondary} mt-3`} onClick={allow} disabled={busy}>
          <Icon name="bell" size={18} />
          Erlauben
        </button>
      ) : null}
      <p role="status" className="mt-2 text-sm text-muted empty:hidden">
        {result}
      </p>
      <p className={`${hint} mt-3`}>{OPEN_TAB_HINT}</p>
    </section>
  );
}

/** Hinweis unter den Erinnerungen im Editor. */
export function ReminderPermissionHint() {
  const state = useNotifyPermission();
  const { allow, result, busy } = useAllow();
  return (
    <div className="mt-3 flex flex-col items-start gap-2">
      {state === 'granted' ? (
        <p className={hint}>Erscheint als Benachrichtigung, solange die Website in einem Tab geöffnet ist.</p>
      ) : (
        <p className="text-sm text-muted">
          {state === 'default' ? 'Benachrichtigungen sind noch nicht erlaubt. Erinnerungen erscheinen erst, wenn du sie erlaubst.' : STATE_TEXT[state]}
        </p>
      )}
      {state === 'default' ? (
        <button type="button" className={btnSecondary} onClick={allow} disabled={busy}>
          Erlauben
        </button>
      ) : null}
      <p role="status" className="text-sm text-muted empty:hidden">
        {result}
      </p>
    </div>
  );
}

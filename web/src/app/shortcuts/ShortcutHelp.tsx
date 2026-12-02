/** Dialog „Tastenkürzel“: Tabelle aller Kürzel und Hinweis auf die Einstellung. */
import { Link } from '../router';
import { Modal } from '../ui/Modal';
import { useT } from '../i18n';
import { shortcutRows } from './commands';
import { useSingleKeyShortcuts } from './prefs';

const kbd = 'rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-xs';

export function ShortcutHelp({ onClose }: { onClose: () => void }) {
  const [enabled] = useSingleKeyShortcuts();
  const t = useT();
  const rows = shortcutRows(t);
  return (
    <Modal title={t.shortcuts.helpTitle} onClose={onClose}>
      {enabled ? null : (
        <p role="status" className="mb-3 rounded-lg border border-line bg-bg p-3 text-sm">
          {t.shortcuts.singleOff}
        </p>
      )}
      <table className="w-full text-left text-sm">
        <caption className="sr-only">{t.shortcuts.caption}</caption>
        <thead>
          <tr className="border-b border-line text-muted">
            <th scope="col" className="py-1 pr-3 font-medium">
              {t.shortcuts.key}
            </th>
            <th scope="col" className="py-1 font-medium">
              {t.shortcuts.effect}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.keys.join('+') + row.effect} className="border-b border-line last:border-b-0">
              <td className="whitespace-nowrap py-2 pr-3 align-top">
                {row.keys.map((k, i) => (
                  <span key={k + i}>
                    {i > 0 ? <span className="text-muted">{t.shortcuts.then}</span> : null}
                    <kbd className={kbd}>{k}</kbd>
                  </span>
                ))}
                {row.alt ? (
                  <>
                    <span className="text-muted">{t.shortcuts.or}</span>
                    {row.alt.map((k) => (
                      <kbd key={k} className={kbd}>
                        {k}
                      </kbd>
                    ))}
                  </>
                ) : null}
              </td>
              <td className="py-2">{row.effect}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-4 text-sm text-muted">
        {t.shortcuts.footerBefore}{' '}
        <Link to="/settings" className="text-accent underline" onClick={onClose}>
          {t.shortcuts.footerLink}
        </Link>
        {t.shortcuts.footerAfter}
      </p>
    </Modal>
  );
}

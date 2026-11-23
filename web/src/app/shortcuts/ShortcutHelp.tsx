/** Dialog „Tastenkürzel“: Tabelle aller Kürzel und Hinweis auf die Einstellung. */
import { Link } from '../router';
import { Modal } from '../ui/Modal';
import { shortcutRows } from './commands';
import { useSingleKeyShortcuts } from './prefs';

const kbd = 'rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-xs';

export function ShortcutHelp({ onClose }: { onClose: () => void }) {
  const [enabled] = useSingleKeyShortcuts();
  const rows = shortcutRows();
  return (
    <Modal title="Tastenkürzel" onClose={onClose}>
      {enabled ? null : (
        <p role="status" className="mb-3 rounded-lg border border-line bg-bg p-3 text-sm">
          Die Einzeltasten-Kürzel sind ausgeschaltet. Es gelten nur noch Tastenkombinationen mit Strg bzw. ⌘.
        </p>
      )}
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Tastenkürzel und ihre Wirkung</caption>
        <thead>
          <tr className="border-b border-line text-muted">
            <th scope="col" className="py-1 pr-3 font-medium">
              Taste
            </th>
            <th scope="col" className="py-1 font-medium">
              Wirkung
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.keys.join('+') + row.effect} className="border-b border-line last:border-b-0">
              <td className="whitespace-nowrap py-2 pr-3 align-top">
                {row.keys.map((k, i) => (
                  <span key={k + i}>
                    {i > 0 ? <span className="text-muted"> dann </span> : null}
                    <kbd className={kbd}>{k}</kbd>
                  </span>
                ))}
                {row.alt ? (
                  <>
                    <span className="text-muted"> oder </span>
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
        Kürzel greifen nicht, solange du in einem Textfeld schreibst oder ein Dialog offen ist. Die Einzeltasten-Kürzel lassen sich in den{' '}
        <Link to="/settings" className="text-accent underline" onClick={onClose}>
          Einstellungen unter „Tastatur“
        </Link>{' '}
        ausschalten.
      </p>
    </Modal>
  );
}

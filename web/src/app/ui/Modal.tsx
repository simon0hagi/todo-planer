/**
 * Modale Fläche mit Fokusfalle, Escape zum Schließen und Rückgabe des Fokus.
 * - `panel`: breit als Seitenfenster rechts, schmal als Blatt von unten (fast ganze Höhe).
 * - `dialog`: mittig, für Rückfragen und kleine Formulare.
 */
import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useT } from '../i18n';
import { isSaveShortcut } from '../shortcuts/rules';
import { Icon } from './Icon';
import { iconBtn } from './styles';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface ModalProps {
  title: string;
  onClose: () => void;
  variant?: 'panel' | 'dialog';
  children: ReactNode;
  footer?: ReactNode;
  /** Element, das beim Öffnen den Fokus bekommt; sonst das erste fokussierbare. */
  initialFocus?: RefObject<HTMLElement | null>;
  /** `Strg/⌘+Enter` aus jedem Feld des Dialogs (W12): speichert bzw. legt an. */
  onSubmitShortcut?: () => void;
}

export function Modal({ title, onClose, variant = 'dialog', children, footer, initialFocus, onSubmitShortcut }: ModalProps) {
  const titleId = useId();
  const t = useT();
  const boxRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const onSubmitRef = useRef(onSubmitShortcut);
  useEffect(() => {
    onCloseRef.current = onClose;
    onSubmitRef.current = onSubmitShortcut;
  });

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const box = boxRef.current;
    const target = initialFocus?.current ?? box?.querySelector<HTMLElement>(FOCUSABLE) ?? box;
    target?.focus();
    return () => {
      if (previous && document.contains(previous)) previous.focus();
    };
    // Nur beim Öffnen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onCloseRef.current();
      return;
    }
    if (onSubmitRef.current && isSaveShortcut(e.nativeEvent)) {
      e.preventDefault();
      e.stopPropagation();
      onSubmitRef.current();
      return;
    }
    if (e.key !== 'Tab' || !boxRef.current) return;
    const items = [...boxRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    if (items.length === 0) return;
    const first = items[0] as HTMLElement;
    const last = items[items.length - 1] as HTMLElement;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const boxClass =
    variant === 'panel'
      ? 'fixed inset-x-0 bottom-0 flex max-h-[94dvh] flex-col rounded-t-2xl bg-surface-raised shadow-xl wide:inset-y-0 wide:left-auto wide:right-0 wide:max-h-none wide:w-[460px] wide:rounded-none wide:border-l wide:border-line'
      : 'fixed left-1/2 top-1/2 flex max-h-[90dvh] w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col rounded-2xl bg-surface-raised shadow-xl';

  return createPortal(
    <div className="fixed inset-0 z-40" onKeyDown={onKeyDown}>
      <div className="absolute inset-0 bg-scrim" aria-hidden="true" onClick={() => onCloseRef.current()} />
      <div
        ref={boxRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`${boxClass} z-10 outline-none`}
      >
        <div className="flex items-center gap-2 border-b border-line px-4 py-2">
          <h2 id={titleId} className="flex-1 text-lg font-semibold">
            {title}
          </h2>
          <button type="button" className={iconBtn} aria-label={t.common.close} onClick={() => onCloseRef.current()}>
            <Icon name="close" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-4">{children}</div>
        {footer ? <div className="flex flex-wrap justify-end gap-2 border-t border-line px-4 py-3">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}

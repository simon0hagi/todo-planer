/**
 * Aufklappmenü an einem Element im Raster. Anders als `app/ui/Menu` liegt es in einem Portal mit
 * fester Lage, damit es nicht vom scrollenden Raster abgeschnitten wird. Bedienung wie dort
 * (WAI-ARIA „Menu“): Pfeiltasten, Pos1/Ende, Escape (Fokus zurück), Tab und Klick daneben schließen.
 */
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import type { MenuItem } from '../../app/ui/Menu';
import { Icon } from '../../app/ui/Icon';

const MARGIN = 8;

export function FloatingMenu({
  label,
  items,
  anchor,
  onClose,
}: {
  label: string;
  items: MenuItem[];
  /** Element, an dem das Menü hängt und das danach den Fokus zurückbekommt. */
  anchor: HTMLElement;
  onClose: () => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const a = anchor.getBoundingClientRect();
    const w = list.offsetWidth;
    const h = list.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let top = a.bottom + 4;
    if (top + h > vh - MARGIN && a.top - 4 - h >= MARGIN) top = a.top - 4 - h;
    const left = Math.max(MARGIN, Math.min(a.left, vw - w - MARGIN));
    setPos({ left, top: Math.max(MARGIN, Math.min(top, vh - h - MARGIN)) });
  }, [anchor]);

  // Erst fokussieren, wenn das Menü sichtbar ist (unsichtbare Elemente nehmen keinen Fokus an).
  const placed = pos !== null;
  useLayoutEffect(() => {
    if (placed) listRef.current?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')?.focus();
  }, [placed]);

  useLayoutEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (listRef.current && !listRef.current.contains(e.target as Node) && !anchor.contains(e.target as Node)) onClose();
    };
    const onResize = () => onClose();
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('resize', onResize);
    };
  }, [anchor, onClose]);

  const close = (refocus: boolean) => {
    onClose();
    if (refocus && document.contains(anchor)) anchor.focus();
  };

  const onKey = (e: KeyboardEvent) => {
    const entries = [...(listRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? [])];
    const index = entries.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close(true);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      entries[(index + 1) % entries.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      entries[(index - 1 + entries.length) % entries.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      entries[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      entries[entries.length - 1]?.focus();
    } else if (e.key === 'Tab') {
      e.preventDefault();
      close(true);
    }
  };

  return createPortal(
    <div
      ref={listRef}
      role="menu"
      aria-label={label}
      onKeyDown={onKey}
      style={{ left: pos?.left ?? 0, top: pos?.top ?? 0, visibility: pos ? 'visible' : 'hidden' }}
      className="fixed z-40 min-w-52 rounded-lg border border-line bg-surface-raised py-1 shadow-lg"
    >
      {items.map((item) => (
        <button
          key={item.label}
          type="button"
          role="menuitem"
          disabled={item.disabled}
          className={`flex min-h-10 w-full items-center gap-3 px-3 text-left text-sm hover:bg-bg disabled:opacity-50 ${item.danger ? 'text-danger' : 'text-text'}`}
          onClick={() => {
            close(true);
            item.onSelect();
          }}
        >
          {item.icon ? <Icon name={item.icon} size={18} /> : null}
          {item.label}
        </button>
      ))}
    </div>,
    document.body,
  );
}

/**
 * Umsortieren per Ziehen am Griff (Zeigerereignisse: Maus, Stift und Touch) und per Tastatur am
 * Griff (Pfeil hoch/runter). Ohne Bibliothek.
 *
 * Gebrauch: Container bekommt `containerRef`, jedes Element `data-reorder-id` und `style` aus
 * `itemStyle(id)`, der Griff `handleProps(id)`.
 *
 * Mit `levels` (AP27, W14) zählt auch die waagerechte Richtung: nach rechts gezogen wird die Aufgabe
 * Unteraufgabe der Aufgabe über der Einfügestelle, nach links wieder Hauptaufgabe.
 */
import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { INDENT_PX, type DragLevel } from './indent';

export interface DragLevels {
  /** Ebene beim Ziehen von `id` um `dx` px. */
  levelOf: (id: string, dx: number) => DragLevel;
  /** Ablegen auf anderer Ebene; `aboveId`: Element direkt über der Einfügestelle (ohne das gezogene). */
  onDrop: (id: string, level: Exclude<DragLevel, 'same'>, aboveId: string | null) => void;
}

interface DragState {
  id: string;
  pointerId: number;
  startY: number;
  startX: number;
  dy: number;
  level: DragLevel;
  from: number;
  to: number;
  tops: number[];
  heights: number[];
}

export function useDragReorder(
  ids: readonly string[],
  onMove: (id: string, toIndex: number) => void,
  enabled = true,
  levels: DragLevels | null = null,
) {
  const containerRef = useRef<HTMLUListElement>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const focusAfterMove = useRef<string | null>(null);

  useEffect(() => {
    const id = focusAfterMove.current;
    if (id === null) return;
    focusAfterMove.current = null;
    const handles = containerRef.current?.querySelectorAll<HTMLElement>('[data-reorder-handle]') ?? [];
    for (const h of handles) if (h.dataset.reorderHandle === id) h.focus();
  });

  const measure = useCallback(() => {
    const items = containerRef.current
      ? [...containerRef.current.querySelectorAll<HTMLElement>(':scope > [data-reorder-id]')]
      : [];
    return {
      tops: items.map((el) => el.getBoundingClientRect().top),
      heights: items.map((el) => el.getBoundingClientRect().height),
    };
  }, []);

  const handleProps = (id: string) => {
    const index = ids.indexOf(id);
    return {
      'data-reorder-handle': id,
      style: { touchAction: 'none' } as CSSProperties,
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        if (!enabled || (e.pointerType === 'mouse' && e.button !== 0)) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture?.(e.pointerId);
        const { tops, heights } = measure();
        setDrag({ id, pointerId: e.pointerId, startY: e.clientY, startX: e.clientX, dy: 0, level: 'same', from: index, to: index, tops, heights });
      },
      onPointerMove: (e: PointerEvent<HTMLElement>) => {
        setDrag((d) => {
          if (d === null || d.pointerId !== e.pointerId) return d;
          const dy = e.clientY - d.startY;
          const center = (d.tops[d.from] ?? 0) + (d.heights[d.from] ?? 0) / 2 + dy;
          let to = 0;
          for (let i = 0; i < d.tops.length; i++) {
            if (i === d.from) continue;
            if ((d.tops[i] ?? 0) + (d.heights[i] ?? 0) / 2 < center) to++;
          }
          let level = levels ? levels.levelOf(d.id, e.clientX - d.startX) : 'same';
          // Über der obersten Hauptaufgabe gibt es keine Einrückung.
          if (level === 'child' && to === 0) level = 'same';
          return { ...d, dy, to, level };
        });
      },
      onPointerUp: (e: PointerEvent<HTMLElement>) => {
        if (drag === null || drag.pointerId !== e.pointerId) return;
        const { id: movedId, from, to, level } = drag;
        setDrag(null);
        if (level !== 'same' && levels) {
          const rest = ids.filter((x) => x !== movedId);
          levels.onDrop(movedId, level, to > 0 ? (rest[to - 1] ?? null) : null);
        } else if (to !== from) onMove(movedId, to);
      },
      onPointerCancel: () => setDrag(null),
      onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
        if (!enabled) return;
        if (e.key === 'ArrowUp' && index > 0) {
          e.preventDefault();
          focusAfterMove.current = id;
          onMove(id, index - 1);
        } else if (e.key === 'ArrowDown' && index < ids.length - 1) {
          e.preventDefault();
          focusAfterMove.current = id;
          onMove(id, index + 1);
        }
      },
    };
  };

  const itemStyle = (id: string): CSSProperties | undefined => {
    if (drag === null) return undefined;
    const index = ids.indexOf(id);
    if (id === drag.id) {
      // Die Ebene springt sichtbar: eingerückt bzw. ausgerückt um eine Stufe (W14).
      const x = drag.level === 'child' ? INDENT_PX + 8 : drag.level === 'main' ? -(INDENT_PX + 8) : 0;
      return {
        transform: `translate(${x}px, ${drag.dy}px)`,
        position: 'relative',
        zIndex: 20,
        opacity: 0.9,
        ...(drag.level === 'same' ? {} : { boxShadow: 'inset 3px 0 0 var(--accent)' }),
      };
    }
    const h = drag.heights[drag.from] ?? 0;
    let shift = 0;
    if (drag.to > drag.from && index > drag.from && index <= drag.to) shift = -h;
    if (drag.to < drag.from && index >= drag.to && index < drag.from) shift = h;
    return shift ? { transform: `translateY(${shift}px)`, transition: 'transform 120ms ease' } : { transition: 'transform 120ms ease' };
  };

  return { containerRef, handleProps, itemStyle, draggingId: drag?.id ?? null, dragLevel: drag?.level ?? null };
}

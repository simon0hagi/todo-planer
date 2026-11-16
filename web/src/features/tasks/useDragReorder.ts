/**
 * Umsortieren per Ziehen am Griff (Zeigerereignisse: Maus, Stift und Touch) und per Tastatur am
 * Griff (Pfeil hoch/runter). Ohne Bibliothek.
 *
 * Gebrauch: Container bekommt `containerRef`, jedes Element `data-reorder-id` und `style` aus
 * `itemStyle(id)`, der Griff `handleProps(id)`.
 */
import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';

interface DragState {
  id: string;
  pointerId: number;
  startY: number;
  dy: number;
  from: number;
  to: number;
  tops: number[];
  heights: number[];
}

export function useDragReorder(ids: readonly string[], onMove: (id: string, toIndex: number) => void, enabled = true) {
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
        setDrag({ id, pointerId: e.pointerId, startY: e.clientY, dy: 0, from: index, to: index, tops, heights });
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
          return { ...d, dy, to };
        });
      },
      onPointerUp: (e: PointerEvent<HTMLElement>) => {
        if (drag === null || drag.pointerId !== e.pointerId) return;
        const { id: movedId, from, to } = drag;
        setDrag(null);
        if (to !== from) onMove(movedId, to);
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
      return { transform: `translateY(${drag.dy}px)`, position: 'relative', zIndex: 20, opacity: 0.9 };
    }
    const h = drag.heights[drag.from] ?? 0;
    let shift = 0;
    if (drag.to > drag.from && index > drag.from && index <= drag.to) shift = -h;
    if (drag.to < drag.from && index >= drag.to && index < drag.from) shift = h;
    return shift ? { transform: `translateY(${shift}px)`, transition: 'transform 120ms ease' } : { transition: 'transform 120ms ease' };
  };

  return { containerRef, handleProps, itemStyle, draggingId: drag?.id ?? null };
}

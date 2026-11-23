/**
 * Karten im Board ziehen (Zeigerereignisse: Maus, Stift, Touch), wie im Planer:
 * Maus und Stift ziehen, sobald sich der Zeiger 4 px bewegt hat (ein Klick bleibt ein Klick);
 * Touch hebt nach langem Drücken an, vorher scrollt der Finger. Am Rand scrollt das Board
 * waagerecht und die Seite senkrecht mit. Escape bricht ab.
 *
 * Gebrauch: Board-Element bekommt `boardRef`, jede Spalte `data-board-column` (Abschnitts-id,
 * leer = ohne Abschnitt), jede Karte `data-board-card` (Aufgaben-id) und `onPointerDown`.
 * Elemente mit `data-no-drag` (Erledigt-Kreis, Menü) starten kein Ziehen.
 */
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import type { Id } from '../../core';
import { targetAt, type CardTarget, type ColumnGeometry, type Rect } from './logic';

const MOUSE_SLOP = 4;
const TOUCH_SLOP = 8;
const LONG_PRESS_MS = 350;
const EDGE = 56;
const MAX_SPEED = 18;

export interface BoardDragView {
  taskId: Id;
  title: string;
  /** Linke obere Ecke der schwebenden Karte (Bildschirmkoordinaten). */
  x: number;
  y: number;
  width: number;
  target: CardTarget | null;
}

interface Press {
  taskId: Id;
  title: string;
  pointerId: number;
  touch: boolean;
  start: { x: number; y: number };
  client: { x: number; y: number };
  grab: { x: number; y: number };
  width: number;
  active: boolean;
  timer: ReturnType<typeof setTimeout> | null;
}

function rectOf(el: Element): Rect {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
}

export function measureBoard(board: HTMLElement): ColumnGeometry[] {
  return [...board.querySelectorAll<HTMLElement>('[data-board-column]')].map((col) => ({
    sectionId: col.dataset.boardColumn ? col.dataset.boardColumn : null,
    rect: rectOf(col),
    cards: [...col.querySelectorAll<HTMLElement>('[data-board-card]')].map((card) => ({
      id: card.dataset.boardCard ?? '',
      rect: rectOf(card),
    })),
  }));
}

/** Den Klick, den der Browser nach dem Loslassen auslöst, einmal schlucken (sonst öffnet sich der Editor). */
function swallowNextClick(): void {
  const stop = (e: MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
  };
  window.addEventListener('click', stop, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 0);
}

export function useBoardDrag({
  boardRef,
  enabled,
  onDrop,
}: {
  boardRef: RefObject<HTMLDivElement | null>;
  enabled: boolean;
  onDrop: (taskId: Id, target: CardTarget) => void;
}) {
  const [view, setView] = useState<BoardDragView | null>(null);
  const press = useRef<Press | null>(null);
  const detach = useRef<(() => void) | null>(null);
  const onDropRef = useRef(onDrop);
  useEffect(() => {
    onDropRef.current = onDrop;
  });

  const currentTarget = useCallback(
    (p: Press): CardTarget | null => {
      const board = boardRef.current;
      return board ? targetAt(measureBoard(board), p.client, p.taskId) : null;
    },
    [boardRef],
  );

  const publish = useCallback(() => {
    const p = press.current;
    if (!p || !p.active) return;
    setView({
      taskId: p.taskId,
      title: p.title,
      x: p.client.x - p.grab.x,
      y: p.client.y - p.grab.y,
      width: p.width,
      target: currentTarget(p),
    });
  }, [currentTarget]);

  const finish = useCallback(
    (drop: boolean) => {
      const p = press.current;
      press.current = null;
      detach.current?.();
      detach.current = null;
      if (p?.timer) clearTimeout(p.timer);
      if (!p || !p.active) return;
      document.body.style.userSelect = '';
      swallowNextClick();
      const target = drop ? currentTarget(p) : null;
      setView(null);
      if (target) onDropRef.current(p.taskId, target);
    },
    [currentTarget],
  );

  const activate = useCallback(() => {
    const p = press.current;
    if (!p || p.active) return;
    p.active = true;
    document.body.style.userSelect = 'none';
    if (p.touch) navigator.vibrate?.(20);
    publish();
  }, [publish]);

  // Am Rand mitscrollen, solange gezogen wird. Danach nach dem Neuzeichnen das Ziel neu messen
  // (die Spalte „Ohne Abschnitt“ kann gerade erst erschienen sein).
  const dragging = view !== null;
  useEffect(() => {
    if (!dragging || typeof requestAnimationFrame !== 'function') return;
    let frame = 0;
    const step = () => {
      const p = press.current;
      const board = boardRef.current;
      if (p && p.active && board) {
        const r = board.getBoundingClientRect();
        let moved = false;
        const x = p.client.x;
        const dx = x < r.left + EDGE ? -(r.left + EDGE - x) / EDGE : x > r.right - EDGE ? (x - (r.right - EDGE)) / EDGE : 0;
        if (dx !== 0) {
          const before = board.scrollLeft;
          board.scrollLeft = before + Math.max(-1, Math.min(1, dx)) * MAX_SPEED;
          moved ||= board.scrollLeft !== before;
        }
        const y = p.client.y;
        const h = window.innerHeight;
        const dy = y < EDGE ? -(EDGE - y) / EDGE : y > h - EDGE ? (y - (h - EDGE)) / EDGE : 0;
        if (dy !== 0) {
          const before = window.scrollY;
          window.scrollBy(0, Math.max(-1, Math.min(1, dy)) * MAX_SPEED);
          moved ||= window.scrollY !== before;
        }
        if (moved) publish();
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [dragging, boardRef, publish]);

  useEffect(() => {
    if (dragging) publish();
    // Nur beim Anheben: die Ablage-Spalte steht jetzt im Layout.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragging]);

  useEffect(() => () => finish(false), [finish]);

  const onCardPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLElement>, taskId: Id, title: string) => {
      if (!enabled) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if ((e.target as Element).closest('[data-no-drag]')) return;
      if (press.current) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const client = { x: e.clientX, y: e.clientY };
      const touch = e.pointerType === 'touch';
      const p: Press = {
        taskId,
        title,
        pointerId: e.pointerId,
        touch,
        start: client,
        client,
        grab: { x: client.x - rect.left, y: client.y - rect.top },
        width: rect.width,
        active: false,
        timer: null,
      };
      press.current = p;
      if (touch) p.timer = setTimeout(activate, LONG_PRESS_MS);

      const onMove = (ev: PointerEvent) => {
        if (ev.pointerId !== p.pointerId) return;
        p.client = { x: ev.clientX, y: ev.clientY };
        const dist = Math.hypot(p.client.x - p.start.x, p.client.y - p.start.y);
        if (!p.active) {
          if (p.touch) {
            // Vor dem langen Drücken bewegt: der Finger scrollt, kein Ziehen.
            if (dist > TOUCH_SLOP) finish(false);
            return;
          }
          if (dist >= MOUSE_SLOP) activate();
          return;
        }
        ev.preventDefault();
        publish();
      };
      const onUp = (ev: PointerEvent) => {
        if (ev.pointerId === p.pointerId) finish(true);
      };
      const onCancel = (ev: PointerEvent) => {
        if (ev.pointerId === p.pointerId) finish(false);
      };
      const onKey = (ev: KeyboardEvent) => {
        if (ev.key === 'Escape' && p.active) {
          ev.preventDefault();
          finish(false);
        }
      };
      // Angehoben: die Seite darf unter dem Finger nicht mehr scrollen.
      const onTouchMove = (ev: TouchEvent) => {
        if (p.active) ev.preventDefault();
      };
      // Langes Drücken öffnet sonst das Kontextmenü des Browsers.
      const onContext = (ev: Event) => {
        if (p.touch) ev.preventDefault();
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
      window.addEventListener('keydown', onKey);
      window.addEventListener('touchmove', onTouchMove, { passive: false });
      window.addEventListener('contextmenu', onContext);
      detach.current = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
        window.removeEventListener('keydown', onKey);
        window.removeEventListener('touchmove', onTouchMove);
        window.removeEventListener('contextmenu', onContext);
      };
    },
    [enabled, activate, finish, publish],
  );

  return { view, onCardPointerDown };
}

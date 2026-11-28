/**
 * Ziehen im Planer mit Zeigerereignissen (Maus, Stift, Touch) – wie PlannerDrag.kt:
 * - Aufgabe aus der Einplan-Liste ins Raster → neuer Block (Länge aus Aufgabe bzw. Einstellung),
 * - Block → verschieben (auch auf andere Tage), unterer Rand → Dauer (mind. 15 min).
 *
 * Maus und Stift ziehen, sobald sich der Zeiger 4 px bewegt hat; ein Klick ohne Bewegung bleibt
 * ein Klick (Menü bzw. Dialog). Touch hebt nach langem Drücken an (wie Android), vorher scrollt
 * der Finger das Raster bzw. die Liste. Der Griff am unteren Rand reagiert sofort.
 * Gerechnet wird in Koordinaten des Rasterinhalts; Scrollen während des Ziehens zählt dadurch
 * als Bewegung. Am oberen und unteren Rand scrollt das Raster mit. Escape bricht ab.
 */
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from 'react';
import type { Id } from '../../core/model';
import { clickCreateRange } from './logic/create';
import { dragTarget, dropAction, type DragSource, type Point } from './logic/drag';
import type { GridTarget, PlannerGeometry } from './logic/geometry';
import type { BlockUi, CandidateUi, PlannerState } from './logic/state';
import type { usePlannerActions } from './usePlannerActions';

const MOUSE_SLOP = 4;
const TOUCH_SLOP = 8;
const LONG_PRESS_MS = 350;
const EDGE_MAX = 56;
/** Erst wenn der Zeiger so weit im Raster war, scrollt es am Rand mit (wie EDGE_ARM_PX in PlannerDrag.kt). */
const EDGE_ARM = 48;

export interface PlannerDrag {
  onRowPointerDown?: ((e: ReactPointerEvent<HTMLElement>, candidate: CandidateUi) => void) | undefined;
  onBlockPointerDown?: ((e: ReactPointerEvent<HTMLElement>, block: BlockUi, part: 'body' | 'resize') => void) | undefined;
  /** Zeiger auf dem Rasterinhalt gedrückt (W20: auf freier Fläche einen Zeitraum ziehen). */
  onGridPointerDown?: ((e: ReactPointerEvent<HTMLElement>) => void) | undefined;
  draggedTaskId: Id | null;
  draggedBlockId: Id | null;
  target: GridTarget | null;
  /** Vorschau des gezogenen Zeitraums für eine neue Aufgabe (W20). */
  createTarget: GridTarget | null;
  floating: ReactNode;
}

/** Zeitraum für eine neue Aufgabe (W20): Tag der Ansicht und Minuten des Tages. */
export interface CreateRequest {
  dayIndex: number;
  startMin: number;
  endMin: number;
}

interface Press {
  source: DragSource;
  pointerId: number;
  touch: boolean;
  startClient: Point;
  startContent: Point;
  client: Point;
  active: boolean;
  /** Der Zeiger war schon einmal im Raster (erst dann scrollt es am Rand mit). */
  enteredGrid: boolean;
  timer: ReturnType<typeof setTimeout> | null;
}

interface View {
  source: DragSource;
  start: Point;
  now: Point;
  client: Point;
  overGrid: boolean;
}

function inside(r: DOMRect, p: Point): boolean {
  return p.x >= r.left && p.x < r.right && p.y >= r.top && p.y < r.bottom;
}

/** Den Klick, den der Browser nach dem Loslassen auslöst, einmal schlucken (sonst öffnet sich das Menü). */
function swallowNextClick(): void {
  const stop = (e: MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
  };
  window.addEventListener('click', stop, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 0);
}

export function usePlannerDrag({
  state,
  geometry,
  scrollRef,
  contentRef,
  actions,
  defaultBlockMin = 60,
  onCreate,
}: {
  state: PlannerState;
  geometry: PlannerGeometry;
  scrollRef: RefObject<HTMLDivElement | null>;
  contentRef: RefObject<HTMLDivElement | null>;
  actions: ReturnType<typeof usePlannerActions>;
  /** Länge bei einfachem Klick auf freie Fläche (W20). */
  defaultBlockMin?: number;
  /** Loslassen bzw. Klick auf freier Fläche (W20); fehlt er, legt die Fläche nichts an. */
  onCreate?: ((request: CreateRequest) => void) | undefined;
}): PlannerDrag {
  const [view, setView] = useState<View | null>(null);
  const press = useRef<Press | null>(null);
  const latest = useRef({ state, geometry, actions, defaultBlockMin, onCreate });
  useEffect(() => {
    latest.current = { state, geometry, actions, defaultBlockMin, onCreate };
  });
  const detach = useRef<(() => void) | null>(null);

  const toContent = useCallback(
    (client: Point): Point => {
      const r = contentRef.current?.getBoundingClientRect();
      return r ? { x: client.x - r.left, y: client.y - r.top } : client;
    },
    [contentRef],
  );

  const overGrid = useCallback(
    (client: Point): boolean => {
      const r = scrollRef.current?.getBoundingClientRect();
      return r !== undefined && inside(r, client);
    },
    [scrollRef],
  );

  const publish = useCallback(() => {
    const p = press.current;
    if (!p || !p.active) return;
    const over = overGrid(p.client);
    if (!p.enteredGrid) {
      const r = scrollRef.current?.getBoundingClientRect();
      if (r && p.client.x >= r.left + EDGE_ARM && p.client.x < r.right - EDGE_ARM && p.client.y >= r.top + EDGE_ARM && p.client.y < r.bottom - EDGE_ARM) {
        p.enteredGrid = true;
      }
    }
    setView({ source: p.source, start: p.startContent, now: toContent(p.client), client: p.client, overGrid: over });
  }, [overGrid, toContent, scrollRef]);

  const finish = useCallback(
    (drop: boolean) => {
      const p = press.current;
      press.current = null;
      detach.current?.();
      detach.current = null;
      if (p?.timer) clearTimeout(p.timer);
      setView(null);
      if (p && !p.active && drop && p.source.kind === 'create') {
        // W20: einfacher Klick auf freie Fläche – Länge `defaultBlockMin` ab der angeklickten Zeit.
        const { geometry: g, defaultBlockMin: length, onCreate: create } = latest.current;
        create?.({ dayIndex: p.source.dayIndex, ...clickCreateRange(g.yToMinute(p.startContent.y), length) });
        return;
      }
      if (!p || !p.active) return;
      document.body.style.userSelect = '';
      swallowNextClick();
      if (!drop) return;
      const { state: s, geometry: g, actions: a, onCreate: create } = latest.current;
      const target = dragTarget(p.source, g, p.startContent, toContent(p.client), overGrid(p.client));
      const action = dropAction(p.source, target, s.days.length);
      if (!action) return;
      if (action.kind === 'create') {
        create?.({ dayIndex: action.dayIndex, startMin: action.startMin, endMin: action.endMin });
      } else if (action.kind === 'schedule') {
        const day = s.days[action.dayIndex];
        if (day) void a.dropTask(action.taskId, day, action.startMin);
      } else if (action.kind === 'moveBy') {
        void a.moveBlockBy(action.blockId, action.dayDelta, action.minuteDelta);
      } else {
        const day = s.days[action.dayIndex];
        if (day) void a.resizeBlock(action.blockId, day, action.endMin);
      }
    },
    [overGrid, toContent],
  );

  const activate = useCallback(() => {
    const p = press.current;
    if (!p || p.active) return;
    p.active = true;
    p.enteredGrid = p.source.kind !== 'newTask';
    // Beim Ziehen mit der Maus keinen Text markieren.
    document.body.style.userSelect = 'none';
    publish();
  }, [publish]);

  // Am Rand mitscrollen, solange gezogen wird.
  const dragging = view !== null;
  useEffect(() => {
    if (!dragging || typeof requestAnimationFrame !== 'function') return;
    let frame = 0;
    const step = () => {
      const p = press.current;
      const el = scrollRef.current;
      if (p && p.active && p.enteredGrid && el) {
        const r = el.getBoundingClientRect();
        const edge = Math.min(EDGE_MAX, r.height / 6);
        const y = p.client.y;
        if (y >= r.top && y <= r.bottom && edge > 0) {
          const speed = y < r.top + edge ? -(r.top + edge - y) / edge : y > r.bottom - edge ? (y - (r.bottom - edge)) / edge : 0;
          if (speed !== 0) {
            const before = el.scrollTop;
            el.scrollTop = before + speed * edge * 0.25;
            if (el.scrollTop !== before) publish();
          }
        }
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [dragging, scrollRef, publish]);

  const begin = useCallback(
    (e: ReactPointerEvent<HTMLElement>, source: DragSource, immediate: boolean) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (press.current) return;
      const client = { x: e.clientX, y: e.clientY };
      const touch = e.pointerType === 'touch';
      const p: Press = {
        source,
        pointerId: e.pointerId,
        touch,
        startClient: client,
        startContent: toContent(client),
        client,
        active: false,
        enteredGrid: false,
        timer: null,
      };
      press.current = p;
      if (touch && !immediate) p.timer = setTimeout(() => activate(), LONG_PRESS_MS);
      if (immediate) e.preventDefault();

      const onMove = (ev: PointerEvent) => {
        if (ev.pointerId !== p.pointerId) return;
        p.client = { x: ev.clientX, y: ev.clientY };
        const moved = Math.hypot(p.client.x - p.startClient.x, p.client.y - p.startClient.y);
        if (!p.active) {
          if (p.touch && !immediate) {
            // Vor dem langen Drücken bewegt: der Finger scrollt, kein Ziehen.
            if (moved > TOUCH_SLOP) finish(false);
            return;
          }
          if (moved >= (immediate ? 1 : MOUSE_SLOP)) activate();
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
        // Anlegen (W20): `Esc` bricht auch vor der ersten Bewegung ab, sonst würde Loslassen ein Klick.
        if (ev.key === 'Escape' && (p.active || p.source.kind === 'create')) {
          ev.preventDefault();
          finish(false);
        }
      };
      // Angehoben: das Raster darf unter dem Finger nicht mehr scrollen.
      const onTouchMove = (ev: TouchEvent) => {
        if (p.active) ev.preventDefault();
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
      window.addEventListener('keydown', onKey);
      window.addEventListener('touchmove', onTouchMove, { passive: false });
      detach.current = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
        window.removeEventListener('keydown', onKey);
        window.removeEventListener('touchmove', onTouchMove);
      };
    },
    [activate, finish, publish, toContent],
  );

  useEffect(() => () => finish(false), [finish]);

  const onRowPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLElement>, candidate: CandidateUi) => begin(e, { kind: 'newTask', candidate }, false),
    [begin],
  );
  const onBlockPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLElement>, block: BlockUi, part: 'body' | 'resize') =>
      begin(e, part === 'resize' ? { kind: 'resize', block } : { kind: 'move', block }, part === 'resize'),
    [begin],
  );

  /**
   * W20: Nur Maus und Stift auf freier Fläche einer Tagesspalte (nicht auf einem Block, seinem Griff
   * oder einer anderen Schaltfläche, nicht in der Zeitspalte). Touch legt nichts an, Wischen scrollt.
   */
  const onGridPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (!latest.current.onCreate || e.pointerType === 'touch') return;
      if (!(e.target instanceof Element) || e.target.closest('button, [data-block-id], [data-resize-handle], a, input, select')) return;
      const g = latest.current.geometry;
      const at = toContent({ x: e.clientX, y: e.clientY });
      if (at.x < g.gutter || at.x >= g.contentWidth) return;
      begin(e, { kind: 'create', dayIndex: g.dayIndexAt(at.x) }, false);
    },
    [begin, toContent],
  );

  const target = view ? dragTarget(view.source, geometry, view.start, view.now, view.overGrid) : null;
  const lifted = view?.source.kind === 'newTask' ? view.source.candidate : null;
  const creating = view?.source.kind === 'create';

  return {
    onRowPointerDown,
    onBlockPointerDown,
    onGridPointerDown,
    draggedTaskId: lifted?.taskId ?? null,
    draggedBlockId: view && (view.source.kind === 'move' || view.source.kind === 'resize') ? view.source.block.blockId : null,
    target: creating ? null : target,
    createTarget: creating ? target : null,
    // Angehobene Aufgabe folgt dem Zeiger, solange sie noch nicht über dem Raster ist.
    floating:
      lifted && view && !view.overGrid ? (
        <div
          aria-hidden="true"
          data-testid="drag-chip"
          className="pointer-events-none fixed z-50 max-w-56 truncate rounded-lg border border-line bg-surface-raised px-3 py-2 text-sm text-text shadow-lg"
          style={{ left: view.client.x - 24, top: view.client.y - 44 }}
        >
          {lifted.title}
        </div>
      ) : null,
  };
}

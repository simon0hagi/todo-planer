/**
 * Tagesköpfe und Zeitraster (wie PlannerGrid.kt): Stundenlinien, Blöcke, Deadline-Linien,
 * Jetzt-Linie und die Vorschau beim Ziehen. Lage und Größe kommen aus `PlannerGeometry`.
 */
import { useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from 'react';
import type { DayLoad } from '../../core/dayload';
import type { Id } from '../../core/model';
import { FolderIcon, Icon } from '../../app/ui/Icon';
import { Menu, type MenuItem } from '../../app/ui/Menu';
import { useLanguage, useT } from '../../app/i18n';
import { colorVar } from '../tasks/taskIndex';
import { FloatingMenu } from './FloatingMenu';
import {
  formatFullDate,
  formatLoad,
  formatLoadSpoken,
  formatMinute,
  formatMinuteRange,
  formatOrigin,
  formatOriginSpoken,
  formatWeekdayShort,
} from './format';
import { PlannerGeometry, rectHeight, rectWidth, type GridRect, type GridTarget } from './logic/geometry';
import { splitOptions } from './logic/planner';
import type { BlockUi, DeadlineUi, PlannerState } from './logic/state';

export const HOUR_HEIGHT = 64;
export const GUTTER = 48;
const MIN_BLOCK_HEIGHT = 16;
const HANDLE_HEIGHT = 12;
const BLOCK_GAP = 2;
/** W25: check-off circle in a block: 14 px, touch target 24 px (UI-GUIDE “Requirements for AP32”). */
const CHECK_SIZE = 14;
const CHECK_TARGET = 24;
/** Narrower blocks keep the whole width for the title; the circle is dropped there (menu remains). */
const CHECK_MIN_WIDTH = 72;
/** Breite, wenn (noch) nicht gemessen werden kann, z. B. in Tests. */
const FALLBACK_WIDTH = 720;

export interface GridCallbacks {
  onOpenTask: (taskId: Id) => void;
  onToggleComplete: (taskId: Id) => void;
  onMoveBlock: (blockId: Id) => void;
  onRemoveBlock: (blockId: Id) => void;
  /** „Aufteilen …“ (AP27, W10); fehlt der Eintrag, kann der Block nicht geteilt werden. */
  onSplitBlock?: ((blockId: Id) => void) | undefined;
  /** W25: check off or reopen a single block; without it there is no circle and no menu entry. */
  onToggleBlockDone?: ((blockId: Id) => void) | undefined;
}

/** Was das Raster für das Ziehen nach außen gibt bzw. braucht (Schritt 4). */
export interface GridDragProps {
  /** Zeiger auf einem Block (Körper oder unterer Rand) gedrückt. */
  onBlockPointerDown?: ((e: ReactPointerEvent<HTMLElement>, block: BlockUi, part: 'body' | 'resize') => void) | undefined;
  /** Gerade gezogener Block (wird blass gezeigt). */
  draggedBlockId?: Id | null;
  /** Vorschau, wohin das Gezogene fällt. */
  target?: GridTarget | null;
  /** Zeiger auf dem Rasterinhalt gedrückt (W20: Zeitraum für eine neue Aufgabe ziehen). */
  onGridPointerDown?: ((e: ReactPointerEvent<HTMLElement>) => void) | undefined;
  /** Zeitraum einer neuen Aufgabe: beim Ziehen und solange ihr Editor offen ist (W20). */
  createTarget?: GridTarget | null;
}

function priorityVar(p: number): string {
  return `var(--prio-${p})`;
}

function at(r: GridRect): CSSProperties {
  return { left: r.left, top: r.top, width: Math.max(rectWidth(r), 0), height: Math.max(rectHeight(r), 0) };
}

/** Breite des Rasters (ohne Scrollleiste) beobachten. */
function useWidth(ref: RefObject<HTMLElement | null>): { width: number; scrollbar: number } {
  const [size, setSize] = useState({ width: 0, scrollbar: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setSize({ width: el.clientWidth, scrollbar: Math.max(el.offsetWidth - el.clientWidth, 0) });
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

export function makeGeometry(state: PlannerState, width: number): PlannerGeometry {
  const w = width > 0 ? width : FALLBACK_WIDTH;
  return new PlannerGeometry({
    startHour: state.startHour,
    hourHeight: HOUR_HEIGHT,
    gutter: GUTTER,
    dayWidth: (w - GUTTER) / state.days.length,
    dayCount: state.days.length,
    minBlockHeight: MIN_BLOCK_HEIGHT,
    handleHeight: HANDLE_HEIGHT,
    gap: BLOCK_GAP,
  });
}

// ---------------------------------------------------------------------------
// Tagesköpfe
// ---------------------------------------------------------------------------

export function DayHeader({ state, scrollbar, onOpenTask }: { state: PlannerState; scrollbar: number; onOpenTask: (id: Id) => void }) {
  const t = useT();
  const lang = useLanguage();
  return (
    <div className="flex border-b border-line bg-surface" style={{ paddingRight: scrollbar }}>
      <div style={{ width: GUTTER }} className="shrink-0" aria-hidden="true" />
      {state.days.map((day, i) => {
        const isToday = day === state.today;
        const deadlines = state.dayDeadlines[i] ?? [];
        return (
          <div key={day} className="flex min-w-0 flex-1 flex-col items-center py-1">
            <h3 className="flex items-center gap-1 text-sm">
              <span className="sr-only">
                {formatFullDate(day, lang)}
                {isToday ? t.planner.todaySuffix : ''}
              </span>
              <span aria-hidden="true" className={isToday ? 'text-accent' : 'text-muted'}>
                {formatWeekdayShort(day, lang)}
              </span>
              <span
                aria-hidden="true"
                className={`inline-flex size-7 items-center justify-center rounded-full font-semibold ${isToday ? 'bg-accent text-on-accent' : 'text-text'}`}
              >
                {Number(day.slice(8, 10))}
              </span>
            </h3>
            <DayLoadLine load={state.dayLoads[i]} />
            {deadlines.length > 0 ? (
              <DayDeadlines deadlines={deadlines} showTitle={state.mode !== 'week'} onOpenTask={onOpenTask} />
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

/** Summe/Kapazität des Tages; überbucht: Warnfarbe, Symbol und Text (nicht nur Farbe). */
function DayLoadLine({ load }: { load: DayLoad | undefined }) {
  const t = useT();
  if (!load) return null;
  const { plannedMin, capacityMin, over } = load;
  // Umbruch nur an „ / “ (schmale Wochenspalten), nie mitten in einer Dauer.
  const visible = (
    <>
      <span className="whitespace-nowrap">{formatLoad(plannedMin)}</span>
      {capacityMin > 0 ? (
        <>
          {' / '}
          <span className="whitespace-nowrap">{formatLoad(capacityMin)}</span>
        </>
      ) : null}
    </>
  );
  const spoken =
    capacityMin > 0
      ? t.planner.loadOf(formatLoadSpoken(plannedMin), formatLoadSpoken(capacityMin))
      : t.planner.load(formatLoadSpoken(plannedMin));
  if (!over) {
    return (
      <p data-testid="day-load" className="px-0.5 text-center text-[11px] leading-4 text-muted">
        <span className="sr-only">{spoken}</span>
        <span aria-hidden="true" className="text-center">{visible}</span>
      </p>
    );
  }
  const overBy = formatLoadSpoken(plannedMin - capacityMin);
  return (
    <p data-testid="day-load" data-over="true" className="flex flex-wrap items-center justify-center gap-x-1 px-0.5 text-[11px] font-semibold leading-4 text-danger">
      <span className="sr-only">{t.planner.overbooked(spoken, overBy)}</span>
      <span aria-hidden="true" className="text-center">
        <Icon name="alert" size={14} className="mr-0.5 inline align-text-bottom" />
        {visible}
      </span>
      <span aria-hidden="true" className="whitespace-nowrap">{`+${formatLoad(plannedMin - capacityMin)}`}</span>
    </p>
  );
}

function DayDeadlines({ deadlines, showTitle, onOpenTask }: { deadlines: DeadlineUi[]; showTitle: boolean; onOpenTask: (id: Id) => void }) {
  const t = useT();
  const top = Math.min(...deadlines.map((d) => d.priority));
  const label = t.planner.deadlinesWithoutTime(deadlines.length, deadlines.map((d) => d.title).join(', '));
  const content: ReactNode = (
    <>
      <span className="inline-flex shrink-0" style={{ color: priorityVar(top) }}>
        <Icon name="flag" size={16} />
      </span>
      <span className="min-w-0 truncate">{showTitle && deadlines.length === 1 ? deadlines[0]?.title : deadlines.length}</span>
    </>
  );
  const cls = 'inline-flex min-h-8 max-w-full items-center gap-1 rounded-lg px-1 text-sm text-text hover:bg-bg';
  const first = deadlines[0];
  if (deadlines.length === 1 && first) {
    return (
      <button type="button" className={cls} aria-label={label} title={first.title} onClick={() => onOpenTask(first.taskId)}>
        {content}
      </button>
    );
  }
  const items: MenuItem[] = deadlines.map((d) => ({ label: d.title, icon: 'flag', onSelect: () => onOpenTask(d.taskId) }));
  return (
    <div className="max-w-full">
      <Menu label={label} items={items} buttonClassName={cls}>
        {content}
      </Menu>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Raster
// ---------------------------------------------------------------------------

export interface PlannerGridProps extends GridDragProps {
  state: PlannerState;
  callbacks: GridCallbacks;
  /** Ändert sich der Wert, wird (erneut) zur aktuellen Uhrzeit gescrollt. */
  scrollToNow: number;
  scrollRef: RefObject<HTMLDivElement | null>;
  contentRef: RefObject<HTMLDivElement | null>;
  /** Gemessene Breite des Rasters an den Aufrufer melden (für die Geometrie beim Ziehen). */
  geometry: PlannerGeometry;
  scrollbar: number;
}

/** Misst Breite und Scrollleiste des Rasters; liefert die Geometrie für Anzeige und Ziehen. */
export function useGridGeometry(state: PlannerState, scrollRef: RefObject<HTMLDivElement | null>) {
  const { width, scrollbar } = useWidth(scrollRef);
  return { geometry: makeGeometry(state, width), scrollbar };
}

export function PlannerGrid({
  state,
  callbacks,
  scrollToNow,
  scrollRef,
  contentRef,
  geometry,
  onBlockPointerDown,
  draggedBlockId,
  target,
  onGridPointerDown,
  createTarget,
}: PlannerGridProps) {
  const g = geometry;
  const t = useT();

  // Beim Öffnen (und bei „Heute“) zur aktuellen Uhrzeit scrollen: „jetzt“ im oberen Drittel.
  // Ändert sich die erste Rasterstunde, bleibt dieselbe Uhrzeit im Blick (kein Springen).
  const scrolledFor = useRef<number | null>(null);
  const shownStartHour = useRef(g.startHour);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (scrolledFor.current !== scrollToNow) {
      scrolledFor.current = scrollToNow;
      shownStartHour.current = g.startHour;
      el.scrollTop = Math.max(Math.round(g.minuteToY(state.nowMinute) - el.clientHeight / 3), 0);
    } else if (shownStartHour.current !== g.startHour) {
      const shift = (shownStartHour.current - g.startHour) * g.hourHeight;
      shownStartHour.current = g.startHour;
      el.scrollTop = Math.max(Math.round(el.scrollTop + shift), 0);
    }
  }, [scrollToNow, g, state.nowMinute, scrollRef]);

  const hours: number[] = [];
  for (let h = state.startHour; h <= 23; h++) hours.push(h);
  const todayIndex = state.todayIndex;

  return (
    <div ref={scrollRef} className="relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden" role="region" aria-label={t.planner.timeGrid} tabIndex={-1}>
      <div ref={contentRef} className="relative" style={{ height: g.contentHeight }} onPointerDown={onGridPointerDown}>
        {todayIndex !== null ? (
          <div
            aria-hidden="true"
            className="absolute inset-y-0"
            style={{ left: g.dayLeft(todayIndex), width: g.dayWidth, backgroundColor: 'color-mix(in srgb, var(--accent) 5%, transparent)' }}
          />
        ) : null}
        {hours.map((h) => (
          <div key={h} aria-hidden="true">
            <div className="absolute right-0 border-t border-line" style={{ left: g.gutter, top: g.minuteToY(h * 60) }} />
            <div
              className="absolute right-0 border-t border-line opacity-45"
              style={{ left: g.gutter, top: g.minuteToY(h * 60 + 30) }}
            />
            <div className="absolute pr-1.5 pt-0.5 text-right text-xs text-muted" style={{ left: 0, top: g.minuteToY(h * 60), width: g.gutter }}>
              {formatMinute(h * 60)}
            </div>
          </div>
        ))}
        {Array.from({ length: state.days.length + 1 }, (_, i) => (
          <div key={`v${i}`} aria-hidden="true" className="absolute inset-y-0 border-l border-line" style={{ left: g.dayLeft(i) }} />
        ))}

        {state.blocks.map((b) => (
          <PlannerBlock
            key={b.key}
            block={b}
            rect={g.segmentRect(b.segment)}
            handle={g.handleZone(g.segmentRect(b.segment))}
            dimmed={b.blockId === draggedBlockId}
            callbacks={callbacks}
            onPointerDown={onBlockPointerDown}
          />
        ))}

        {state.timedDeadlines.map((d) => (
          <DeadlineLine key={`d-${d.taskId}`} deadline={d} geometry={g} onOpenTask={callbacks.onOpenTask} />
        ))}

        {todayIndex !== null && state.nowMinute >= state.startHour * 60 ? <NowLine rect={g.rect(todayIndex, state.nowMinute, state.nowMinute)} /> : null}

        {target && target.dayIndex >= 0 && target.dayIndex < state.days.length ? (
          <div
            aria-hidden="true"
            data-testid="drag-ghost"
            className="pointer-events-none absolute overflow-hidden rounded-md border-2 border-accent px-1.5 text-xs font-semibold text-text"
            style={{ ...at(g.rect(target.dayIndex, target.startMin, target.endMin)), backgroundColor: 'color-mix(in srgb, var(--accent) 22%, transparent)' }}
          >
            {formatMinuteRange(target.startMin, target.endMin)}
          </div>
        ) : null}

        {createTarget && createTarget.dayIndex >= 0 && createTarget.dayIndex < state.days.length ? (
          <div
            aria-hidden="true"
            data-testid="create-preview"
            className="pointer-events-none absolute overflow-hidden rounded-md border-2 border-dashed border-accent px-1.5 text-xs font-semibold text-text"
            style={{
              ...at(g.rect(createTarget.dayIndex, createTarget.startMin, createTarget.endMin)),
              backgroundColor: 'color-mix(in srgb, var(--accent) 12%, transparent)',
            }}
          >
            {formatMinuteRange(createTarget.startMin, createTarget.endMin)}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function PlannerBlock({
  block,
  rect,
  handle,
  dimmed,
  callbacks,
  onPointerDown,
}: {
  block: BlockUi;
  rect: GridRect;
  handle: number;
  dimmed: boolean;
  callbacks: GridCallbacks;
  onPointerDown: GridDragProps['onBlockPointerDown'];
}) {
  const [menuFor, setMenuFor] = useState<HTMLElement | null>(null);
  const t = useT();
  const lang = useLanguage();
  const s = block.segment;
  const height = rectHeight(rect);
  const width = rectWidth(rect);
  const narrow = width < 100;
  const color = priorityVar(block.priority);
  // W25: blocks of completed tasks stay as before (no circle, no menu entry).
  const canCheckOff = !block.completed && callbacks.onToggleBlockDone !== undefined;
  // The circle's touch target (24 px) must fit inside the block and leave room for the title (narrow
  // overlapping columns); otherwise only the menu remains.
  const showCircle = canCheckOff && block.primary && height >= CHECK_TARGET && width >= CHECK_MIN_WIDTH;
  // Short blocks drop the origin line first, then the time line; the title always stays (W27).
  const showTime = height >= 40;
  const showOrigin = height >= 56;
  // Order for screen readers: title, time, origin, „, abgehakt“ (W27, W25).
  const description = [
    block.title,
    t.planner.priority(block.priority),
    t.planner.blockRange(formatMinute(s.startMin), formatMinute(s.endMin)) +
      formatOriginSpoken(block.origin, lang) +
      (block.done ? t.planner.checkedOffSuffix : ''),
    block.completed ? t.planner.completed : null,
  ]
    .filter(Boolean)
    .join('. ');
  const faded = dimmed ? 0.35 : block.completed || block.done ? 0.5 : 1;

  const items: MenuItem[] = [
    ...(canCheckOff
      ? [{ label: block.done ? t.planner.reopenBlock : t.planner.checkOffBlock, icon: 'check' as const, onSelect: () => callbacks.onToggleBlockDone?.(block.blockId) }]
      : []),
    { label: t.planner.openTask, onSelect: () => callbacks.onOpenTask(block.taskId) },
    { label: block.completed ? t.planner.reopen : t.planner.complete, icon: 'check', onSelect: () => callbacks.onToggleComplete(block.taskId) },
    { label: t.planner.move, icon: 'clock', onSelect: () => callbacks.onMoveBlock(block.blockId) },
    ...(callbacks.onSplitBlock && splitOptions(block.blockDurationMin).length > 0
      ? [{ label: t.planner.split, icon: 'split' as const, onSelect: () => callbacks.onSplitBlock?.(block.blockId) }]
      : []),
    { label: t.planner.removeBlock, icon: 'trash', danger: true, onSelect: () => callbacks.onRemoveBlock(block.blockId) },
  ];

  return (
    <>
      {showCircle ? (
        // W25: a separate button before the block (tab order), on the left of the header row; pressing it
        // neither starts a drag nor opens the menu.
        <button
          type="button"
          role="switch"
          aria-checked={block.done}
          aria-label={t.planner.checkOffBlock}
          title={t.planner.checkOffBlockOf(block.title)}
          data-block-check={block.blockId}
          className="group/check absolute z-[1] flex items-center justify-center rounded-full"
          style={{ left: rect.left + 4, top: rect.top, width: CHECK_TARGET, height: CHECK_TARGET, opacity: faded }}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            callbacks.onToggleBlockDone?.(block.blockId);
          }}
        >
          <span
            aria-hidden="true"
            data-block-check-ring=""
            className="inline-flex items-center justify-center rounded-full border-2"
            style={{
              width: CHECK_SIZE,
              height: CHECK_SIZE,
              borderColor: color,
              backgroundColor: block.done ? color : `color-mix(in srgb, ${color} 15%, transparent)`,
              color: block.done ? 'var(--surface)' : color,
            }}
          >
            <Icon name="check" size={10} className={block.done ? '' : 'opacity-0 group-hover/check:opacity-100'} />
          </span>
        </button>
      ) : null}
      <button
        type="button"
        data-block-id={block.blockId}
        data-block-done={block.done ? 'true' : undefined}
        aria-label={description}
        aria-haspopup="menu"
        aria-expanded={menuFor !== null}
        className="absolute flex cursor-grab overflow-hidden rounded-md text-left text-text active:cursor-grabbing"
        style={{
          ...at(rect),
          opacity: faded,
          backgroundColor: `color-mix(in srgb, ${color} 18%, var(--surface))`,
          touchAction: 'pan-y',
        }}
        onClick={(e) => setMenuFor(e.currentTarget)}
        onPointerDown={onPointerDown ? (e) => onPointerDown(e, block, 'body') : undefined}
      >
        <span aria-hidden="true" className="h-full w-1 shrink-0" style={{ backgroundColor: color }} />
        <span aria-hidden="true" className={`min-w-0 flex-1 pl-1 pr-0.5 ${height >= 24 ? 'pt-0.5' : ''}`}>
          <span
            data-block-title=""
            // `line-clamp-2` brings its own display (-webkit-box); a `block` next to it would cancel the clamp.
            className={`break-words text-xs font-medium leading-[15px] ${height >= 64 ? 'line-clamp-2' : 'block truncate'} ${block.completed || block.done ? 'line-through' : ''}`}
            style={showCircle ? { marginLeft: CHECK_TARGET - 4 } : undefined}
          >
            {block.title}
          </span>
          {showTime ? (
            <span className="block overflow-hidden whitespace-nowrap text-[11px] leading-[14px] text-text">
              {narrow ? formatMinute(s.startMin) : formatMinuteRange(s.startMin, s.endMin)}
            </span>
          ) : null}
          {showOrigin ? (
            <span data-block-origin="" className="flex min-w-0 items-center gap-1 whitespace-nowrap text-[11px] leading-[14px] text-muted">
              {block.origin.kind === 'inbox' ? (
                <Icon name="inbox" size={14} className="shrink-0" />
              ) : (
                <FolderIcon color={colorVar(block.origin.color)} size={14} className="shrink-0" />
              )}
              <span className="min-w-0 truncate">{formatOrigin(block.origin, lang)}</span>
            </span>
          ) : null}
        </span>
        {s.endsHere ? (
          <span
            aria-hidden="true"
            data-resize-handle={block.blockId}
            className="absolute inset-x-0 bottom-0 flex cursor-ns-resize items-end justify-center pb-[3px]"
            style={{ height: handle, touchAction: 'none' }}
            onPointerDown={
              onPointerDown
                ? (e) => {
                    e.stopPropagation();
                    onPointerDown(e, block, 'resize');
                  }
                : undefined
            }
          >
            {height >= 28 ? <span className="h-[3px] w-5 rounded-full opacity-70" style={{ backgroundColor: color }} /> : null}
          </span>
        ) : null}
      </button>
      {menuFor ? <FloatingMenu label={t.planner.blockActions(block.title)} items={items} anchor={menuFor} onClose={() => setMenuFor(null)} /> : null}
    </>
  );
}

/** Deadline mit Uhrzeit: Linie über die Tagesspalte, rechts ein Fähnchen mit Titel (öffnet die Aufgabe). */
function DeadlineLine({ deadline, geometry: g, onOpenTask }: { deadline: DeadlineUi; geometry: PlannerGeometry; onOpenTask: (id: Id) => void }) {
  const t = useT();
  if (deadline.minute === null) return null;
  const y = g.minuteToY(deadline.minute);
  const left = g.dayLeft(deadline.dayIndex);
  const color = priorityVar(deadline.priority);
  return (
    <>
      <div aria-hidden="true" className="pointer-events-none absolute h-0.5" style={{ left, top: y - 1, width: g.dayWidth, backgroundColor: color }} />
      <div className="pointer-events-none absolute flex justify-end" style={{ left, top: y, width: g.dayWidth }}>
        <button
          type="button"
          className="pointer-events-auto inline-flex max-w-full items-center gap-0.5 rounded-b-md px-1 text-[11px] text-text"
          style={{ backgroundColor: 'color-mix(in srgb, var(--surface) 92%, transparent)' }}
          aria-label={t.planner.deadlineAt(formatMinute(deadline.minute), deadline.title)}
          onClick={() => onOpenTask(deadline.taskId)}
        >
          <span className="inline-flex shrink-0" style={{ color }}>
            <Icon name="flag" size={12} />
          </span>
          <span className="min-w-0 truncate">{deadline.title}</span>
        </button>
      </div>
    </>
  );
}

function NowLine({ rect }: { rect: GridRect }) {
  return (
    <div aria-hidden="true" data-testid="now-line" className="pointer-events-none absolute" style={{ left: rect.left, top: rect.top, width: rectWidth(rect) }}>
      <div className="absolute inset-x-0 -top-px h-0.5 bg-accent" />
      <div className="absolute -left-1 -top-1 size-2 rounded-full bg-accent" />
    </div>
  );
}

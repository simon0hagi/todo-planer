/**
 * Planer (wie PlannerScreen.kt): Zeitraster mit Tag / 3 Tagen / Woche und der Einplan-Liste.
 * Breit (ab 900 px): Woche als Vorgabe, Liste rechts. Schmal: Tag oder 3 Tage, Liste unten.
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Id } from '../../core/model';
import { localDate } from '../../core/time';
import { useClock, useSnapshot } from '../../app/data/context';
import { Icon } from '../../app/ui/Icon';
import { NoticeSlot } from '../../app/undo';
import { iconBtn } from '../../app/ui/styles';
import { useLanguage, useT } from '../../app/i18n';
import { readPref, useLocalPref, writePref } from '../shared/useLocalPref';
import { useLocation } from '../../app/router';
import { resolveSettings } from '../../core/settings';
import { editorTarget, useEditorNav } from '../tasks/editorNav';
import { formatDayRange } from './format';
import {
  SHIFT_DAYS,
  TRAY_SORTS,
  knownGroupKeys,
  parseCollapsedKeys,
  serializeCollapsedKeys,
  toggleCollapsedKey,
  type PlannerMode,
} from './logic/planner';
import { buildPlannerState } from './logic/state';
import { INITIAL_VIEW, availableModes, pageView, resetToToday, viewAnchor, viewMode, withMode, type NarrowMode, type PlannerView } from './logic/view';
import { DayHeader, PlannerGrid, useGridGeometry, type GridCallbacks } from './PlannerGrid';
import { PlannerTray } from './PlannerTray';
import { ScheduleDialog } from './ScheduleDialog';
import { SplitDialog } from './SplitDialog';
import { usePlannerActions } from './usePlannerActions';
import { usePlannerDrag, type CreateRequest } from './usePlannerDrag';

const WIDE_QUERY = '(min-width: 56.25rem)';
const NOW_TICK_MS = 30_000;


const MODES: PlannerMode[] = ['day', 'threeDays', 'week'];
/** `localStorage`-Schlüssel (mit Präfix `todo-planer.pref.`) der zugeklappten Ablage-Gruppen. */
const TRAY_COLLAPSED_PREF = 'planner.trayCollapsed';

function subscribeWide(listener: () => void): () => void {
  if (typeof window.matchMedia !== 'function') return () => {};
  const mq = window.matchMedia(WIDE_QUERY);
  mq.addEventListener('change', listener);
  return () => mq.removeEventListener('change', listener);
}

function getWide(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(WIDE_QUERY).matches;
}

function useWide(): boolean {
  return useSyncExternalStore(subscribeWide, getWide, () => false);
}

function initialView(wide: boolean): PlannerView {
  const narrow = readPref('planner.narrowMode');
  const wideMode = readPref('planner.wideMode');
  return {
    ...INITIAL_VIEW,
    wide,
    narrowMode: narrow === 'day' || narrow === 'threeDays' ? (narrow as NarrowMode) : 'day',
    wideMode: MODES.includes(wideMode as PlannerMode) ? (wideMode as PlannerMode) : 'week',
  };
}

export function PlannerPage() {
  const snapshot = useSnapshot();
  const clock = useClock();
  const editor = useEditorNav();
  const actions = usePlannerActions();
  const wide = useWide();
  const t = useT();
  const lang = useLanguage();

  const [view, setView] = useState<PlannerView>(() => initialView(wide));
  const [nowMs, setNowMs] = useState(() => clock.now());
  const [scrollToNow, setScrollToNow] = useState(0);
  const [trayExpanded, setTrayExpanded] = useState(true);
  const [scheduleTaskId, setScheduleTaskId] = useState<Id | null>(null);
  const [moveBlockId, setMoveBlockId] = useState<Id | null>(null);
  const [splitBlockId, setSplitBlockId] = useState<Id | null>(null);
  // Sortierung der Ablage, je Gerät gemerkt (AP27, W7).
  const [traySort, setTraySort] = useLocalPref('sort.planTray', TRAY_SORTS, 'deadline');
  // Zugeklappte Gruppen der Ablage, je Gerät gemerkt (AP28, W15); Vorgabe: alles ausgeklappt.
  const [trayCollapsed, setTrayCollapsed] = useState<ReadonlySet<string>>(() => parseCollapsedKeys(readPref(TRAY_COLLAPSED_PREF)));
  const toggleTrayGroup = (key: string) => {
    const next = toggleCollapsedKey(trayCollapsed, key, knownGroupKeys(snapshot));
    setTrayCollapsed(next);
    writePref(TRAY_COLLAPSED_PREF, serializeCollapsedKeys(next));
  };

  useEffect(() => {
    document.title = t.planner.docTitle;
  }, [t]);

  // Breite wechselt (Fenster verkleinert): Ansicht anpassen.
  if (view.wide !== wide) setView((v) => ({ ...v, wide }));

  // Jetzt-Linie nachführen.
  useEffect(() => {
    const timer = setInterval(() => setNowMs(clock.now()), NOW_TICK_MS);
    return () => clearInterval(timer);
  }, [clock]);

  const today = localDate(new Date(nowMs).toISOString(), clock.zone);
  const mode = viewMode(view);
  const state = useMemo(
    () => buildPlannerState(snapshot, today, nowMs, clock.zone, mode, viewAnchor(view, today), view.query, traySort),
    [snapshot, today, nowMs, clock.zone, mode, view, traySort],
  );

  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const { geometry, scrollbar } = useGridGeometry(state, scrollRef);

  const openTask = useCallback((id: Id) => editor.openTask(id), [editor]);
  const callbacks = useMemo<GridCallbacks>(
    () => ({
      onOpenTask: openTask,
      onToggleComplete: (id) => void actions.toggleComplete(id),
      onMoveBlock: setMoveBlockId,
      onRemoveBlock: (id) => void actions.removeBlock(id),
      onSplitBlock: setSplitBlockId,
      onToggleBlockDone: (id) => void actions.toggleBlockDone(id),
    }),
    [openTask, actions],
  );

  // W20: Zeitraum auf freier Fläche → Editor „Neue Aufgabe“ mit diesem Zeitblock (Eingang, ohne Dauer).
  const onCreate = useCallback(
    (r: CreateRequest) => {
      const date = state.days[r.dayIndex];
      if (date !== undefined) editor.openNew({ block: { date, startMin: r.startMin, endMin: r.endMin } });
    },
    [state.days, editor],
  );
  const drag = usePlannerDrag({
    state,
    geometry,
    scrollRef,
    contentRef,
    actions,
    defaultBlockMin: resolveSettings(snapshot.settings).defaultBlockMin,
    onCreate,
  });
  // Die Vorschau bleibt stehen, solange der Editor der neuen Aufgabe offen ist (hängt an der Adresse).
  const { params } = useLocation();
  const pending = editorTarget(params);
  const pendingBlock = pending?.mode === 'new' ? (pending.prefill.block ?? null) : null;
  const pendingIndex = pendingBlock ? state.days.indexOf(pendingBlock.date) : -1;
  const createTarget =
    drag.createTarget ??
    (pendingBlock && pendingIndex >= 0 ? { dayIndex: pendingIndex, startMin: pendingBlock.startMin, endMin: pendingBlock.endMin } : null);

  const setMode = (m: PlannerMode) => {
    setView((v) => withMode(v, m));
    writePref(wide ? 'planner.wideMode' : 'planner.narrowMode', m);
  };

  const first = state.days[0] ?? today;
  const last = state.days[state.days.length - 1] ?? today;
  const rangeText = formatDayRange(first, last, today, lang);
  const step = SHIFT_DAYS[mode];
  const stepText = t.planner.stepDays(step);

  const tray = (
    <PlannerTray
      candidates={state.candidates}
      today={today}
      query={view.query}
      onQuery={(q) => setView((v) => ({ ...v, query: q }))}
      sort={traySort}
      onSort={setTraySort}
      expanded={trayExpanded}
      onToggleExpanded={() => setTrayExpanded((e) => !e)}
      groups={state.trayGroups}
      collapsed={trayCollapsed}
      onToggleGroup={toggleTrayGroup}
      onSchedule={setScheduleTaskId}
      onOpenTask={openTask}
      onComplete={(id) => void actions.toggleComplete(id)}
      onRowPointerDown={drag.onRowPointerDown}
      draggedTaskId={drag.draggedTaskId}
      className={wide ? (trayExpanded ? 'w-80 border-l border-line' : 'w-auto border-l border-line') : `border-t border-line ${trayExpanded ? 'h-56' : ''}`}
    />
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-line bg-surface px-2 py-2 wide:px-4">
        <h1 className="sr-only">{t.nav.planner}</h1>
        <p className="mr-auto min-w-0 truncate pl-2 text-lg font-semibold" aria-live="polite">
          <span className="sr-only">{t.planner.srPrefix}</span>
          {rangeText}
        </p>
        <div className="flex items-center">
          <button type="button" className={iconBtn} aria-label={t.planner.earlier(stepText)} onClick={() => setView((v) => pageView(v, today, -1))}>
            <Icon name="chevronRight" className="rotate-180" />
          </button>
          <button type="button" className={iconBtn} aria-label={t.planner.later(stepText)} onClick={() => setView((v) => pageView(v, today, 1))}>
            <Icon name="chevronRight" />
          </button>
          <button
            type="button"
            className="min-h-10 rounded-lg px-3 text-sm font-medium text-text hover:bg-bg"
            onClick={() => {
              setNowMs(clock.now());
              setView(resetToToday);
              setScrollToNow((n) => n + 1);
            }}
          >
            {t.nav.today}
          </button>
        </div>
        <div role="group" aria-label={t.planner.view} className="flex rounded-lg border border-line p-0.5">
          {availableModes(view).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              className={`min-h-9 rounded-md px-3 text-sm ${mode === m ? 'bg-accent font-semibold text-on-accent' : 'text-text hover:bg-bg'}`}
              onClick={() => setMode(m)}
            >
              {t.planner.modes[m]}
            </button>
          ))}
        </div>
      </header>
      <div className={`flex min-h-0 flex-1 ${wide ? 'flex-row' : 'flex-col'}`}>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <DayHeader state={state} scrollbar={scrollbar} onOpenTask={openTask} />
          <PlannerGrid
            state={state}
            callbacks={callbacks}
            scrollToNow={scrollToNow}
            scrollRef={scrollRef}
            contentRef={contentRef}
            geometry={geometry}
            scrollbar={scrollbar}
            onBlockPointerDown={drag.onBlockPointerDown}
            draggedBlockId={drag.draggedBlockId}
            target={drag.target}
            onGridPointerDown={drag.onGridPointerDown}
            createTarget={createTarget}
          />
          {/* Rückgängig-Leiste unter dem Raster, also über bzw. neben der Einplan-Liste (AP22). */}
          <NoticeSlot />
        </div>
        {tray}
      </div>
      {drag.floating}
      {scheduleTaskId !== null ? (
        <ScheduleDialog
          taskId={scheduleTaskId}
          // Tagesansicht: der gezeigte Tag; sonst heute, wenn sichtbar, sonst der erste gezeigte Tag.
          defaultDate={state.days.includes(today) ? today : first}
          onClose={() => setScheduleTaskId(null)}
        />
      ) : null}
      {moveBlockId !== null ? <ScheduleDialog blockId={moveBlockId} onClose={() => setMoveBlockId(null)} /> : null}
      {splitBlockId !== null ? <SplitDialog blockId={splitBlockId} onClose={() => setSplitBlockId(null)} /> : null}
    </div>
  );
}

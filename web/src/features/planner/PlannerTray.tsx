/**
 * Einplan-Liste (wie PlannerTray.kt): offene Aufgaben zum Hineinziehen oder zum Einplanen über
 * Klick bzw. Menü. Durchsuchbar; zusammenklappbar; Sortierung „Deadline“ oder „Priorität“ (AP27, W7);
 * ohne Suchtext in aufklappbaren Gruppen nach Ordner und Abschnitt (AP28, W15).
 */
import { useEffect, useId, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import type { Id, LocalDate } from '../../core/model';
import { FolderIcon, Icon } from '../../app/ui/Icon';
import { Menu } from '../../app/ui/Menu';
import { iconBtn, input } from '../../app/ui/styles';
import { useLanguage, useT, type Catalog } from '../../app/i18n';
import { colorVar } from '../tasks/taskIndex';
import { formatDeadline, formatDuration } from '../shared/format';
import { formatMissed } from './format';
import type { TrayGroup, TraySort } from './logic/planner';
import type { CandidateUi } from './logic/state';

const NO_KEYS: ReadonlySet<string> = new Set();

/** Name of a group; the inbox is always shown as "Inbox" / „Eingang“ (display only). */
function groupName(group: Pick<TrayGroup<unknown>, 'kind' | 'name'>, t: Catalog): string {
  return group.kind === 'inbox' ? t.nav.inbox : group.name;
}

/** Screen reader: "Work, 12 tasks, expanded". */
function groupLabel(group: Pick<TrayGroup<unknown>, 'kind' | 'name' | 'count'>, open: boolean, t: Catalog): string {
  return t.planner.groupLabel(groupName(group, t), group.count, open);
}

/** Einrückung der Zeilen je Tiefe (0 = Ordner, 1 = Abschnitt) und Unteraufgabe. */
const ROW_PADDING = [
  ['pl-2', 'pl-8'],
  ['pl-6', 'pl-12'],
] as const;

function GroupHeader({ group, open, depth, contentId, onToggle }: { group: TrayGroup<CandidateUi>; open: boolean; depth: number; contentId: string; onToggle: () => void }) {
  const t = useT();
  return (
    <button
      type="button"
      // W21: Ordner 16 halbfett, Abschnitte 14 halbfett und gedämpft – deutlich über den Aufgaben (14/12).
      className={`flex min-h-10 w-full items-center gap-2 pr-4 text-left hover:bg-bg ${depth === 0 ? 'pl-3 text-base font-semibold' : 'pl-7 text-sm font-semibold text-muted'}`}
      aria-expanded={open}
      aria-controls={open ? contentId : undefined}
      aria-label={groupLabel(group, open, t)}
      onClick={onToggle}
    >
      <Icon name={open ? 'chevronDown' : 'chevronRight'} size={16} className="shrink-0 text-muted" />
      {/* Eingangssymbol und Ordner-Symbol gleich breit, damit die Namen untereinander stehen. */}
      {group.kind === 'section' ? null : (
        <span aria-hidden="true" className="flex size-4 shrink-0 items-center justify-center">
          {group.kind === 'inbox' ? (
            <Icon name="inbox" size={16} className="text-muted" />
          ) : (
            <FolderIcon color={colorVar(group.color ?? '')} />
          )}
        </span>
      )}
      <span className="min-w-0 flex-1 truncate">{groupName(group, t)}</span>
      <span aria-hidden="true" className="shrink-0 text-xs font-normal text-muted">
        {group.count}
      </span>
    </button>
  );
}

/** Ein Ordner mit seinen Aufgaben ohne Abschnitt und den Abschnitten darunter. */
function GroupItem({
  group,
  collapsed,
  onToggleGroup,
  renderRow,
}: {
  group: TrayGroup<CandidateUi>;
  collapsed: ReadonlySet<string>;
  onToggleGroup: (key: string) => void;
  renderRow: (c: CandidateUi, depth: number) => ReactNode;
}) {
  const contentId = useId();
  const t = useT();
  const open = !collapsed.has(group.key);
  const name = groupName(group, t);
  return (
    <li data-group-key={group.key}>
      <GroupHeader group={group} open={open} depth={0} contentId={contentId} onToggle={() => onToggleGroup(group.key)} />
      {open ? (
        <div id={contentId}>
          {group.items.length > 0 ? <ul aria-label={t.projects.tasksIn(name)}>{group.items.map((c) => renderRow(c, 0))}</ul> : null}
          {group.sections.map((s) => (
            <SectionItem key={s.key} section={s} open={!collapsed.has(s.key)} onToggle={() => onToggleGroup(s.key)} renderRow={renderRow} />
          ))}
        </div>
      ) : null}
    </li>
  );
}

function SectionItem({ section, open, onToggle, renderRow }: { section: TrayGroup<CandidateUi>; open: boolean; onToggle: () => void; renderRow: (c: CandidateUi, depth: number) => ReactNode }) {
  const contentId = useId();
  const t = useT();
  return (
    <div data-group-key={section.key}>
      <GroupHeader group={section} open={open} depth={1} contentId={contentId} onToggle={onToggle} />
      {open ? (
        <ul id={contentId} aria-label={t.projects.tasksIn(section.name)}>
          {section.items.map((c) => renderRow(c, 1))}
        </ul>
      ) : null}
    </div>
  );
}

export interface TrayProps {
  candidates: CandidateUi[];
  today: LocalDate;
  query: string;
  onQuery: (q: string) => void;
  sort: TraySort;
  onSort: (sort: TraySort) => void;
  expanded: boolean;
  onToggleExpanded: () => void;
  /** Gruppen nach Ordner und Abschnitt (AP28); `null` = flache Liste (Suche). */
  groups?: TrayGroup<CandidateUi>[] | null;
  /** Zugeklappte Gruppen (Schlüssel `inbox`, Projekt- bzw. Abschnitts-id). */
  collapsed?: ReadonlySet<string>;
  onToggleGroup?: (key: string) => void;
  onSchedule: (taskId: Id) => void;
  onOpenTask: (taskId: Id) => void;
  /** Ring als Erledigt-Knopf (W21), derselbe Weg wie in den Listen; fehlt er, ist der Ring nur Anzeige. */
  onComplete?: ((taskId: Id) => void) | undefined;
  /** Zeiger auf einer Zeile gedrückt (Ziehen ins Raster, Schritt 4). */
  onRowPointerDown?: ((e: ReactPointerEvent<HTMLElement>, candidate: CandidateUi) => void) | undefined;
  /** Gerade gezogene Aufgabe (wird blass gezeigt). */
  draggedTaskId?: Id | null;
  className?: string;
}

export function PlannerTray({
  candidates,
  today,
  query,
  onQuery,
  sort,
  onSort,
  expanded,
  onToggleExpanded,
  groups = null,
  collapsed = NO_KEYS,
  onToggleGroup = () => {},
  onSchedule,
  onOpenTask,
  onComplete,
  onRowPointerDown,
  draggedTaskId,
  className = '',
}: TrayProps) {
  const t = useT();
  const [searching, setSearching] = useState(query !== '');
  const searchRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const titleId = useId();
  const sortId = useId();

  useEffect(() => {
    if (searching && expanded) searchRef.current?.focus();
  }, [searching, expanded]);

  // In der Suche (keine Gruppen) zeigt die Zeile weiter ihren Ordner; in Gruppen zeigt ihn die Gruppe.
  const row = (c: CandidateUi, depth: number) => (
    <CandidateRow
      key={c.taskId}
      candidate={c}
      today={today}
      depth={depth}
      showFolder={groups === null}
      lifted={c.taskId === draggedTaskId}
      onSchedule={onSchedule}
      onOpenTask={onOpenTask}
      onComplete={onComplete}
      onPointerDown={onRowPointerDown}
    />
  );

  return (
    <section aria-labelledby={titleId} className={`flex min-h-0 flex-col bg-surface ${className}`}>
      <div className="flex min-h-12 shrink-0 items-center gap-1 pl-4 pr-1">
        <h2 id={titleId} className={searching && expanded ? 'sr-only' : 'min-w-0 flex-1 truncate text-sm font-semibold'}>
          {t.planner.trayTitle(candidates.length)}
        </h2>
        {searching && expanded ? (
          <>
            <input
              ref={searchRef}
              type="search"
              className={`${input} min-h-9 flex-1 py-1`}
              placeholder={t.planner.searchTasks}
              aria-label={t.planner.searchTasks}
              aria-controls={listId}
              value={query}
              maxLength={200}
              onChange={(e) => onQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && query === '') {
                  e.stopPropagation();
                  setSearching(false);
                }
              }}
            />
            <button
              type="button"
              className={iconBtn}
              aria-label={t.planner.closeSearch}
              onClick={() => {
                setSearching(false);
                onQuery('');
              }}
            >
              <Icon name="close" size={18} />
            </button>
          </>
        ) : expanded ? (
          <>
            <label htmlFor={sortId} className="sr-only">
              {t.sort.label}
            </label>
            <select
              id={sortId}
              className="min-h-9 rounded-md border border-line bg-surface px-1 text-sm text-text"
              value={sort}
              onChange={(e) => onSort(e.target.value === 'priority' ? 'priority' : 'deadline')}
            >
              {(['deadline', 'priority'] as const).map((s) => (
                <option key={s} value={s}>
                  {t.sort[s]}
                </option>
              ))}
            </select>
            <button type="button" className={iconBtn} aria-label={t.planner.searchTasks} onClick={() => setSearching(true)}>
              <Icon name="search" size={18} />
            </button>
          </>
        ) : null}
        <button type="button" className={iconBtn} aria-expanded={expanded} aria-controls={listId} aria-label={expanded ? t.planner.closeList : t.planner.openList} onClick={onToggleExpanded}>
          <Icon name="chevronDown" size={18} className={expanded ? '' : 'rotate-180'} />
        </button>
      </div>
      {expanded ? (
        <div id={listId} className="min-h-0 flex-1 overflow-y-auto pb-2">
          {candidates.length === 0 ? (
            <p className="px-4 py-3 text-sm text-muted">{query.trim() === '' ? t.planner.noCandidates : t.planner.noHits}</p>
          ) : (
            <>
              <p className="px-4 pb-1 text-xs text-muted">{t.planner.dragHint}</p>
              <ul aria-label={t.planner.candidates}>
                {groups !== null
                  ? groups.map((g) => (
                      <GroupItem key={g.key} group={g} collapsed={collapsed} onToggleGroup={onToggleGroup} renderRow={row} />
                    ))
                  : candidates.map((c) => row(c, 0))}
              </ul>
            </>
          )}
        </div>
      ) : null}
    </section>
  );
}

function CandidateRow({
  candidate: c,
  today,
  depth,
  showFolder,
  lifted,
  onSchedule,
  onOpenTask,
  onComplete,
  onPointerDown,
}: {
  candidate: CandidateUi;
  today: LocalDate;
  /** 0 = Ordner bzw. flache Liste, 1 = Abschnitt. */
  depth: number;
  /** Ordner in der Zeile (nur in der flachen Suche, AP28). */
  showFolder: boolean;
  lifted: boolean;
  onSchedule: (id: Id) => void;
  onOpenTask: (id: Id) => void;
  onComplete: TrayProps['onComplete'];
  onPointerDown: TrayProps['onRowPointerDown'];
}) {
  const t = useT();
  const lang = useLanguage();
  const deadline = c.deadlineDate !== null ? formatDeadline(c.deadlineDate, c.deadlineTime, today, lang) : null;
  const folder = c.folderName ?? t.nav.inbox;
  // W24: a missed task gets a hint at the front of the secondary line.
  const missed = c.missed !== null ? formatMissed(c.missed, today, lang) : null;
  // W10: bei Aufgaben mit Dauer die Restzeit statt der Blocklänge; W24: for a missed task „noch …“ only if greater than 0.
  const showLeft = c.remainingMin !== null && (c.remainingMin > 0 || c.missed === null);
  const length = c.remainingMin === null ? formatDuration(c.blockMin) : showLeft ? t.planner.left(formatDuration(c.remainingMin)) : null;
  const title = c.parentTitle !== null ? `${c.parentTitle} › ${c.title}` : c.title;
  const description = [
    t.planner.scheduleTitle(title),
    c.indent ? t.planner.subtask : null,
    t.planner.priority(c.priority),
    missed?.spoken ?? null,
    deadline !== null ? `${c.overdue ? t.task.overdueDeadline : t.task.deadline} ${deadline}` : null,
    showFolder ? folder : null,
    showLeft ? t.planner.leftToSchedule(formatDuration(c.remainingMin ?? 0)) : t.planner.blockLength(formatDuration(c.blockMin)),
  ]
    .filter(Boolean)
    .join('. ');
  const padding = (ROW_PADDING[depth === 1 ? 1 : 0] as readonly [string, string])[c.indent ? 1 : 0];
  const prioColor = `var(--prio-${c.priority})`;
  const drag = onPointerDown ? (e: ReactPointerEvent<HTMLElement>) => onPointerDown(e, c) : undefined;
  return (
    <li
      className={`group/row flex items-center pr-1 hover:bg-bg ${padding}`}
      style={{ opacity: lifted ? 0.4 : 1 }}
      data-candidate-id={c.taskId}
    >
      {/* W21: Griff zurückhaltend – nur beim Überfahren oder mit Fokus in der Zeile, Platz bleibt reserviert;
          ohne Überfahren (Touch) immer sichtbar. */}
      <span
        aria-hidden="true"
        data-tray-grip=""
        className="inline-flex h-10 shrink-0 cursor-grab items-center text-muted opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100 active:cursor-grabbing [@media(hover:none)]:opacity-100"
        style={{ touchAction: 'pan-y' }}
        onPointerDown={drag}
      >
        <Icon name="grip" size={18} />
      </span>
      {/* W21: Priorität als Ring wie der Erledigt-Kreis der Listen; ein eigener Knopf, startet kein Ziehen. */}
      {onComplete ? (
        <button
          type="button"
          data-tray-complete=""
          className="group/check inline-flex size-10 shrink-0 items-center justify-center rounded-full"
          aria-label={t.task.complete(title)}
          onClick={() => onComplete(c.taskId)}
        >
          <PriorityRing color={prioColor} />
        </button>
      ) : (
        <span aria-hidden="true" className="inline-flex size-10 shrink-0 items-center justify-center">
          <PriorityRing color={prioColor} />
        </span>
      )}
      <button
        type="button"
        className="flex min-h-11 min-w-0 flex-1 cursor-grab items-center text-left active:cursor-grabbing"
        style={{ touchAction: 'pan-y' }}
        aria-label={description}
        onClick={() => onSchedule(c.taskId)}
        onPointerDown={drag}
      >
        <span aria-hidden="true" className="min-w-0 flex-1 py-1.5">
          <span className="block truncate text-sm">
            {c.parentTitle !== null ? <span className="text-muted">{c.parentTitle} › </span> : null}
            {c.title}
          </span>
          <span className="flex min-w-0 items-center gap-1 text-xs text-muted">
            {missed !== null ? (
              <>
                <span data-tray-missed="" className="shrink-0 text-danger">
                  {missed.visible}
                </span>
                {deadline !== null || showFolder || length !== null ? <span className="shrink-0">·</span> : null}
              </>
            ) : null}
            {deadline !== null ? (
              <>
                <span className={`shrink-0 ${c.overdue ? 'text-danger' : ''}`}>{deadline}</span>
                {showFolder || length !== null ? <span className="shrink-0">·</span> : null}
              </>
            ) : null}
            {showFolder ? (
              <>
                {c.folderName !== null ? (
                  <FolderIcon color={colorVar(c.folderColor ?? '')} size={12} />
                ) : (
                  <Icon name="inbox" size={12} className="shrink-0" />
                )}
                <span className="min-w-0 truncate">{folder}</span>
                {length !== null ? <span className="shrink-0">·</span> : null}
              </>
            ) : null}
            {length !== null ? <span className="shrink-0">{length}</span> : null}
          </span>
        </span>
      </button>
      <Menu
        label={t.task.actionsFor(title)}
        items={[
          { label: t.task.schedule, icon: 'clock', onSelect: () => onSchedule(c.taskId) },
          { label: t.planner.openTask, onSelect: () => onOpenTask(c.taskId) },
        ]}
      />
    </li>
  );
}

/** Ring in Prioritätsfarbe (Rand, Füllung 15 %), Häkchen beim Überfahren wie in den Listen. */
function PriorityRing({ color }: { color: string }) {
  return (
    <span
      aria-hidden="true"
      data-priority-ring=""
      className="inline-flex size-5 items-center justify-center rounded-full border-2"
      style={{ borderColor: color, backgroundColor: `color-mix(in srgb, ${color} 15%, transparent)`, color }}
    >
      <Icon name="check" size={12} className="opacity-0 group-hover/check:opacity-100" />
    </span>
  );
}

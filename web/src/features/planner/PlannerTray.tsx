/**
 * Einplan-Liste (wie PlannerTray.kt): offene Aufgaben zum Hineinziehen oder zum Einplanen über
 * Klick bzw. Menü. Durchsuchbar; zusammenklappbar; Sortierung „Deadline“ oder „Priorität“ (AP27, W7);
 * ohne Suchtext in aufklappbaren Gruppen nach Ordner und Abschnitt (AP28, W15).
 */
import { useEffect, useId, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import type { Id, LocalDate } from '../../core/model';
import { Icon } from '../../app/ui/Icon';
import { Menu } from '../../app/ui/Menu';
import { iconBtn, input } from '../../app/ui/styles';
import { colorVar } from '../tasks/taskIndex';
import { formatDeadline, formatDuration } from '../shared/format';
import type { TrayGroup, TraySort } from './logic/planner';
import type { CandidateUi } from './logic/state';

const SORT_LABELS: Record<TraySort, string> = { deadline: 'Deadline', priority: 'Priorität' };
const NO_KEYS: ReadonlySet<string> = new Set();

/** Name einer Gruppe; der Eingang heißt immer „Eingang“. */
function groupName(group: Pick<TrayGroup<unknown>, 'kind' | 'name'>): string {
  return group.kind === 'inbox' ? 'Eingang' : group.name;
}

/** Bildschirmleser: „Arbeit, 12 Aufgaben, ausgeklappt“. */
function groupLabel(group: Pick<TrayGroup<unknown>, 'kind' | 'name' | 'count'>, open: boolean): string {
  return `${groupName(group)}, ${group.count} ${group.count === 1 ? 'Aufgabe' : 'Aufgaben'}, ${open ? 'ausgeklappt' : 'zugeklappt'}`;
}

/** Einrückung der Zeilen je Tiefe (0 = Ordner, 1 = Abschnitt) und Unteraufgabe. */
const ROW_PADDING = [
  ['pl-2', 'pl-8'],
  ['pl-6', 'pl-12'],
] as const;

function GroupHeader({ group, open, depth, contentId, onToggle }: { group: TrayGroup<CandidateUi>; open: boolean; depth: number; contentId: string; onToggle: () => void }) {
  return (
    <button
      type="button"
      className={`flex min-h-10 w-full items-center gap-2 pr-4 text-left hover:bg-bg ${depth === 0 ? 'pl-3 text-sm font-semibold' : 'pl-7 text-sm font-medium'}`}
      aria-expanded={open}
      aria-controls={open ? contentId : undefined}
      aria-label={groupLabel(group, open)}
      onClick={onToggle}
    >
      <Icon name={open ? 'chevronDown' : 'chevronRight'} size={16} className="shrink-0 text-muted" />
      {/* Symbol und Farbpunkt gleich breit, damit die Namen untereinander stehen. */}
      {group.kind === 'section' ? null : (
        <span aria-hidden="true" className="flex size-4 shrink-0 items-center justify-center">
          {group.kind === 'inbox' ? (
            <Icon name="inbox" size={16} className="text-muted" />
          ) : (
            <span className="size-2.5 rounded-full" style={{ backgroundColor: colorVar(group.color ?? '') }} />
          )}
        </span>
      )}
      <span className="min-w-0 flex-1 truncate">{groupName(group)}</span>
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
  const open = !collapsed.has(group.key);
  const name = groupName(group);
  return (
    <li data-group-key={group.key}>
      <GroupHeader group={group} open={open} depth={0} contentId={contentId} onToggle={() => onToggleGroup(group.key)} />
      {open ? (
        <div id={contentId}>
          {group.items.length > 0 ? <ul aria-label={`Aufgaben in ${name}`}>{group.items.map((c) => renderRow(c, 0))}</ul> : null}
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
  return (
    <div data-group-key={section.key}>
      <GroupHeader group={section} open={open} depth={1} contentId={contentId} onToggle={onToggle} />
      {open ? (
        <ul id={contentId} aria-label={`Aufgaben in ${section.name}`}>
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
  onRowPointerDown,
  draggedTaskId,
  className = '',
}: TrayProps) {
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
      onPointerDown={onRowPointerDown}
    />
  );

  return (
    <section aria-labelledby={titleId} className={`flex min-h-0 flex-col bg-surface ${className}`}>
      <div className="flex min-h-12 shrink-0 items-center gap-1 pl-4 pr-1">
        <h2 id={titleId} className={searching && expanded ? 'sr-only' : 'min-w-0 flex-1 truncate text-sm font-semibold'}>
          Einplanen ({candidates.length})
        </h2>
        {searching && expanded ? (
          <>
            <input
              ref={searchRef}
              type="search"
              className={`${input} min-h-9 flex-1 py-1`}
              placeholder="Aufgaben suchen"
              aria-label="Aufgaben suchen"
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
              aria-label="Suche schließen"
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
              Sortierung
            </label>
            <select
              id={sortId}
              className="min-h-9 rounded-md border border-line bg-surface px-1 text-sm text-text"
              value={sort}
              onChange={(e) => onSort(e.target.value === 'priority' ? 'priority' : 'deadline')}
            >
              {(['deadline', 'priority'] as const).map((s) => (
                <option key={s} value={s}>
                  {SORT_LABELS[s]}
                </option>
              ))}
            </select>
            <button type="button" className={iconBtn} aria-label="Aufgaben suchen" onClick={() => setSearching(true)}>
              <Icon name="search" size={18} />
            </button>
          </>
        ) : null}
        <button type="button" className={iconBtn} aria-expanded={expanded} aria-controls={listId} aria-label={expanded ? 'Aufgabenliste schließen' : 'Aufgabenliste öffnen'} onClick={onToggleExpanded}>
          <Icon name="chevronDown" size={18} className={expanded ? '' : 'rotate-180'} />
        </button>
      </div>
      {expanded ? (
        <div id={listId} className="min-h-0 flex-1 overflow-y-auto pb-2">
          {candidates.length === 0 ? (
            <p className="px-4 py-3 text-sm text-muted">{query.trim() === '' ? 'Keine offenen Aufgaben zum Einplanen' : 'Keine Treffer'}</p>
          ) : (
            <>
              <p className="px-4 pb-1 text-xs text-muted">Ins Raster ziehen oder anklicken</p>
              <ul aria-label="Aufgaben zum Einplanen">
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
  onPointerDown: TrayProps['onRowPointerDown'];
}) {
  const deadline = c.deadlineDate !== null ? formatDeadline(c.deadlineDate, c.deadlineTime, today) : null;
  const folder = c.folderName ?? 'Eingang';
  // W10: bei Aufgaben mit Dauer die Restzeit statt der Blocklänge.
  const length = c.remainingMin !== null ? `noch ${formatDuration(c.remainingMin)}` : formatDuration(c.blockMin);
  const title = c.parentTitle !== null ? `${c.parentTitle} › ${c.title}` : c.title;
  const description = [
    `Einplanen: ${title}`,
    c.indent ? 'Unteraufgabe' : null,
    `Priorität ${c.priority}`,
    deadline !== null ? `${c.overdue ? 'Überfällig, Deadline' : 'Deadline'} ${deadline}` : null,
    showFolder ? folder : null,
    c.remainingMin !== null ? `Noch ${formatDuration(c.remainingMin)} einzuplanen` : `Blocklänge ${formatDuration(c.blockMin)}`,
  ]
    .filter(Boolean)
    .join('. ');
  const padding = (ROW_PADDING[depth === 1 ? 1 : 0] as readonly [string, string])[c.indent ? 1 : 0];
  return (
    <li className="flex items-center pr-1" style={{ opacity: lifted ? 0.4 : 1 }} data-candidate-id={c.taskId}>
      <button
        type="button"
        className={`flex min-h-[52px] min-w-0 flex-1 cursor-grab items-center gap-2 text-left hover:bg-bg active:cursor-grabbing ${padding}`}
        style={{ touchAction: 'pan-y' }}
        aria-label={description}
        onClick={() => onSchedule(c.taskId)}
        onPointerDown={onPointerDown ? (e) => onPointerDown(e, c) : undefined}
      >
        <Icon name="grip" size={18} className="shrink-0 text-muted" />
        <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: `var(--prio-${c.priority})` }} />
        <span aria-hidden="true" className="min-w-0 flex-1 py-1.5">
          <span className="block truncate text-base">
            {c.parentTitle !== null ? <span className="text-muted">{c.parentTitle} › </span> : null}
            {c.title}
          </span>
          <span className="flex min-w-0 items-center gap-1 text-sm text-muted">
            {deadline !== null ? (
              <>
                <span className={`shrink-0 ${c.overdue ? 'text-danger' : ''}`}>{deadline}</span>
                <span className="shrink-0">·</span>
              </>
            ) : null}
            {showFolder ? (
              <>
                {c.folderName !== null ? (
                  <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: colorVar(c.folderColor ?? '') }} />
                ) : (
                  <Icon name="inbox" size={14} className="shrink-0" />
                )}
                <span className="min-w-0 truncate">{folder}</span>
                <span className="shrink-0">·</span>
              </>
            ) : null}
            <span className="shrink-0">{length}</span>
          </span>
        </span>
      </button>
      <Menu
        label={`Aktionen für ${title}`}
        items={[
          { label: 'Einplanen …', icon: 'clock', onSelect: () => onSchedule(c.taskId) },
          { label: 'Aufgabe öffnen', onSelect: () => onOpenTask(c.taskId) },
        ]}
      />
    </li>
  );
}

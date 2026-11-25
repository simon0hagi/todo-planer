/**
 * Einplan-Liste (wie PlannerTray.kt): offene Aufgaben zum Hineinziehen oder zum Einplanen über
 * Klick bzw. Menü. Durchsuchbar; zusammenklappbar; Sortierung „Deadline“ oder „Priorität“ (AP27, W7).
 */
import { useEffect, useId, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { Id, LocalDate } from '../../core/model';
import { Icon } from '../../app/ui/Icon';
import { Menu } from '../../app/ui/Menu';
import { iconBtn, input } from '../../app/ui/styles';
import { colorVar } from '../tasks/taskIndex';
import { formatDeadline, formatDuration } from '../shared/format';
import type { TraySort } from './logic/planner';
import type { CandidateUi } from './logic/state';

const SORT_LABELS: Record<TraySort, string> = { deadline: 'Deadline', priority: 'Priorität' };

export interface TrayProps {
  candidates: CandidateUi[];
  today: LocalDate;
  query: string;
  onQuery: (q: string) => void;
  sort: TraySort;
  onSort: (sort: TraySort) => void;
  expanded: boolean;
  onToggleExpanded: () => void;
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
                {candidates.map((c) => (
                  <CandidateRow
                    key={c.taskId}
                    candidate={c}
                    today={today}
                    lifted={c.taskId === draggedTaskId}
                    onSchedule={onSchedule}
                    onOpenTask={onOpenTask}
                    onPointerDown={onRowPointerDown}
                  />
                ))}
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
  lifted,
  onSchedule,
  onOpenTask,
  onPointerDown,
}: {
  candidate: CandidateUi;
  today: LocalDate;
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
    folder,
    c.remainingMin !== null ? `Noch ${formatDuration(c.remainingMin)} einzuplanen` : `Blocklänge ${formatDuration(c.blockMin)}`,
  ]
    .filter(Boolean)
    .join('. ');
  return (
    <li className="flex items-center pr-1" style={{ opacity: lifted ? 0.4 : 1 }} data-candidate-id={c.taskId}>
      <button
        type="button"
        className={`flex min-h-[52px] min-w-0 flex-1 cursor-grab items-center gap-2 text-left hover:bg-bg active:cursor-grabbing ${c.indent ? 'pl-8' : 'pl-2'}`}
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
            {c.folderName !== null ? (
              <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: colorVar(c.folderColor ?? '') }} />
            ) : (
              <Icon name="inbox" size={14} className="shrink-0" />
            )}
            <span className="min-w-0 truncate">{folder}</span>
            <span className="shrink-0">· {length}</span>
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

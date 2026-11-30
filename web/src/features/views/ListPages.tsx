/** Ansichten Heute, Eingang, Demnächst, Label und Suche (S1, S5). */
import { useDeferredValue, useId, useMemo, useState } from 'react';
import { inboxView, isStarted, isVisible, todayView, upcomingView, type Id, type Task } from '../../core';
import { addDays } from '../../core/time';
import { useClock, useToday } from '../../app/data/context';
import { Icon } from '../../app/ui/Icon';
import { iconBtn, input } from '../../app/ui/styles';
import { formatAbsoluteDate, formatRelativeDate } from '../shared/format';
import { AddTaskButton, PageHeader, SectionHeading, SortSelect } from '../shared/PageHeader';
import { useLocalPref } from '../shared/useLocalPref';
import { useEditorNav } from '../tasks/editorNav';
import { bySortOrderId, sortTasks, type SortMode } from '../tasks/ordering';
import { TaskList } from '../tasks/TaskList';
import { useTaskIndex } from '../tasks/taskIndex';

const SORT_MODES: readonly SortMode[] = ['manual', 'priority', 'deadline'];
export const UPCOMING_DAYS = 14;

function pick(ids: readonly Id[], tasks: ReadonlyMap<Id, Task>): Task[] {
  return ids.map((id) => tasks.get(id)).filter((t): t is Task => t !== undefined);
}

export function TodayPage() {
  const index = useTaskIndex();
  const clock = useClock();
  const today = useToday();
  const editor = useEditorNav();
  const view = useMemo(() => todayView(index.snapshot, today, clock.zone), [index, today, clock.zone]);
  const overdue = pick(view.overdue, index.tasks);
  const due = pick(view.today, index.tasks);
  const empty = overdue.length === 0 && due.length === 0;

  return (
    <>
      <PageHeader title="Heute">
        <AddTaskButton onClick={() => editor.openNew({ deadlineDate: today })} />
      </PageHeader>
      {empty ? <p className="py-10 text-center text-muted">Nichts für heute geplant.</p> : null}
      {overdue.length > 0 ? (
        <section aria-labelledby="today-overdue">
          <SectionHeading id="today-overdue">Überfällig</SectionHeading>
          <TaskList tasks={overdue} label="Überfällige Aufgaben" />
        </section>
      ) : null}
      {due.length > 0 ? (
        <section aria-labelledby="today-due">
          <SectionHeading id="today-due">{`Heute · ${formatAbsoluteDate(today, today)}`}</SectionHeading>
          <TaskList tasks={due} label="Aufgaben für heute" />
        </section>
      ) : null}
    </>
  );
}

export function InboxPage() {
  const index = useTaskIndex();
  const today = useToday();
  const editor = useEditorNav();
  const [sort, setSort] = useLocalPref<SortMode>('sort.inbox', SORT_MODES, 'manual');
  const tasks = sortTasks(pick(inboxView(index.snapshot, today), index.tasks), sort);
  const subtaskIds = useMemo(() => {
    const map = new Map<Id, Id[]>();
    // Wie der Eingang selbst: noch nicht gestartete Unteraufgaben fehlen (LOGIC.md 16).
    const visible = (t: Task) => isVisible(t, index.tasks) && isStarted(t, index.tasks, today);
    for (const [parent, subs] of index.subtasks) map.set(parent, subs.filter(visible).map((s) => s.id));
    return map;
  }, [index, today]);

  return (
    <>
      {/* AP27 (W7): Kopf wie die Projektseite, mit Eingangssymbol statt Farbpunkt; ohne Abschnitte, Board und Menü. */}
      <PageHeader
        docTitle="Eingang"
        title={
          <span className="inline-flex items-center gap-2">
            <Icon name="inbox" size={20} className="shrink-0 text-muted" />
            Eingang
          </span>
        }
      >
        <SortSelect value={sort} onChange={setSort} />
        <AddTaskButton onClick={() => editor.openNew({})} />
      </PageHeader>
      <TaskList
        tasks={tasks}
        label="Aufgaben im Eingang"
        reorderable={sort === 'manual'}
        showProject={false}
        subtaskIds={subtaskIds}
        emptyText="Dein Eingang ist leer. Neue Aufgaben ohne Projekt landen hier."
      />
    </>
  );
}

export function UpcomingPage() {
  const index = useTaskIndex();
  const clock = useClock();
  const today = useToday();
  const editor = useEditorNav();
  const days = useMemo(() => upcomingView(index.snapshot, today, UPCOMING_DAYS, clock.zone), [index, today, clock.zone]);
  const empty = days.every((d) => d.taskIds.length === 0);

  return (
    <>
      <PageHeader title="Demnächst">
        <AddTaskButton onClick={() => editor.openNew({ deadlineDate: today })} />
      </PageHeader>
      <p className="mb-2 text-sm text-muted">Die nächsten {UPCOMING_DAYS} Tage bis {formatAbsoluteDate(addDays(today, UPCOMING_DAYS - 1), today)}.</p>
      {empty ? <p className="py-6 text-center text-muted">In den nächsten zwei Wochen steht nichts an.</p> : null}
      {days.map((day) => {
        const relative = formatRelativeDate(day.date, today);
        const absolute = formatAbsoluteDate(day.date, today);
        const title = relative === absolute ? absolute : `${relative} · ${absolute}`;
        const headingId = `upcoming-${day.date}`;
        return (
          <section key={day.date} aria-labelledby={headingId}>
            <div className="mt-4 flex items-center border-b border-line">
              <h2 id={headingId} className="flex-1 py-1 text-sm font-semibold text-muted">
                {title}
              </h2>
              <button
                type="button"
                className={iconBtn}
                aria-label={`Aufgabe für ${title} hinzufügen`}
                onClick={() => editor.openNew({ deadlineDate: day.date })}
              >
                <Icon name="plus" size={18} />
              </button>
            </div>
            <TaskList tasks={pick(day.taskIds, index.tasks)} label={`Aufgaben am ${title}`} />
          </section>
        );
      })}
    </>
  );
}

export function LabelPage({ id }: { id: Id }) {
  const index = useTaskIndex();
  const today = useToday();
  const editor = useEditorNav();
  // UI-LEITFADEN (Festlegungen nach AP7): ohne gewählte Sortierung nach sortOrder, dann id.
  const [sort, setSort] = useLocalPref<SortMode>('sort.label', SORT_MODES, 'manual');
  const label = index.labels.get(id);
  if (!label) return <NotFound text="Dieses Label gibt es nicht mehr." />;
  const tasks = sortTasks(
    // Wie Filter: noch nicht gestartete Aufgaben fehlen (UI-LEITFADEN „Vorgaben für AP25“).
    [...index.tasks.values()]
      .filter((t) => t.labelIds.includes(id) && isVisible(t, index.tasks) && isStarted(t, index.tasks, today))
      .sort(bySortOrderId),
    sort,
  );
  return (
    <>
      <PageHeader title={label.name}>
        <SortSelect value={sort} onChange={setSort} />
        <AddTaskButton onClick={() => editor.openNew({ labelId: id })} />
      </PageHeader>
      <TaskList tasks={tasks} label={`Aufgaben mit Label ${label.name}`} emptyText="Keine offenen Aufgaben mit diesem Label." />
    </>
  );
}

/**
 * Suche über Titel und Beschreibung (S5), ohne Groß-/Kleinschreibung. In beiden Apps gleich
 * (UI-LEITFADEN, Vorgaben für AP22):
 * - Ohne `includeDone` nur sichtbare Aufgaben (offen, Elternaufgabe vorhanden und offen).
 * - Mit `includeDone` folgen die übrigen nicht gelöschten Treffer, deren Elternaufgabe (falls
 *   vorhanden) noch da und nicht gelöscht ist. So bleibt die Liste ohne Erledigte der Anfang der
 *   Liste mit Erledigten.
 * Beide Teile nach `mode`; ohne Wahl nach `sortOrder`, dann `id` (Festlegungen nach AP7).
 */
export function searchTasks(
  tasks: Iterable<Task>,
  query: string,
  includeDone: boolean,
  all: ReadonlyMap<Id, Task>,
  mode: SortMode = 'manual',
): Task[] {
  const q = query.trim().toLocaleLowerCase('de');
  if (q === '') return [];
  const open: Task[] = [];
  const rest: Task[] = [];
  for (const t of tasks) {
    if (t.deleted) continue;
    if (!(t.title.toLocaleLowerCase('de').includes(q) || t.description.toLocaleLowerCase('de').includes(q))) continue;
    if (isVisible(t, all)) {
      open.push(t);
      continue;
    }
    if (!includeDone) continue;
    if (t.parentId !== null) {
      const parent = all.get(t.parentId);
      if (parent === undefined || parent.deleted) continue;
    }
    rest.push(t);
  }
  return [...sortTasks(open.sort(bySortOrderId), mode), ...sortTasks(rest.sort(bySortOrderId), mode)];
}

export function SearchPage() {
  const index = useTaskIndex();
  const [query, setQuery] = useState('');
  const [includeDone, setIncludeDone] = useState(false);
  const [sort, setSort] = useLocalPref<SortMode>('sort.search', SORT_MODES, 'manual');
  const deferred = useDeferredValue(query);
  const inputId = useId();
  const results = searchTasks(index.tasks.values(), deferred, includeDone, index.tasks, sort);

  return (
    <>
      <PageHeader title="Suche">
        <SortSelect value={sort} onChange={setSort} />
      </PageHeader>
      <div role="search" className="mb-4 flex flex-col gap-2">
        <label htmlFor={inputId} className="sr-only">
          Aufgaben durchsuchen
        </label>
        <input
          id={inputId}
          type="search"
          className={input}
          placeholder="Titel oder Beschreibung"
          value={query}
          autoFocus
          maxLength={200}
          onChange={(e) => setQuery(e.target.value)}
        />
        <label className="inline-flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-4" checked={includeDone} onChange={(e) => setIncludeDone(e.target.checked)} />
          Erledigte einbeziehen
        </label>
      </div>
      {deferred.trim() === '' ? (
        <p className="py-6 text-center text-muted">Gib einen Suchbegriff ein.</p>
      ) : (
        <>
          <p className="sr-only" role="status">
            {results.length === 1 ? '1 Treffer' : `${results.length} Treffer`}
          </p>
          <TaskList tasks={results} label="Suchergebnisse" emptyText="Keine Aufgabe gefunden." />
        </>
      )}
    </>
  );
}

export function NotFound({ text = 'Diese Seite gibt es nicht.' }: { text?: string }) {
  return (
    <>
      <PageHeader title="Nicht gefunden" />
      <p className="text-muted">{text}</p>
    </>
  );
}

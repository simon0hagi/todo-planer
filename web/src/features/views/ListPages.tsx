/** Ansichten Heute, Eingang, Demnächst, Label und Suche (S1, S5). */
import { useDeferredValue, useId, useMemo, useState } from 'react';
import { inboxView, isStarted, isVisible, todayView, upcomingView, type Id, type Task } from '../../core';
import { addDays } from '../../core/time';
import { useClock, useToday } from '../../app/data/context';
import { useLanguage, useT } from '../../app/i18n';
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
  const t = useT();
  const lang = useLanguage();
  const view = useMemo(() => todayView(index.snapshot, today, clock.zone), [index, today, clock.zone]);
  const overdue = pick(view.overdue, index.tasks);
  const due = pick(view.today, index.tasks);
  const empty = overdue.length === 0 && due.length === 0;

  return (
    <>
      <PageHeader title={t.nav.today}>
        <AddTaskButton onClick={() => editor.openNew({ deadlineDate: today })} />
      </PageHeader>
      {empty ? <p className="py-10 text-center text-muted">{t.views.nothingToday}</p> : null}
      {overdue.length > 0 ? (
        <section aria-labelledby="today-overdue">
          <SectionHeading id="today-overdue">{t.views.overdue}</SectionHeading>
          <TaskList tasks={overdue} label={t.views.overdueTasks} />
        </section>
      ) : null}
      {due.length > 0 ? (
        <section aria-labelledby="today-due">
          <SectionHeading id="today-due">{t.views.todayHeading(formatAbsoluteDate(today, today, lang))}</SectionHeading>
          <TaskList tasks={due} label={t.views.tasksToday} />
        </section>
      ) : null}
    </>
  );
}

export function InboxPage() {
  const index = useTaskIndex();
  const today = useToday();
  const editor = useEditorNav();
  const t = useT();
  const [sort, setSort] = useLocalPref<SortMode>('sort.inbox', SORT_MODES, 'manual');
  const tasks = sortTasks(pick(inboxView(index.snapshot, today), index.tasks), sort);
  const subtaskIds = useMemo(() => {
    const map = new Map<Id, Id[]>();
    // Wie der Eingang selbst: noch nicht gestartete Unteraufgaben fehlen (LOGIC.md 16).
    const visible = (task: Task) => isVisible(task, index.tasks) && isStarted(task, index.tasks, today);
    for (const [parent, subs] of index.subtasks) map.set(parent, subs.filter(visible).map((s) => s.id));
    return map;
  }, [index, today]);

  return (
    <>
      {/* AP27 (W7): Kopf wie die Projektseite, mit Eingangssymbol statt Farbpunkt; ohne Abschnitte, Board und Menü. */}
      <PageHeader
        docTitle={t.nav.inbox}
        title={
          <span className="inline-flex items-center gap-2">
            <Icon name="inbox" size={20} className="shrink-0 text-muted" />
            {t.nav.inbox}
          </span>
        }
      >
        <SortSelect value={sort} onChange={setSort} />
        <AddTaskButton onClick={() => editor.openNew({})} />
      </PageHeader>
      <TaskList
        tasks={tasks}
        label={t.views.inboxTasks}
        reorderable={sort === 'manual'}
        showProject={false}
        subtaskIds={subtaskIds}
        emptyText={t.views.inboxEmpty}
      />
    </>
  );
}

export function UpcomingPage() {
  const index = useTaskIndex();
  const clock = useClock();
  const today = useToday();
  const editor = useEditorNav();
  const t = useT();
  const lang = useLanguage();
  const days = useMemo(() => upcomingView(index.snapshot, today, UPCOMING_DAYS, clock.zone), [index, today, clock.zone]);
  const empty = days.every((d) => d.taskIds.length === 0);

  return (
    <>
      <PageHeader title={t.nav.upcoming}>
        <AddTaskButton onClick={() => editor.openNew({ deadlineDate: today })} />
      </PageHeader>
      <p className="mb-2 text-sm text-muted">{t.views.upcomingIntro(UPCOMING_DAYS, formatAbsoluteDate(addDays(today, UPCOMING_DAYS - 1), today, lang))}</p>
      {empty ? <p className="py-6 text-center text-muted">{t.views.upcomingEmpty}</p> : null}
      {days.map((day) => {
        const relative = formatRelativeDate(day.date, today, lang);
        const absolute = formatAbsoluteDate(day.date, today, lang);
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
                aria-label={t.views.addTaskFor(title)}
                onClick={() => editor.openNew({ deadlineDate: day.date })}
              >
                <Icon name="plus" size={18} />
              </button>
            </div>
            <TaskList tasks={pick(day.taskIds, index.tasks)} label={t.views.tasksOn(title)} />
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
  const t = useT();
  const [sort, setSort] = useLocalPref<SortMode>('sort.label', SORT_MODES, 'manual');
  const label = index.labels.get(id);
  if (!label) return <NotFound text={t.views.labelGone} />;
  const tasks = sortTasks(
    // Wie Filter: noch nicht gestartete Aufgaben fehlen (UI-LEITFADEN „Vorgaben für AP25“).
    [...index.tasks.values()]
      .filter((task) => task.labelIds.includes(id) && isVisible(task, index.tasks) && isStarted(task, index.tasks, today))
      .sort(bySortOrderId),
    sort,
  );
  return (
    <>
      <PageHeader title={label.name}>
        <SortSelect value={sort} onChange={setSort} />
        <AddTaskButton onClick={() => editor.openNew({ labelId: id })} />
      </PageHeader>
      <TaskList tasks={tasks} label={t.views.tasksWithLabel(label.name)} emptyText={t.views.labelEmpty} />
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
  const t = useT();
  const [includeDone, setIncludeDone] = useState(false);
  const [sort, setSort] = useLocalPref<SortMode>('sort.search', SORT_MODES, 'manual');
  const deferred = useDeferredValue(query);
  const inputId = useId();
  const results = searchTasks(index.tasks.values(), deferred, includeDone, index.tasks, sort);

  return (
    <>
      <PageHeader title={t.nav.search}>
        <SortSelect value={sort} onChange={setSort} />
      </PageHeader>
      <div role="search" className="mb-4 flex flex-col gap-2">
        <label htmlFor={inputId} className="sr-only">
          {t.views.searchTasks}
        </label>
        <input
          id={inputId}
          type="search"
          className={input}
          placeholder={t.views.searchPlaceholder}
          value={query}
          autoFocus
          maxLength={200}
          onChange={(e) => setQuery(e.target.value)}
        />
        <label className="inline-flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-4" checked={includeDone} onChange={(e) => setIncludeDone(e.target.checked)} />
          {t.views.includeCompleted}
        </label>
      </div>
      {deferred.trim() === '' ? (
        <p className="py-6 text-center text-muted">{t.views.enterSearch}</p>
      ) : (
        <>
          <p className="sr-only" role="status">
            {t.views.hits(results.length)}
          </p>
          <TaskList tasks={results} label={t.views.searchResults} emptyText={t.views.noTaskFound} />
        </>
      )}
    </>
  );
}

export function NotFound({ text }: { text?: string }) {
  const t = useT();
  return (
    <>
      <PageHeader title={t.page.notFound} />
      <p className="text-muted">{text ?? t.page.pageNotFound}</p>
    </>
  );
}
